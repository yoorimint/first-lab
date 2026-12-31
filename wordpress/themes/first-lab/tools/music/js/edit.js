// 찾아낸 음에 사람이 고친 것을 입혀 악보로. 고친 것은 음 번호(id)로 기억해서 박자를 바꿔도 남음
import { METERS } from './beat.js';
import { keyName, moveKey } from './key.js';
import { arrange, toScore } from './score.js';

/** choice: { shift: 마디 시작 옮김(박), move: 조옮김(반음), part: 'all'|'right'|'tune' }, edits: Map(id → { pitch, left, gone }) */
export function build(found, choice, edits) {
  const { beat } = METERS[found.meter];
  let events = found.events.filter((e) => !edits.get(e.id)?.gone).map((e) => {
    const fixed = { ...e, ...edits.get(e.id) };
    return { ...fixed, pitch: fixed.pitch + choice.move, at: fixed.at + choice.shift * beat };
  });
  let twoHands = found.twoHands || [...edits.values()].some((e) => e.left && !e.gone); // 왼손으로 옮긴 음이 있을 때만 두 단
  if (choice.part !== 'all') {
    const right = events.filter((e) => !e.left);
    events = right.length ? right : events;
    twoHands = false;
  }
  if (choice.part === 'tune') events = events.filter((e) => !events.some((o) => o.at === e.at && o.pitch > e.pitch));
  if (!events.length) return null;
  return toScore({ meter: found.meter, tempo: found.tempo, events, twoHands, key: moveKey(found.key, choice.move) });
}

/** 사람이 넣은 음. 박자를 다시 셀 때도 남도록 그 자리의 시각(초)을 둘레 음에서 어림함 */
export function newNote(found, { id, pitch, at, left }) {
  const { beat } = METERS[found.meter];
  const cell = 60 / found.tempo / beat;
  const near = found.events.reduce((a, b) => (Math.abs(b.at - at) < Math.abs(a.at - at) ? b : a));
  const start = Math.max(0, near.start + (at - near.at) * cell);
  return { id, pitch, at, left, ring: beat, start, end: start + beat * cell, power: 0.5, added: true };
}

/** 한 음을 같은 높이의 둘로. 이어 부른 같은 음이 하나로 잡혔을 때 → { first, second } 또는 너무 짧으면 null */
export function splitNote(event, id) {
  const half = Math.round(event.ring / 2);
  if (event.ring < 2) return null;
  const middle = event.start + ((event.end - event.start) * half) / event.ring;
  return { first: { ...event, ring: half, end: middle }, second: { ...event, id, at: event.at + half, ring: event.ring - half, start: middle } };
}

/** 고른 박자표·음표 길이로 다시 적음. 두 배는 칸만 늘리면 되고, 절반은 16분음표가 겹치지 않게 다시 셈 */
export function rewrite(notes, { meter, speed }) {
  const plain = arrange(notes, { meter });
  if (speed === 2) return { ...plain, tempo: plain.tempo * 2, events: plain.events.map((e) => ({ ...e, at: e.at * 2, ring: e.ring * 2 })) };
  return speed === 1 ? plain : arrange(notes, { meter: plain.meter, around: plain.tempo * speed });
}

const MOVES = [0, ...Array.from({ length: 12 }, (_, i) => i + 1), ...Array.from({ length: 12 }, (_, i) => i - 12)];
const howFar = (by) => (by ? `${Math.abs(by) === 12 ? '한 옥타브' : `반음 ${Math.abs(by)}개`} ${by > 0 ? '위로' : '아래로'}` : '원래');
/** 고를 수 있는 조 [[옮길 반음, 이름]]. 원래 조가 맨 앞 */
export const keyChoices = (key) => MOVES.map((by) => [by, `${keyName(moveKey(key, by))} (${howFar(by)})`]);
