// 찾아낸 음에 사람이 고친 것을 입혀 악보로. 고친 것은 음 번호(id)로 기억해서 박자를 바꿔도 남음
import { METERS } from './beat.js';
import { keyName, moveKey } from './key.js';
import { toScore } from './score.js';

/** choice: { shift: 마디 시작 옮김(박), move: 조옮김(반음), part: 'all'|'right'|'tune' }, edits: Map(id → { pitch, left, gone }) */
export function build(found, choice, edits) {
  const { beat } = METERS[found.meter];
  let events = found.events.filter((e) => !edits.get(e.id)?.gone).map((e) => {
    const fixed = { ...e, ...edits.get(e.id) };
    return { ...fixed, pitch: fixed.pitch + choice.move, at: fixed.at + choice.shift * beat };
  });
  let twoHands = found.twoHands || [...edits.values()].some((e) => e.left !== undefined && !e.gone);
  if (choice.part !== 'all') {
    const right = events.filter((e) => !e.left);
    events = right.length ? right : events;
    twoHands = false;
  }
  if (choice.part === 'tune') events = events.filter((e) => !events.some((o) => o.at === e.at && o.pitch > e.pitch));
  if (!events.length) return null;
  return toScore({ meter: found.meter, tempo: found.tempo, events, twoHands, key: moveKey(found.key, choice.move) });
}

/** 고를 수 있는 조 [[옮길 반음, 이름]]. 원래 조가 맨 앞 */
export const keyChoices = (key) => [0, 1, 2, 3, 4, 5, 6, -5, -4, -3, -2, -1].map((by) => [by, `${keyName(moveKey(key, by))}${by ? (by > 0 ? ` (${by} 올림)` : ` (${-by} 내림)`) : ' (녹음 그대로)'}`]);
