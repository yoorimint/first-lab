// 옮기던 문서를 이 브라우저에 넣어 둠: 창을 닫았다 와도 이어서. 마지막 것 하나만, 두 주 동안
import { shelf } from '../../pdf/js/shelf.js';

const HOLD = 14 * 24 * 60 * 60 * 1000;
const BIGGEST = 100e6;
const store = shelf('fl-translate', 'work');
const DONE = ['ko', 'first', 'said', 'whole'];

export async function keep({ file, lang, units, stored }) {
  if (file.size > BIGGEST) return false;
  const done = units.map((u) => (u.ko === undefined ? null : DONE.map((key) => u[key])));
  return store.put({ ...(!stored && { file: new Blob([await file.arrayBuffer()], { type: file.type }) }), work: { name: file.name, lang, done, day: Date.now() } });
}
export async function keptWork() {
  const work = await store.get('work');
  if (work && Date.now() - work.day > HOLD) { await forget(); return null; }
  return work ?? null;
}
export async function keptFile(name) {
  const blob = await store.get('file');
  return blob ? new File([blob], name, { type: blob.type }) : null;
}
/** 넣어 둔 번역을 다시 연 문서에. 토막 수가 다르면 (읽는 법이 바뀐 새 판) 처음부터 */
export function refill(units, done) {
  if (units.length !== done.length) return false;
  units.forEach((unit, i) => { if (done[i]) DONE.forEach((key, k) => { unit[key] = done[i][k]; }); });
  return true;
}
export const forget = () => store.clear();
