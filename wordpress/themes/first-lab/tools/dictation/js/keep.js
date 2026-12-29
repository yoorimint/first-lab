// 적은 글과 그 파일을 이 브라우저에 넣어 둠: 창을 닫았다 와도 이어서 고치게. 마지막 것 하나만, 두 주 동안
import { shelf } from '../../pdf/js/shelf.js';

const HOLD = 14 * 24 * 60 * 60 * 1000;
const BIGGEST = 300e6; // 이보다 큰 파일은 넣지 않음
const store = shelf('fl-dictation', 'work');

/** work: { name, file, seconds, picture, stored, lines }. 파일은 처음 한 번만 넣음. 넣지 못했으면 false */
export async function keep({ name, file, seconds, picture, stored, lines }) {
  if (file.size > BIGGEST) return false;
  const bare = lines.map(({ from, to, text, words }) => ({ from, to, text, words: words?.map((w) => ({ text: w.text, from: w.from, to: w.to, sure: w.sure })) }));
  return store.put({ ...(!stored && { file }), work: { name, seconds, picture, lines: bare, day: Date.now() } });
}

/** 넣어 둔 것 (파일 빼고). 없거나 오래됐으면 null */
export async function keptWork() {
  const work = await store.get('work');
  if (work && Date.now() - work.day > HOLD) { await forget(); return null; }
  return work ?? null;
}
export const keptFile = () => store.get('file');
export const forget = () => store.clear();
