// 악보를 화면에 그리고, 그림 속 음표와 악보 자료를 이어 줌
import { toAbc } from './abc.js';
import { drawer } from './libs.js';

const FONTS = { vocalfont: 'sans-serif 13', tempofont: 'serif 15', measurefont: 'serif 12', barnumbers: 0 };

/** into 안에 줄마다 svg 하나씩. → 음표들 [{ entry, side, box }] (entry 는 score 의 한 칸, box 는 그림) */
export async function draw(score, into, { width, names = false, words = false, onPick } = {}) {
  const ABCJS = await drawer();
  const abc = toAbc(score, { names, words, width: (width - 90) / (names || words ? 11 : 9.5) });
  const [tune] = ABCJS.renderAbc(into, abc, {
    staffwidth: width, paddingleft: 4, paddingright: 4, paddingtop: 4, paddingbottom: 4, add_classes: true, oneSvgPerLine: true, format: FONTS,
    ...(onPick && { clickListener: (el) => { const hit = marks.find((m) => m.el === el); if (hit) onPick(hit); }, selectTypes: ['note'], selectionColor: 'currentColor' }),
  });
  for (const svg of into.querySelectorAll('svg')) fit(svg, width + 8);
  const queues = score.staves.map((s) => s.bars.flat());
  const marks = [];
  for (const line of tune.lines) {
    line.staff?.forEach((staff, side) => {
      for (const el of staff.voices[0]) if (el.el_type === 'note') marks.push({ el, side, entry: queues[side].shift(), box: el.abselem.elemset[0] });
    });
  }
  return marks;
}

/** 좁은 화면에 음표가 많아 넘치면 그 줄만 줄임 (abcjs 는 넘친 만큼 잘라 버림) */
function fit(svg, most) {
  const { x, width } = svg.getBBox();
  const right = Math.ceil(x + width) + 2;
  if (right <= most) return;
  const height = Number(svg.getAttribute('height'));
  svg.setAttribute('viewBox', `0 0 ${right} ${height}`);
  svg.setAttribute('width', most);
  svg.setAttribute('height', (height * most) / right);
}
