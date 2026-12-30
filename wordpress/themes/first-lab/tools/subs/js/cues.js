// 자막 고치기와 우리말 안내. 화면 없이 검사할 수 있는 것만
import { bare, tidy } from './formats.js';

/** '3.5', '1분 20초', '1:20', '0.5초' → 초. 못 읽으면 NaN */
export function parseSeconds(text) {
  const plain = String(text).trim().replace(/,/g, '.').replace(/^[-+−]/, '');
  const [, hours, minutes, seconds] = plain.match(/^(?:(\d+)\s*시간)?\s*(?:(\d+)\s*분)?\s*(?:(\d+(?:\.\d+)?)\s*초?)?$/) ?? [];
  if (hours ?? minutes ?? seconds) return Number(hours ?? 0) * 3600 + Number(minutes ?? 0) * 60 + Number(seconds ?? 0);
  return /^\d+(?::\d{1,2}){1,2}(?:\.\d+)?$/.test(plain) ? plain.split(':').reduce((sum, part) => sum * 60 + Number(part), 0) : NaN;
}
/** 초 → '1분 20초', '0.5초' */
export function spell(seconds) {
  const s = Math.round(Math.abs(seconds) * 10) / 10;
  return s < 60 ? `${s}초` : [`${Math.floor(s / 60)}분`, Math.round(s % 60) && `${Math.round(s % 60)}초`].filter(Boolean).join(' ');
}
export function clock(seconds) {
  const s = Math.floor(seconds + 0.001);
  const two = (n) => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}

/** 자막을 seconds 만큼 뒤로 (음수면 앞으로). from 번부터 */
export const slide = (cues, seconds, from = 0) => cues.map((cue, i) => (i < from ? cue : { ...cue, from: cue.from + seconds, to: cue.to + seconds }))
  .filter(({ to }) => to > 0.05).map((cue) => ({ ...cue, from: Math.max(0, cue.from) }));

/* ---------- 다듬기 ---------- */
const NOTE = /[[(（［【][^\])）］】\n]{1,40}[\])）］】]/g;
const SOUND = /^[\s♪♬♩♫#~*-]*$/;
const NAME = /^([-–]?\s*)(?:[가-힣A-Z][가-힣A-Za-z0-9 .]{0,11})\s?[:：]\s+(?=\S)/gm;
/** notes 효과음 표시, names 말하는 사람, looks 색·기울임, short 너무 짧게 뜨는 자막 → 다듬은 자막 */
export function polish(cues, { notes, names, looks, short }) {
  const out = cues.flatMap((cue) => {
    let { text } = cue;
    if (looks) text = text.replace(/<[^>]*>/g, '');
    if (notes) text = text.replace(NOTE, '').split('\n').filter((line) => !SOUND.test(bare(line)) && !/^[♪♬♩♫#].*[♪♬♩♫#]$/.test(bare(line))).join('\n');
    if (names) text = text.replace(NAME, '$1');
    text = tidy(text);
    return bare(text) ? [text === cue.text ? cue : { ...cue, text }] : [];
  });
  return short ? out.map((cue, i) => {
    const need = Math.min(7, Math.max(1, bare(cue.text).replace(/\s/g, '').length / 12)); // 한국 사람은 1초에 12자쯤 읽음
    const to = Math.min(cue.from + need, (out[i + 1]?.from ?? Infinity) - 0.05);
    return to > cue.to ? { ...cue, to } : cue;
  }) : out;
}

/* ---------- 안내 ---------- */
const way = (seconds) => (Math.abs(seconds) < 0.15 ? '' : `${spell(seconds)} ${seconds < 0 ? '당겼어요' : '늦췄어요'}`);
export const SURE = 1.6; // 이보다 덜 확실하면 확인해 달라고 함 (영화 두 편: 제 자막 1.9~2.7, 남의 자막 1.0~1.25)
export const NOT_MINE = 1.35; // 이보다 낮으면 다른 영상의 자막
/** 맞춘 결과를 한두 문장으로 */
export function explain({ rate, parts, sure }, cues) {
  const check = sure < SURE ? '말이 적거나 배경 소리가 커서 확실하지 않아요. 몇 군데 눌러서 확인해 주세요.' : '두세 군데 눌러서 확인해 보세요.';
  if (parts.length > 1) return `중간에 ${parts.length - 1}번 더 어긋나 있어서 ${parts.length}토막으로 나눠 맞췄어요. ${check}`;
  const first = cues[0].from * (rate - 1) + parts[0].shift;
  if (rate !== 1) return `뒤로 갈수록 어긋나는 자막이라 전체 빠르기를 맞췄어요. 첫 자막은 ${way(first) || '그대로 두었어요'}. ${check}`.replace('어요.. ', '어요. ');
  return way(first) ? `자막을 모두 ${way(first)}. ${check}` : '이미 잘 맞는 자막이에요.';
}
