// 노래에서 가사 받아 적기. 받아쓰기 도구의 듣는 부품을 같이 씀
import { listeners } from '../../dictation/js/libs.js';
import { RATE } from '../../dictation/js/hear.js';
import { toTimes } from './words.js';

export { isReady } from '../../dictation/js/libs.js';
const [SHORT, LONG] = [14, 26]; // 한 번에 들려주는 길이 (초). 숨 쉬는 데서 자름

/** 음과 음 사이가 가장 많이 빈 곳마다 자름 → [자르는 때] (초) */
export function breaks(notes, end) {
  const cuts = [0];
  while (end - cuts.at(-1) > LONG) {
    const from = cuts.at(-1);
    const best = notes.slice(1).map((n, i) => ({ gap: n.start - notes[i].end, at: (n.start + notes[i].end) / 2 })).filter(({ at }) => at > from + SHORT && at < from + LONG).reduce((a, b) => (b.gap > a.gap ? b : a), { gap: -Infinity, at: from + LONG });
    cuts.push(best.at);
  }
  return [...cuts, end];
}

/** wave: 목소리(16kHz), notes: 찾은 음 → 글자마다의 때 [{ text, at }] */
export async function hearWords(wave, notes, { say, stopped }) {
  const team = await listeners((r) => say(r, `가사를 듣는 부품을 받는 중 ${Math.round(r * 100)}%`));
  const cuts = breaks(notes, wave.length / RATE);
  let done = 0;
  const parts = await Promise.all(cuts.slice(1).map(async (to, i) => {
    const words = await team.hear(wave.slice(Math.round(cuts[i] * RATE), Math.round(to * RATE)), 'ko', stopped);
    done += 1;
    say(done / (cuts.length - 1), `가사를 받아 적는 중 ${Math.round((done / (cuts.length - 1)) * 100)}%`);
    return (words ?? []).map((w) => ({ text: w.text, from: w.from + cuts[i], to: w.to + cuts[i] }));
  }));
  return stopped() ? null : toTimes(parts.flat());
}
