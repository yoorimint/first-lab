// 엑셀에서 색만 칠해 둔 칸 찾기: 글자 없이 칸을 칠해 기간을 나타낸 일정표를 읽으려고. 화면 없음 (검사: tests/test_gantt_tool.mjs)
const attr = (tag, key) => new RegExp(`\\s${key}="([^"]*)"`).exec(tag)?.[1] ?? '';
const all = (xml, name) => xml.match(new RegExp(`<(?:\\w+:)?${name}\\b(?:[^>]*/>|[^]*?</(?:\\w+:)?${name}>)`, 'g')) ?? [];
const part = (xml, name) => all(xml, name)[0] ?? '';
const plain = (text) => text.replace(/&(amp|lt|gt|quot|apos);/g, (_, key) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[key]);
/** 'AB12' → [줄, 칸] (0부터) */
const spotOf = (ref) => { const [, letters, row] = /^([A-Z]+)(\d+)$/.exec(ref) ?? []; return letters ? [Number(row) - 1, [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1] : null; };
/** 채우기 하나의 색. 안 칠했거나 흰색이면 '' */
function colorOf(fill) {
  const kind = attr(part(fill, 'patternFill'), 'patternType');
  if (/<(?:\w+:)?gradientFill/.test(fill)) return 'gradient';
  if (!kind || kind === 'none') return '';
  const tag = part(fill, 'fgColor');
  const [rgb, theme, tint, index] = ['rgb', 'theme', 'tint', 'indexed'].map((key) => attr(tag, key));
  if (/^(?:..)?FFFFFF$/i.test(rgb) || (theme === '0' && !Number(tint)) || index === '9' || index === '1') return '';
  return `${rgb}/${theme}/${tint}/${index}/${kind}`;
}

/** 압축을 푼 엑셀(글자로) → Map(시트 이름 → 줄마다 { 칸: 색 }). read(이름) → XML 글 */
export function paintedCells(read) {
  const styles = read('xl/styles.xml');
  const fills = all(part(styles, 'fills'), 'fill').map(colorOf);
  const looks = all(part(styles, 'cellXfs'), 'xf').map((xf) => fills[Number(attr(xf, 'fillId'))] ?? '');
  const files = new Map(all(read('xl/_rels/workbook.xml.rels'), 'Relationship').map((one) => [attr(one, 'Id'), attr(one, 'Target').replace(/^\/?(?:xl\/)?/, 'xl/')]));
  return new Map(all(part(read('xl/workbook.xml'), 'sheets'), 'sheet').map((one) => {
    const rows = [];
    for (const [cell] of read(files.get(attr(one, 'r:id')) ?? '').matchAll(/<(?:\w+:)?c\s[^>]*>/g)) {
      const spot = spotOf(attr(cell, 'r'));
      const color = looks[Number(attr(cell, 's'))];
      if (spot && color) (rows[spot[0]] ??= {})[spot[1]] = color;
    }
    return [plain(attr(one, 'name')), rows];
  }));
}
/** 칠한 빈 칸에 ■ 를 적은 표. 줄 전체를 꾸미려고 이름 칸과 같은 색을 칠한 것은 뺌 */
export function withMarks(grid, painted) {
  const length = Math.max(grid.length, painted.length);
  return Array.from({ length }, (_, r) => {
    const row = [...(grid[r] ?? [])];
    const colors = painted[r] ?? {};
    const first = row.findIndex((cell) => String(cell ?? '').trim());
    if (first < 0) return row;
    for (const [c, color] of Object.entries(colors)) if (Number(c) > first && !String(row[c] ?? '').trim() && color !== colors[first]) row[c] = '■';
    return Array.from(row, (cell) => cell ?? '');
  });
}
