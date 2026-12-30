// 자리표가 든 문서(HWPX 의 XML) → 사람마다 채워 이어 붙임. 화면 없이 계산만 (검사: tests/test_merge_tool.mjs)
import { josaAfter } from './words.js';

const FIRST = 0xe0a0; // 글에 나오지 않는 글자를 자리표로 씀
export const MOST_PLACES = 60;
export const markOf = (k) => String.fromCharCode(FIRST + k);
const MARK = `[${markOf(0)}-${markOf(MOST_PLACES - 1)}]`;
const JOSA = '을\\(를\\)|를\\(을\\)|은\\(는\\)|는\\(은\\)|이\\(가\\)|가\\(이\\)|과\\(와\\)|와\\(과\\)|\\(으\\)로|으로(?=서|써|부터|[^가-힣]|$)|로(?=서|써|부터|[^가-힣]|$)|[은는이가을를과와](?![가-힣(])';
const SPOT = new RegExp(`(${MARK})(?:((?:<[^>]*>)*)(${JOSA}))?`, 'g');
const esc = (text) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/\t/g, ' ').replace(/\r\n?|\n/g, '<hp:lineBreak/>');

const MARKED = new RegExp(MARK);
export const hasMark = (text) => MARKED.test(text);
/** 문서의 표들 [[칸의 글]]. 표 안의 표는 바깥 칸의 글에서 뺌 */
function tablesOf(xml) {
  const [out, open] = [[], []];
  for (const [tag] of xml.matchAll(/<hp:tbl\b|<\/hp:tbl>|<hp:tc\b|<\/hp:tc>|<hp:t>[^<]*|<[^>]*>[^<]*/g)) {
    const text = tag.replace(/^<[^>]*>?/, '').trim();
    const at = open.at(-1);
    if (tag.startsWith('<hp:tbl')) open.push([]);
    else if (tag === '</hp:tbl>') out.push(open.pop());
    else if (tag.startsWith('<hp:tc') && !/^<hp:tc[A-Z]/.test(tag)) at?.push('');
    else if (text && at?.length) at[at.length - 1] += text;
  }
  return out;
}
/** 한 장에 몇 명이 들어가는지: 이름표처럼 자리표가 든 표의 칸들이 모두 같은 수로 되풀이될 때만 그 수, 아니면 1 */
export function setsIn(xmls) {
  const inside = xmls.flatMap(tablesOf).filter((cells) => cells.some(hasMark));
  const count = new Map();
  for (const text of inside.flat().filter(Boolean)) count.set(text, (count.get(text) ?? 0) + 1);
  const marks = (text) => (text.match(new RegExp(MARK, 'g')) ?? []).length;
  if (!count.size || marks(xmls.join('')) !== marks(inside.flat().join(''))) return 1; // 표 밖에도 있으면 한 사람의 문서
  const [many] = count.values();
  const once = [...count.keys()].flatMap((text) => text.match(new RegExp(MARK, 'g')) ?? []);
  return [...count.values()].every((n) => n === many) && new Set(once).size === once.length ? many : 1;
}

const GONE = '\ue0ff'; // 넣을 사람이 없는 자리
const CELL = /<hp:tc\b(?:(?!<hp:tc\b)[^])*?<\/hp:tc>/g; // 가장 안쪽 칸
/** 넣을 사람이 없는 칸은 '귀하' 같은 글까지 비움 */
const emptyCells = (xml) => (xml.includes(GONE) ? xml.replace(CELL, (cell) => (cell.includes(GONE) ? cell.replace(/<hp:t>[^]*?<\/hp:t>/g, '<hp:t></hp:t>') : cell)).replaceAll(GONE, '') : xml);
/** 자리표를 값으로. say(자리 번호, 그 자리의 몇째인지) → 글, 넣을 사람이 없으면 null */
export function fillXml(xml, say, seen = []) {
  return emptyCells(xml.replace(SPOT, (_, mark, tags = '', josa = '') => {
    const k = mark.charCodeAt(0) - FIRST;
    seen[k] = (seen[k] ?? -1) + 1;
    const said = say(k, seen[k]);
    if (said === null) return GONE + tags + josa;
    const text = String(said ?? '');
    return esc(text) + tags + (josa && text ? josaAfter(text, josa) : josa);
  }));
}

const SECTION = /^Contents\/section(\d+)\.xml$/;
/** parts: 압축을 푼 HWPX { 이름: 글 또는 바이트 } → 본보기 */
export function stemOf(parts) {
  const names = Object.keys(parts).filter((name) => SECTION.test(name)).sort((a, b) => SECTION.exec(a)[1] - SECTION.exec(b)[1]);
  return { parts, xmls: names.map((name) => parts[name]) };
}
/** 본보기를 many 벌 만들어 이음. 벌마다 구역이 따로라 쪽 번호도 1부터. sayOf(벌) → say */
export function repeat({ parts, xmls }, many, sayOf) {
  const out = { ...parts };
  const more = [];
  for (let n = 0; n < many; n += 1) {
    const [say, seen] = [sayOf(n), []];
    xmls.forEach((xml, i) => {
      const id = n * xmls.length + i;
      const own = i || many === 1 ? xml : xml.replace(/(<hp:startNum\b[^>]*\spage=")\d+"/, '$11"');
      out[`Contents/section${id}.xml`] = fillXml(own, say, seen);
      if (n) more.push(id);
    });
  }
  out['Contents/content.hpf'] = parts['Contents/content.hpf']
    .replace('</opf:manifest>', `${more.map((id) => `<opf:item id="section${id}" href="Contents/section${id}.xml" media-type="application/xml"/>`).join('')}</opf:manifest>`)
    .replace('</opf:spine>', `${more.map((id) => `<opf:itemref idref="section${id}" linear="yes"/>`).join('')}</opf:spine>`);
  out['Contents/header.xml'] = parts['Contents/header.xml'].replace(/secCnt="\d+"/, `secCnt="${many * xmls.length}"`);
  return out;
}
