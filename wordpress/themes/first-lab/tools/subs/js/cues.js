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
export const SURE = 1.8; // 이보다 덜 확실하면 확인해 달라고 함 (영화 두 편을 섞어 180번: 제 자막 1.93부터, 남의 자막 1.59까지)
export const NOT_MINE = 1.5; // 이보다 낮으면 다른 영상의 자막
const FEW = 8; // 자막이 이보다 적으면 0.5초쯤 틀릴 수 있음
/** 맞춘 결과를 한두 문장으로 */
export function explain({ rate, parts, sure, weak }, cues) {
  const doubt = weak && sure >= SURE ? '확실하지 않은 곳이 있어요. 그 앞뒤를 눌러서 확인해 주세요.' : sure < SURE ? '확실하지는 않아요. 다른 영상의 자막일 수도 있으니 몇 군데 눌러서 확인해 주세요.' : cues.length < FEW ? '자막이 적어서 조금 틀릴 수 있어요. 눌러서 확인해 주세요.' : '';
  const check = doubt || '두세 군데 눌러서 확인해 보세요.';
  if (parts.length > 1) {
    const each = parts.map(({ since, shift }, i) => `${i ? `${clock(cues.find(({ from }) => from >= since).from * rate + shift)}부터` : '처음은'} ${way(shift) || '그대로'}`);
    return `중간부터 다르게 어긋난 자막이라 나눠서 맞췄어요. ${each.slice(0, 4).join(', ')}${each.length > 4 ? ` 등 ${each.length}군데` : ''}. ${doubt || '그 앞뒤를 눌러서 확인해 보세요.'}`;
  }
  const first = cues[0].from * (rate - 1) + parts[0].shift;
  if (rate !== 1) return `뒤로 갈수록 어긋나는 자막이라 전체 빠르기를 맞췄어요. 첫 자막은 ${way(first) || '그대로 두었어요'}. ${check}`.replace('어요.. ', '어요. ');
  return way(first) ? `자막을 모두 ${way(first)}. ${check}` : '이미 잘 맞는 자막이라 그대로 두었어요. 조금 어긋나 보이면 0.1초씩 옮겨 보세요.';
}

/** 다듬은 결과 */
export function polished({ fixed, gone, left }) {
  const lines = (n) => `${n.toLocaleString('ko-KR')}줄`;
  const did = fixed && gone ? `${lines(fixed)}을 고치고 ${lines(gone)}을 뺐어요` : fixed ? `${lines(fixed)}을 고쳤어요` : `${lines(gone)}을 뺐어요`;
  return `${did}. 이제 ${lines(left)}이에요.`;
}

/** 앞으로 당기다가 0초보다 앞이 되어 빠진 자막 */
export const dropped = (was, left) => (was > left ? ` 영상이 시작하기 전이 된 자막 ${(was - left).toLocaleString('ko-KR')}개는 뺐어요.` : '');
