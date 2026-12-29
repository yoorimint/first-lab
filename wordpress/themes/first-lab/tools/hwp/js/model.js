// 문서를 '문단과 표'로 정리 (워드·엑셀로 바꿀 때 씀). 화면 없이 검사할 수 있는 계산만

/** 쪽마다의 글자 조각·표 자리 → [{type:'text', runs, align}, {type:'table', rows, cols, widths, cells}] (위에서부터) */
export function toBlocks(pages, alignOf = () => 'left') {
  const blocks = [];
  const tables = new Map();
  const texts = new Map();
  for (const { controls, runs } of pages) {
    const found = [];
    const spots = []; // 이 쪽에 놓인 칸 자리 (칸 번호는 쪽마다 새로 매겨져서 믿을 수 없음)
    for (const c of controls) {
      if (c.type !== 'table' || c.cellPath) continue;
      const key = `${c.secIdx}/${c.paraIdx}/${c.controlIdx}`;
      let t = tables.get(key);
      if (!t) { t = { type: 'table', y: c.y, rows: c.rowCount, cols: c.colCount, cells: new Map() }; tables.set(key, t); found.push(t); }
      for (const cell of c.cells) {
        const id = `${cell.row}/${cell.col}`;
        if (!t.cells.has(id)) t.cells.set(id, { ...cell, paras: new Map() });
        spots.push({ ...cell, paras: t.cells.get(id).paras });
      }
    }
    for (const r of runs) {
      const [x, y] = [r.x + r.w / 2, r.y + r.h / 2];
      const cell = r.cellPath && spots.find((c) => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h);
      const box = cell ? cell.paras : texts;
      const key = r.cellPath ? `${r.secIdx}/${r.parentParaIdx}/${JSON.stringify(r.cellPath)}` : `${r.secIdx}/${r.paraIdx}`;
      let para = box.get(key);
      if (!para) { para = { type: 'text', y: r.y, runs: [], align: alignOf(r) }; box.set(key, para); if (!cell) found.push(para); }
      if (!para.runs.some((o) => o.charStart === r.charStart)) para.runs.push(r); // 쪽마다 되풀이되는 제목 줄은 한 번만
    }
    blocks.push(...found.sort((a, b) => a.y - b.y));
  }
  return blocks.map((b) => (b.type === 'table' ? { ...b, widths: widthsOf(b), cells: [...b.cells.values()].map((c) => ({ ...c, paras: [...c.paras.values()] })) } : b));
}

/** 누른 곳이 낱말 중간이면 그 낱말 뒤로 ('생년|월일' → '생년월일|'). 칸 이름 바로 뒤에 쓸 때는 한 칸 띄움 */
export function writeSpot(text, offset, inTable) {
  const chars = [...text];
  let at = Math.min(offset, chars.length);
  if (at > 0 && chars[at - 1].trim()) while (at < chars.length && /[\p{L}\p{N}]/u.test(chars[at])) at++;
  const lead = inTable && at === chars.length && /[\p{L}\p{N}:)]/u.test(chars[at - 1] ?? '') ? ' ' : '';
  return { offset: at, lead };
}

/** 글이나 표가 종이 아래로 넘쳤나 (쪽을 못 넘기는 표에 길게 쓰면 부품이 그대로 잘라 버림) */
export const isCut = ({ height }, { controls }, { runs }) => [...controls, ...runs].some((o) => o.y + o.h > height + 1);

export const textOf = (para) => para.runs.map((r) => r.text).join('');

/** 합친 칸이 많아도 열마다의 폭을 되짚음 */
function widthsOf({ cols, cells }) {
  const edge = new Array(cols + 1);
  for (const c of cells.values()) { edge[c.col] ??= c.x; edge[c.col + c.colSpan] ??= c.x + c.w; }
  edge[0] ??= 0;
  edge[cols] ??= edge.findLast((e) => e !== undefined) + 20;
  for (let i = 1; i < cols; i++) {
    if (edge[i] !== undefined) continue;
    let next = i;
    while (edge[next] === undefined) next++;
    edge[i] = edge[i - 1] + (edge[next] - edge[i - 1]) / (next - i + 1);
  }
  return Array.from({ length: cols }, (_, i) => Math.max(1, edge[i + 1] - edge[i]));
}

/** 표 → 줄마다 [칸 글자, …]. 글자가 하나도 없는 줄·열은 빼고, 한 칸만 찬 줄은 문단마다 한 줄로 (큰 제목 + 소제목) */
export function toRows({ rows, cols, cells }) {
  const grid = Array.from({ length: rows }, () => new Array(cols).fill(''));
  for (const c of cells) if (grid[c.row]) grid[c.row][c.col] = c.paras.map((p) => textOf(p).trim()).filter(Boolean).join('\n');
  const used = Array.from({ length: cols }, (_, i) => grid.some((r) => r[i]));
  return grid.map((r) => r.filter((_, i) => used[i])).flatMap((r) => {
    const filled = r.filter(Boolean);
    return filled.length > 1 ? [r] : filled.flatMap((t) => t.split('\n').map((text) => r.map((v) => (v ? text : ''))));
  });
}

/** 단어 찾기: 띄어쓰기·대소문자는 안 따짐 ('성 명' = '성명'). 찾은 곳마다 칠할 네모들 (줄이 바뀌면 여럿) */
export function findWord(runs, word) {
  const flat = (t) => t.replace(/\s/g, '').toLowerCase();
  const want = flat(word);
  if (!want) return [];
  const paras = new Map();
  for (const r of runs) {
    const key = `${r.secIdx}/${r.parentParaIdx}/${r.paraIdx}/${JSON.stringify(r.cellPath)}`;
    const letters = [...r.text].map((ch, i) => ({ ch: flat(ch), x: r.x + r.charX[i], right: r.x + (r.charX[i + 1] ?? r.w), y: r.y, h: r.h })).filter((c) => c.ch);
    paras.set(key, [...(paras.get(key) ?? []), ...letters]);
  }
  const found = [];
  for (const letters of paras.values()) {
    const text = letters.map((c) => c.ch[0]).join('');
    for (let at = text.indexOf(want); at >= 0; at = text.indexOf(want, at + want.length)) {
      const boxes = [];
      for (const c of letters.slice(at, at + want.length)) {
        const last = boxes.at(-1);
        if (last && Math.abs(last.y - c.y) < c.h / 2) last.w = c.right - last.x; else boxes.push({ x: c.x, y: c.y, w: c.right - c.x, h: c.h });
      }
      found.push(boxes);
    }
  }
  return found;
}

const px = (v) => Math.round(v * 15); // 화면 1px = 15/20pt

/** 문단과 표 → 워드 본문 XML */
export function toWordBody(blocks, esc) {
  const run = (r) => `<w:r><w:rPr><w:rFonts w:ascii="Malgun Gothic" w:hAnsi="Malgun Gothic" w:eastAsia="Malgun Gothic"/>${r.bold ? '<w:b/>' : ''}${r.italic ? '<w:i/>' : ''}${r.underline ? '<w:u w:val="single"/>' : ''}${/^#(?!000000)[0-9a-f]{6}$/i.test(r.textColor) ? `<w:color w:val="${r.textColor.slice(1)}"/>` : ''}<w:sz w:val="${Math.max(12, Math.round(r.fontSize * 1.5))}"/></w:rPr><w:t xml:space="preserve">${esc(r.text)}</w:t></w:r>`;
  const para = (p) => `<w:p><w:pPr><w:spacing w:after="0"/>${{ center: '<w:jc w:val="center"/>', right: '<w:jc w:val="right"/>' }[p.align] ?? ''}</w:pPr>${p.runs.map(run).join('')}</w:p>`;
  const table = (t) => {
    const owner = Array.from({ length: t.rows }, () => new Array(t.cols));
    for (const c of t.cells) for (let r = c.row; r < Math.min(t.rows, c.row + c.rowSpan); r++) for (let k = c.col; k < Math.min(t.cols, c.col + c.colSpan); k++) owner[r][k] = c;
    const rows = owner.map((line, r) => {
      const cells = [];
      for (let k = 0; k < t.cols;) {
        const c = line[k];
        const span = c ? Math.max(1, c.col + c.colSpan - k) : 1;
        const merge = c?.rowSpan > 1 ? (c.row === r ? '<w:vMerge w:val="restart"/>' : '<w:vMerge/>') : '';
        cells.push(`<w:tc><w:tcPr><w:tcW w:w="${px(t.widths.slice(k, k + span).reduce((a, b) => a + b, 0))}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}${merge}<w:vAlign w:val="center"/></w:tcPr>${(c?.row === r && c.paras.map(para).join('')) || '<w:p/>'}</w:tc>`);
        k += span;
      }
      const low = Math.min(...line.filter((c) => c?.rowSpan === 1).map((c) => c.h));
      return `<w:tr>${Number.isFinite(low) ? `<w:trPr><w:trHeight w:val="${px(low)}"/></w:trPr>` : ''}${cells.join('')}</w:tr>`;
    });
    const side = (s) => `<w:${s} w:val="single" w:sz="4" w:color="888888"/>`;
    return `<w:tbl><w:tblPr><w:tblW w:w="${px(t.widths.reduce((a, b) => a + b, 0))}" w:type="dxa"/><w:jc w:val="center"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(side).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="60" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${t.widths.map((w) => `<w:gridCol w:w="${px(w)}"/>`).join('')}</w:tblGrid>${rows.join('')}</w:tbl><w:p/>`;
  };
  return blocks.map((b) => (b.type === 'table' ? table(b) : para(b))).join('');
}

/** 글자 조각 → 글자 인식 줄 꼴 (PDF 에 보이지 않는 글자를 까는 hiddenText 가 받는 모양) */
export const asLine = (r) => {
  const bbox = { x0: r.x, x1: r.x + r.w, y0: r.y, y1: r.y + r.h };
  const words = [...r.text].flatMap((ch, i) => (ch.trim() ? [{ text: ch, bbox: { x0: r.x + r.charX[i], x1: r.x + (r.charX[i + 1] ?? r.w) } }] : []));
  return { text: r.text, words, bbox, baseline: { x0: bbox.x0, x1: bbox.x1, y0: r.y + r.h * 0.85, y1: r.y + r.h * 0.85 } };
};
