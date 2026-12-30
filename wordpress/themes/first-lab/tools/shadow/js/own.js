// 내 영상·음성 → 문장과 문장마다의 소리. 받아쓰기·번역 도구의 부품을 같이 씀
import { listeners } from '../../dictation/js/libs.js';
import { toLines } from '../../dictation/js/lines.js';
import { toPieces } from '../../dictation/js/pieces.js';
import { openSource } from '../../dictation/js/source.js';
import { hearWell } from '../../dictation/js/well.js';
import { shelf } from '../../pdf/js/shelf.js';
import { translate } from '../../translate/js/talk.js';
import { translators } from '../../translate/js/libs.js';
import { looksEnglish } from './captions.js';
import { speakers, WEIGHT } from '../../voice/js/libs.js';
import { RATE as VOICE_RATE } from '../../voice/js/speak.js';
import { tidy } from '../../voice/js/sound.js';
import { EAR, resample } from './sound.js';

export const MOST = 20 * 60; // 초. 한 번에 나누는 길이
const [BEFORE, AFTER] = [0.15, 0.3]; // 모델이 적은 시각보다 넉넉히 (초)
const SHORT = 2; // 낱말이 이보다 적은 줄은 옆 줄에 붙임
const box = shelf('fl-shadow-own', 'sounds');

const countOf = (text) => text.split(/\s+/).filter(Boolean).length;
/** 'Yes.' 처럼 짧은 줄은 다음 줄과 한 문장으로 (사이가 멀면 그대로) */
export function joinShort(lines) {
  return lines.reduce((out, line) => {
    const last = out.at(-1);
    if (last && Math.min(countOf(last.text), countOf(line.text)) < SHORT && line.from - last.to < 1.2 && countOf(last.text) + countOf(line.text) < 14) out[out.length - 1] = { from: last.from, to: line.to, text: `${last.text} ${line.text}` };
    else out.push({ from: line.from, to: line.to, text: line.text });
    return out;
  }, []);
}
/** 줄 → 들려줄 자리 [처음, 끝] (초). 앞뒤 문장의 소리가 섞이지 않게 사이의 가운데까지만 */
export function spans(lines, seconds) {
  return lines.map(({ from, to }, i) => [
    Math.max(from - BEFORE, i ? (lines[i - 1].to + from) / 2 : 0),
    Math.min(to + AFTER, i < lines.length - 1 ? (to + lines[i + 1].from) / 2 : seconds),
  ]);
}
/** 모델이 낱말 하나를 띄엄띄엄 들어 몇 초씩 늘어난 것: 뒤쪽만 남김 */
const HOLE = 0.8;
const tighten = (word) => (word.gap > HOLE ? { ...word, from: Math.max(word.from, word.to - 0.5) } : word);

export const openOwn = (file) => openSource(file);

/** from 초부터 받아써서 문장으로 */
async function hearLines(chunks, seconds, watch, signal) {
  const team = await listeners((ratio) => watch.onProgress(ratio * 0.5, '받아쓰기 준비 중'), signal);
  const heard = [];
  const jobs = new Set();
  let done = 0;
  for await (const piece of toPieces(chunks)) {
    if (watch.stopped()) return null;
    if (piece.quiet) continue;
    const listen = async () => {
      const words = await hearWell((wave) => team.hear(wave, 'en', watch.stopped), piece.wave);
      if (words) heard.push(...toLines(words.map((w) => tighten({ ...w, from: w.from + piece.from, to: w.to + piece.from }))));
      done += piece.wave.length / EAR;
      watch.onProgress(0.5 + (0.5 * done) / seconds, '영어를 받아쓰는 중');
    };
    const job = listen().finally(() => jobs.delete(job));
    jobs.add(job);
    if (jobs.size > team.size) await Promise.race(jobs);
  }
  await Promise.all(jobs);
  const lines = joinShort(heard.sort((a, b) => a.from - b.from));
  if (!lines.length) throw new Error('말소리를 찾지 못했어요. 노래나 잡음만 있거나 소리가 너무 작으면 받아쓰지 못해요');
  if (!looksEnglish(lines.map((l) => l.text).join(' '))) throw new Error('영어가 잘 들리지 않아요. 영어로 말하는 영상이나 음성을 넣어 주세요');
  return lines.map(({ from, to, text }) => ({ from, to, en: text, ko: '' }));
}

/** source: openOwn 한 것, from: 몇 초부터, captions: 자막에서 읽은 문장들(없으면 받아씀), watch: { onProgress, stopped, onCancel } → { lines: [{ en, ko }], sounds: Int16Array 들 } */
export async function readOwn(source, { from = 0, captions = null }, watch) {
  const quit = new AbortController();
  watch.onCancel(() => quit.abort());
  const seconds = Math.min(source.seconds - from, MOST);
  const waves = [];
  let length = 0;
  async function* chunks() { // 받아쓰면서 문장마다 자를 소리도 모아 둠
    for await (const chunk of source.chunks(from)) {
      if (watch.stopped()) return;
      const part = chunk.subarray(0, Math.round(seconds * EAR) - length);
      waves.push(part);
      length += part.length;
      if (captions) watch.onProgress(length / EAR / seconds, '소리를 나누는 중');
      yield part;
      if (length >= seconds * EAR) return;
    }
  }
  let lines;
  if (captions) {
    lines = captions.filter((line) => line.to > from && line.from < from + seconds).map((line) => ({ ...line, from: Math.max(0, line.from - from), to: line.to - from }));
    if (!lines.length) throw new Error('이 자리에는 자막이 없어요. 자막이 이 영상의 것인지 확인해 주세요');
    for await (const part of chunks()) if (!part.length) break;
  } else lines = await hearLines(chunks(), seconds, watch, quit.signal);
  if (watch.stopped() || !lines) return null;
  const whole = new Float32Array(length);
  waves.reduce((at, wave) => { whole.set(wave, at); return at + wave.length; }, 0);
  const cut = spans(lines, length / EAR).map(([start, end], i) => ({ line: lines[i], sound: Int16Array.from(whole.subarray(Math.round(start * EAR), Math.round(end * EAR)), (v) => Math.max(-1, Math.min(1, v)) * 32767) })).filter(({ sound }) => sound.length > EAR * 0.2);
  if (!cut.length) throw new Error('자막의 시각이 이 영상과 맞지 않아요. 자막 싱크를 먼저 맞춰 주세요');
  return { lines: cut.map(({ line: { en, ko } }) => ({ en, ko })), sounds: cut.map(({ sound }) => sound) };
}

export const VOICE_MB = Math.round(WEIGHT / 1e6);
/** 적은 글을 문장마다 읽어 줄 소리로. voice: 'F1'…, speed: 1 이 보통 사람 말보다 조금 빠름 */
export async function speakLines(lines, { voice, speed }, watch) {
  const quit = new AbortController();
  watch.onCancel(() => quit.abort());
  const mouth = await speakers((ratio) => watch.onProgress(ratio * 0.5, '목소리 준비 중'), quit.signal);
  let made = 0;
  const sounds = await Promise.all(lines.map(async ({ en }) => {
    const wave = await mouth.say(en, voice, { speed, seed: 1, lang: 'en', steps: 8, dropped: watch.stopped });
    if (!wave || watch.stopped()) return null;
    const heard = await resample({ wave: tidy(wave), rate: VOICE_RATE }, EAR);
    watch.onProgress(0.5 + (0.5 * (made += 1)) / lines.length, `문장을 읽는 중 (${made}/${lines.length})`);
    return Int16Array.from(heard, (v) => Math.max(-1, Math.min(1, v)) * 32767);
  }));
  return watch.stopped() ? null : { lines, sounds };
}
/** 영어 줄들에 우리말을 붙임 */
export async function addKorean(lines, watch) {
  const quit = new AbortController();
  watch.onCancel(() => quit.abort());
  const team = await translators('en', (ratio) => watch.onProgress(ratio * 0.7, '번역 준비 중'), quit.signal);
  const units = lines.map(({ en }) => ({ text: en }));
  await translate(units, 'en', team, { talky: true, dropped: watch.stopped, onPart: (ratio) => watch.onProgress(0.7 + ratio * 0.3, '우리말로 옮기는 중') });
  return watch.stopped() ? null : units.map(({ ko }) => ko ?? '');
}

/* ---------- 넣어 두기 (이 브라우저) ---------- */
export const keepOwn = (id, { lines, sounds }) => box.put({ [id]: { lines, sounds } });
export const forgetOwn = (id) => box.put({ [id]: null });
export async function loadOwn(id) {
  const one = await box.get(id);
  return one && { lines: one.lines, sounds: one.sounds.map((wave) => ({ wave: Float32Array.from(wave, (v) => v / 32767), rate: EAR })) };
}
