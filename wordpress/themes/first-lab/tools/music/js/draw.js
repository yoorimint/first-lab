// 악보를 화면에 그리고, 그림 속 음표와 악보 자료를 이어 줌
import { toAbc } from './abc.js';
import { drawer } from './libs.js';

const FONTS = { vocalfont: 'sans-serif 13', tempofont: 'serif 15', measurefont: 'serif 12', barnumbers: 0 };

const MANY = 4; // 올림표·내림표가 이만큼이면 '레♭' 같은 이름이 많아 서로 붙음 → 한 줄에 덜 적음
/** into 안에 줄마다 svg 하나씩. → 음표들 [{ entry, side, box }] (entry 는 score 의 한 칸, box 는 그림) */
export async function draw(score, into, { width, names = false, words = false, onPick } = {}) {
  const ABCJS = await drawer();
  const abc = toAbc(score, { names, words, width: (width - 90) / (names && names !== 'movable' && Math.abs(score.key.signs) >= MANY ? 14 : names || words ? 11 : 9.5) });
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

/** 줄 그림이 칸 밖으로 나가면(넘친 음표, 높은 꼬리) 칸을 넓히고 그만큼 줄여 보임. abcjs 는 넘친 만큼 잘라 버림 */
function fit(svg, most) {
  const { x, y, width, height } = svg.getBBox();
  const { y: top, height: tall } = svg.viewBox.baseVal; // 둘째 줄부터는 top 이 0 이 아님 (0 으로 적었다가 그 줄이 통째로 안 보였음)
  const right = Math.max(most, Math.ceil(x + width) + 2);
  const from = Math.min(top, Math.floor(y) - 2);
  const room = Math.max(top + tall, Math.ceil(y + height) + 2) - from;
  svg.setAttribute('viewBox', `0 ${from} ${right} ${room}`);
  svg.setAttribute('width', most);
  svg.setAttribute('height', (room * most) / right);
}
