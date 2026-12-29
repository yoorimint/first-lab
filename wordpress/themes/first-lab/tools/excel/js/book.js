// 엑셀 파일의 시트를 색·글꼴·병합·그림·차트까지 그대로 다른 파일로 옮김 (xlsx 안의 XML 을 직접 이음)
import { esc, zip } from '../../pdf/js/office.js';
import { zipLib } from '../../pdf/js/libs.js';
import { fixColors, themeColors } from './theme.js';
import { MAIN, OFFICE, PACK, sheetNames, XML } from './write.js';

const attr = (tag, name) => new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`).exec(tag)?.[1];
const plain = (text) => text.replace(/&(lt|gt|quot|apos|amp|#(\d+)|#x([\da-f]+));/gi, (_, k, dec, hex) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[k] ?? String.fromCodePoint(dec ? Number(dec) : parseInt(hex, 16))));
const relsOf = (path) => path.replace(/([^/]*)$/, '_rels/$1.rels');

/** 'xl/worksheets/sheet1.xml' 에서 본 '../drawings/a.xml' → 'xl/drawings/a.xml' */
function resolve(from, target) {
  if (target.startsWith('/')) return target.slice(1);
  const at = from.split('/').slice(0, -1);
  for (const step of target.split('/')) { if (step === '..') at.pop(); else if (step !== '.') at.push(step); }
  return at.join('/');
}

/** <fonts>…</fonts> 의 바로 아래 것들 */
function kids(xml, tag) {
  const body = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(xml)?.[1] ?? '';
  const out = [];
  let depth = 0;
  let start = 0;
  for (const m of body.matchAll(/<(\/?)[\w:]+[^>]*?(\/?)>/g)) {
    if (m[1]) { depth -= 1; if (!depth) out.push(body.slice(start, m.index + m[0].length)); } else if (m[2]) { if (!depth) out.push(m[0]); } else { if (!depth) start = m.index; depth += 1; }
  }
  return out;
}

/** 압축을 푼 엑셀 파일 → { read, has, sheets, … }. 드문 방식으로 적힌 파일이면 null (값만 옮기는 쪽으로) */
export async function unpack(bytes) {
  const { unzipSync, strFromU8 } = await zipLib();
  let parts;
  try { parts = unzipSync(bytes); } catch { return null; }
  const read = (path) => (parts[path] ? strFromU8(parts[path]).replace(/^\ufeff/, '') : '');
  const rels = (path) => new Map([...read(relsOf(path)).matchAll(/<Relationship\s[^>]*>/g)].map(([tag]) => [attr(tag, 'Id'), { type: attr(tag, 'Type').split('/').pop(), target: attr(tag, 'TargetMode') === 'External' ? null : resolve(path, plain(attr(tag, 'Target'))), raw: tag }]));
  const main = [...rels('').values()].find((r) => r.type === 'officeDocument')?.target;
  const book = main && read(main);
  if (!book || !/<workbook[\s>]/.test(book) || /date1904="(?:1|true)"/.test(book)) return null;
  const links = rels(main);
  const byType = (type) => [...links.values()].find((r) => r.type === type)?.target;
  const sheets = [...book.matchAll(/<sheet\s[^>]*>/g)].map(([tag]) => ({ name: plain(attr(tag, 'name')), path: links.get(attr(tag, 'r:id'))?.target, type: links.get(attr(tag, 'r:id'))?.type }));
  const styles = read(byType('styles') ?? 'xl/styles.xml');
  if (!/<styleSheet[\s>]/.test(styles) || sheets.some((s) => s.type !== 'worksheet' || !/<worksheet[\s>]/.test(read(s.path)))) return null;
  return { parts, read, rels, sheets, styles, book, strings: read(byType('sharedStrings') ?? ''), theme: byType('theme'), types: read('[Content_Types].xml') };
}

/** 여러 파일의 모양표를 하나로. add(styles) → 그 파일의 번호를 새 번호로 바꾸는 법 */
function stylePool() {
  const pool = { fonts: [], fills: [], borders: [], cellXfs: [], dxfs: [] };
  const forms = new Map();
  let first = null;
  return {
    add(xml) {
      const base = Object.fromEntries(Object.entries(pool).map(([k, list]) => [k, list.length]));
      const own = new Map(kids(xml, 'numFmts').map((tag) => [attr(tag, 'numFmtId'), attr(tag, 'formatCode')]));
      const form = (id) => { const z = own.get(id); if (z === undefined) return id; if (!forms.has(z)) forms.set(z, 164 + forms.size); return forms.get(z); };
      for (const k of ['fonts', 'fills', 'borders']) pool[k].push(...kids(xml, k));
      pool.dxfs.push(...kids(xml, 'dxfs').map((d) => d.replace(/numFmtId="(\d+)"/g, (_, id) => `numFmtId="${form(id)}"`)));
      const xfs = kids(xml, 'cellXfs').map((xf) => xf.replace(/^<xf[^>]*>/, (tag) => tag.replace(/\s(font|fill|border)Id="(\d+)"/g, (_, k, id) => ` ${k}Id="${Number(id) + base[`${k}s`]}"`).replace(/\snumFmtId="(\d+)"/, (_, id) => ` numFmtId="${form(id)}"`).replace(/\sxfId="\d+"/, ' xfId="0"')));
      pool.cellXfs.push(...(xfs.length ? xfs : ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>']));
      first ??= { base: (kids(xml, 'cellStyleXfs')[0] ?? '<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>').replace(/numFmtId="(\d+)"/, (_, id) => `numFmtId="${form(id)}"`), colors: /<colors>[\s\S]*?<\/colors>/.exec(xml)?.[0] ?? '' };
      return { cell: base.cellXfs, dxf: base.dxfs };
    },
    xml() {
      const list = (tag, items) => (items.length ? `<${tag} count="${items.length}">${items.join('')}</${tag}>` : '');
      return `${XML}<styleSheet xmlns="${MAIN}">${list('numFmts', [...forms].map(([z, id]) => `<numFmt numFmtId="${id}" formatCode="${z}"/>`))}${['fonts', 'fills', 'borders'].map((k) => list(k, pool[k])).join('')}${list('cellStyleXfs', [first.base])}${list('cellXfs', pool.cellXfs)}<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="${pool.dxfs.length}">${pool.dxfs.join('')}</dxfs>${first.colors}</styleSheet>`.replace(/\s(?:x14ac|x16r2|mc):[\w]+="[^"]*"/g, '');
    },
  };
}

/** 수식이 가리키는 시트 이름을 새 이름으로. 옮기지 않는 시트나 이름 붙인 범위를 쓰면 null (값만 남김) */
function moveFormula(formula, names, defined) {
  let ok = true;
  const out = plain(formula).split(/("(?:[^"]|"")*")/).map((piece, i) => {
    if (i % 2) return piece; // 따옴표 안의 글
    if (/[[\]]|#REF!/.test(piece) || defined.some((n) => new RegExp(`(^|[^\\p{L}\\d_.])${n.replace(/[.\\?]/g, '\\$&')}(?![\\p{L}\\d_.(!])`, 'iu').test(piece))) ok = false;
    return piece.replace(/('(?:[^']|'')+'|[\p{L}\d_.:]+)!/gu, (all, sheet) => {
      const to = names.get(sheet.replace(/^'|'$/g, '').replace(/''/g, "'").toLowerCase());
      if (!to) { ok = false; return all; }
      return `'${to.replace(/'/g, "''")}'!`;
    });
  }).join('');
  return ok ? esc(out).replace(/&quot;/g, '"') : null;
}

const DROP = /^(?:pivotTable|threadedComment|slicer|timeline|customProperty|queryTable)$/; // 통합 문서 전체와 얽힌 것

/** books: [{ book: unpack 결과, picks: [{ index, name }] }] → 새 파일(bytes). 시트 이름은 names 로 돌려줌 */
export async function gather(books) {
  const { strToU8 } = await zipLib();
  const pool = stylePool();
  const names = sheetNames(books.flatMap(({ picks }) => picks.map((p) => p.name)));
  const out = { '[Content_Types].xml': '' }; // 이것이 맨 앞에 있어야 하는 프로그램이 있음
  const strings = [];
  const sheets = [];
  const kinds = new Map();
  const ends = new Map();
  const defined = [];
  let tables = 0;
  let lost = 0; // 값만 남긴 수식
  const look = JSON.stringify(themeColors(books[0].book.read(books[0].book.theme ?? '')));
  for (const [n, { book, picks }] of books.entries()) {
    const dir = `xl/b${n + 1}/`;
    const move = (path) => dir + path.replace(/^xl\//, '');
    const colors = themeColors(book.read(book.theme ?? ''));
    const paint = Object.keys(colors).length && JSON.stringify(colors) !== look ? (xml) => fixColors(xml, colors) : (xml) => xml; // 색 묶음은 첫 파일 것만 담음
    const style = pool.add(paint(book.styles));
    const texts = kids(book.strings, 'sst').filter((si) => /^<si[\s>/]/.test(si));
    const placed = new Map();
    const textAt = (old) => { if (!placed.has(old)) placed.set(old, strings.push(texts[old] ?? '<si><t/></si>') - 1); return placed.get(old); }; // 쓰는 글만 담음: 옮기지 않는 시트의 글이 파일에 남지 않게
    const to = new Map(picks.map(({ index }, i) => [book.sheets[index].name.toLowerCase(), names[sheets.length + i]]));
    const named = [...book.book.matchAll(/<definedName\s([^>]*)>([^<]*)</g)].map(([, tag, ref]) => ({ name: plain(attr(` ${tag}`, 'name')), sheet: attr(` ${tag}`, 'localSheetId'), ref }));
    const words = named.map((d) => d.name).filter((d) => !d.startsWith('_xl'));
    const typeOf = (path) => new RegExp(`<Override[^>]*PartName="/${path.replace(/[.\\+*?^$()[\]{}|]/g, '\\$&')}"[^>]*>`).exec(book.types)?.[0];
    for (const [tag] of book.types.matchAll(/<Default\s[^>]*>/g)) ends.set(attr(tag, 'Extension').toLowerCase(), attr(tag, 'ContentType'));
    const formula = (f) => moveFormula(f, to, words);
    const done = new Set();

    const sheetXml = (xml) => {
      const shared = new Set(); // 값만 남긴 함께 쓰는 수식
      const cells = xml.replace(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, (_, tag, body = '') => {
        let head = tag.replace(/\s(?:cm|vm)="\d+"/g, '');
        head = /\ss="\d+"/.test(head) ? head.replace(/\ss="(\d+)"/, (__, s) => ` s="${Number(s) + style.cell}"`) : style.cell ? `${head} s="${style.cell}"` : head;
        let inner = body;
        if (/\st="s"/.test(head)) inner = inner.replace(/<v>(\d+)<\/v>/, (__, v) => `<v>${textAt(Number(v))}</v>`);
        inner = inner.replace(/<f([^>]*?)(?:\/>|>([^<]*)<\/f>)/, (all, ftag, f = '') => {
          const id = attr(ftag, 't') === 'shared' ? attr(ftag, 'si') : null;
          if (!f) { if (id !== null && shared.has(id)) { lost += 1; return ''; } return all; }
          const next = attr(ftag, 't') === 'dataTable' ? null : formula(f);
          if (next === null) { if (id !== null) shared.add(id); lost += 1; return ''; }
          return `<f${ftag}>${next}</f>`;
        });
        return inner ? `<c${head}>${inner}</c>` : `<c${head}/>`;
      });
      const inside = (tag) => new RegExp(`<${tag}\\b[^>]*?(?:/>|>[\\s\\S]*?</${tag}>)`, 'g');
      const refs = (block) => { // 조건부 서식·목록 고르기의 수식
        let ok = true;
        const next = block.replace(/<(formula[12]?)>([^<]*)<\/\1>/g, (all, tag, f) => { const moved = formula(f); if (moved === null) ok = false; return `<${tag}>${moved ?? f}</${tag}>`; });
        return ok ? next : '';
      };
      return cells
        .replace(/<row\b[^>]*>/g, (tag) => tag.replace(/\ss="(\d+)"/, (_, s) => ` s="${Number(s) + style.cell}"`))
        .replace(/<col\b[^>]*>/g, (tag) => tag.replace(/\sstyle="(\d+)"/, (_, s) => ` style="${Number(s) + style.cell}"`))
        .replace(inside('cfRule'), refs)
        .replace(/<conditionalFormatting\b[^>]*>\s*<\/conditionalFormatting>/g, '')
        .replace(inside('dataValidations'), (all) => { const kept = (all.match(inside('dataValidation')) ?? []).map(refs).filter(Boolean); return kept.length ? `<dataValidations count="${kept.length}">${kept.join('')}</dataValidations>` : ''; })
        .replace(/\sdxfId="(\d+)"/g, (_, id) => ` dxfId="${Number(id) + style.dxf}"`)
        .replace(/<extLst>[\s\S]*?<\/extLst>(?=\s*<\/worksheet>)/, (all) => (/slicer|timeline|!/i.test(all) ? '' : all))
        .replace(/\stabSelected="1"/, '');
    };

    /** 시트에서 이어진 그림·차트·메모를 따라가며 옮김 */
    const carry = (path) => {
      if (done.has(path) || !book.parts[path]) return;
      done.add(path);
      const xml = /\.(xml|vml)$/i.test(path);
      let body = xml ? book.read(path) : book.parts[path];
      const type = typeOf(path);
      if (type) kinds.set(move(path), attr(type, 'ContentType'));
      const gone = [];
      const kept = [];
      for (const [id, { type: kind, target, raw }] of book.rels(path)) {
        if (target !== null && (DROP.test(kind) || !target.startsWith('xl/') || !book.parts[target])) { gone.push(id); continue; }
        kept.push(target !== null && /Target="\//.test(raw) ? raw.replace(/Target="\/([^"]*)"/, (_, t) => `Target="/${move(t)}"`) : raw);
        if (target !== null) carry(target);
      }
      if (/\/worksheets\//.test(path) || book.sheets.some((s) => s.path === path)) body = sheetXml(paint(body));
      else if (/<table\s/.test(body) && /\/tables\//.test(path)) {
        tables += 1;
        const id = tables;
        body = body.replace(/<table\s[^>]*>/, (tag) => tag.replace(/\sid="\d+"/, ` id="${id}"`).replace(/\s(name|displayName)="([^"]*)"/g, (_, k, v) => ` ${k}="${n ? `${v}_${id}` : v}"`)).replace(/(DxfId|dxfId)="(\d+)"/g, (_, k, v) => `${k}="${Number(v) + style.dxf}"`).replace(/<(calculatedColumnFormula|totalsRowFormula)[^>]*>[\s\S]*?<\/\1>/g, '');
      } else if (/\/charts\//.test(path) && xml) body = body.replace(/<((?:\w+:)?f)>([^<]*)<\/\1>/g, (all, tag, f) => { const moved = formula(f); return moved === null ? all : `<${tag}>${moved}</${tag}>`; });
      if (xml && /\/(?:charts|drawings)\//.test(path)) body = paint(body);
      for (const id of gone) if (xml) body = body.replace(new RegExp(`<[\\w:]+\\s[^>]*r:id="${id}"[^>]*/>`, 'g'), '');
      out[move(path)] = typeof body === 'string' ? strToU8(body) : body;
      if (kept.length) out[relsOf(move(path))] = `${XML}<Relationships xmlns="${PACK}/relationships">${kept.join('')}</Relationships>`;
    };

    for (const { index } of picks) {
      carry(book.sheets[index].path);
      for (const d of named) if (d.sheet === String(index) && /^_xlnm\.Print_(Area|Titles)$/.test(d.name)) { const ref = moveFormula(d.ref, to, []); if (ref) defined.push(`<definedName name="${d.name}" localSheetId="${sheets.length}">${ref}</definedName>`); }
      sheets.push(move(book.sheets[index].path));
    }
    if (!n && book.theme && book.parts[book.theme]) out['xl/theme/theme1.xml'] = book.parts[book.theme];
  }
  const rel = (id, type, target) => `<Relationship Id="${id}" Type="${OFFICE}/${type}" Target="${target}"/>`;
  const over = (path, type) => `<Override PartName="/${path}" ContentType="${type}"/>`;
  const own = (path, type) => over(path, `application/vnd.openxmlformats-officedocument.${type}+xml`);
  ends.set('rels', 'application/vnd.openxmlformats-package.relationships+xml');
  ends.set('xml', 'application/xml');
  const theme = out['xl/theme/theme1.xml'];
  const extra = [['styles', 'styles.xml', 'spreadsheetml.styles'], ...(strings.length ? [['sharedStrings', 'sharedStrings.xml', 'spreadsheetml.sharedStrings']] : []), ...(theme ? [['theme', 'theme/theme1.xml', 'theme']] : [])];
  Object.assign(out, {
    'xl/styles.xml': pool.xml(),
    ...(strings.length ? { 'xl/sharedStrings.xml': `${XML}<sst xmlns="${MAIN}" count="${strings.length}" uniqueCount="${strings.length}">${strings.join('')}</sst>` } : {}),
    'xl/workbook.xml': `${XML}<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheets>${names.map((name, i) => `<sheet name="${esc(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${defined.length ? `<definedNames>${defined.join('')}</definedNames>` : ''}<calcPr fullCalcOnLoad="1"/></workbook>`,
    'xl/_rels/workbook.xml.rels': `${XML}<Relationships xmlns="${PACK}/relationships">${sheets.map((path, i) => rel(`rId${i + 1}`, 'worksheet', path.slice(3))).join('')}${extra.map(([type, path], i) => rel(`rId${sheets.length + i + 1}`, type, path)).join('')}</Relationships>`,
    '_rels/.rels': `${XML}<Relationships xmlns="${PACK}/relationships">${rel('rId1', 'officeDocument', 'xl/workbook.xml')}</Relationships>`,
    '[Content_Types].xml': `${XML}<Types xmlns="${PACK}/content-types">${[...ends].map(([e, t]) => `<Default Extension="${e}" ContentType="${t}"/>`).join('')}${own('xl/workbook.xml', 'spreadsheetml.sheet.main')}${extra.map(([, path, type]) => own(`xl/${path}`, type)).join('')}${[...kinds].map(([path, type]) => over(path, type)).join('')}</Types>`,
  });
  return { bytes: await zip(out), names, lost };
}
