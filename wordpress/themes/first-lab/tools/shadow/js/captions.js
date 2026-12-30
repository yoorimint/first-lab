// 자막 파일 → 연습할 문장 (화면 없음). 영어 자막은 문장으로 잇고, 우리말 자막이 있으면 같은 때의 것을 짝지음
import { bare, read } from '../../subs/js/formats.js';

const LONGEST = 9; // 초. 자막을 이어 붙여도 이보다 길면 끊음
const REST = 0.8; // 이만큼 비면 다른 문장
const letters = (text) => text.match(/\p{L}/gu) ?? [];
const share = (text, find) => { const all = letters(text); return all.length ? all.filter((c) => find.test(c)).length / all.length : 0; };
export const looksEnglish = (text) => share(text, /[a-z]/i) > 0.8;
const looksKorean = (text) => share(text, /[가-힣]/) > 0.5;

/** 말이 아닌 것을 뺌: [문 닫는 소리], (웃음), ♪ 노래 ♪, 'JOHN:', 앞줄표 */
const said = (text) => text.replace(/\[[^\]]*\]|\([^)]*\)|（[^）]*）/g, ' ').replace(/[♪♬#*]+/g, ' ').replace(/(^|\n)\s*[-–—]\s*/g, '$1').replace(/(^|\n)[A-Z][A-Z .'\d]{1,24}:\s*/g, '$1').replace(/\s+/g, ' ').trim();

/** 한 자막 안에 두 말이 같이 있으면 줄마다 나눔 */
function byTongue(cues) {
  const pick = (find) => cues.map((cue) => ({ ...cue, text: said(bare(cue.text).split('\n').filter((line) => find(line)).join('\n')) })).filter(({ text }) => letters(text).length);
  return { en: pick(looksEnglish), ko: pick(looksKorean) };
}
const isDone = (text) => /[.?!…]["'”’)]*$/.test(text) && !/(\b(Mr|Mrs|Ms|Dr|St)\.|\.{3}|…)$/.test(text);

/** 자막 여러 개에 나뉜 한 문장을 이음 */
export function sentences(cues) {
  return cues.reduce((out, cue) => {
    const last = out.at(-1);
    if (last && !isDone(last.text) && cue.from - last.to < REST && cue.to - last.from <= LONGEST) out[out.length - 1] = { from: last.from, to: Math.max(last.to, cue.to), text: `${last.text.replace(/(\.{3}|…)$/, '')} ${cue.text.replace(/^(\.{3}|…)\s*/, '')}` };
    else out.push({ ...cue });
    return out;
  }, []);
}

/** 파일마다의 글 → [{ from, to, en, ko }]. 영어 자막이 없으면 까닭을 알림 */
export function linesFrom(texts) {
  const all = texts.flatMap((text) => read(text).tracks.map(({ cues }) => byTongue(cues)));
  const most = (name) => all.map((one) => one[name]).sort((a, b) => b.length - a.length)[0] ?? [];
  const [en, ko] = [most('en'), most('ko')];
  if (!en.length) throw new Error('영어 자막이 아니에요. 영어 자막을 고르거나, 자막 없이 영상만 넣어 주세요');
  return sentences(en).map(({ from, to, text }) => ({
    from, to, en: text,
    ko: ko.filter((cue) => Math.min(cue.to, to) - Math.max(cue.from, from) > (cue.to - cue.from) * 0.5).map((cue) => cue.text).join(' '),
  }));
}
