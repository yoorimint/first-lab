// 토막들을 모아 일꾼에게 나눠 맡기고, 돌아온 글을 다듬어 담음
import { plainOf } from './runs.js';
import { calm, easy, formally, halves, isStray, polish, polishTagged, shortWord, unecho, worthSaying } from './words.js';

const BATCH = 1400; // 한 번에 맡길 글자 수: 크면 빠르고, 작으면 화면에 빨리 나옴
const LONGEST = 1800; // 문장부호 없이 이보다 길면 나눠 맡김

/** units 에 ko(보일 글)와 said(되돌려 넣을 글)를 채움. 같은 글은 한 번만 옮김. ready: 보내기 전에 글을 손볼 일 (번체 → 간체), talky: 자막처럼 주고받는 말이라 말투를 그대로 둠 */
export async function translate(units, lang, team, { onPart = () => {}, dropped = () => false, ready = lang === 'en' ? easy : (text) => text, talky = false } = {}) {
  const tone = talky ? (ko) => ko : formally;
  const jobs = new Map(); // 보낼 글 → { send, html, units }
  for (const unit of units) {
    if (unit.ko !== undefined) continue;
    if (!worthSaying(unit.text, lang)) { unit.ko = null; continue; }
    const short = shortWord(unit.text, lang);
    if (short) { finish(unit, short, unit.text); continue; }
    const send = ready(unit.html ? unit.send : calm(unit.text).trim());
    if (!jobs.has(send)) jobs.set(send, { send, html: unit.html, units: [] });
    jobs.get(send).units.push(unit);
  }
  const all = [...jobs.values()];
  const total = all.reduce((n, j) => n + j.send.length, 0);
  let done = 0;
  onPart(total ? 0 : 1);
  const batches = [];
  let batch = [];
  let size = 0;
  for (const job of all) {
    batch.push(job);
    size += job.send.length;
    if (size >= BATCH) { batches.push(batch); batch = []; size = 0; }
  }
  if (batch.length) batches.push(batch);
  const say = (list) => team.say(list, dropped);
  await Promise.all(batches.map(async (list) => {
    const pieces = list.map((job) => (job.html ? [job.send] : cut(job.send)));
    const said = await say(pieces.flatMap((texts, i) => texts.map((text) => ({ text, html: list[i].html }))));
    if (!said || dropped()) return;
    let at = 0;
    for (const [i, job] of list.entries()) {
      let ko = unecho(said.slice(at, at += pieces[i].length).join(' '), job.send);
      if (isStray(ko, job.send, lang)) ko = await again(job, say) ?? ko;
      if (dropped()) return;
      for (const unit of job.units) finish(unit, tone(ko), unit.text);
    }
    done += list.reduce((n, j) => n + j.send.length, 0);
    onPart(done / total);
  }));

  /** 영어 문장이 그대로 남은 곳은 반으로 나눠 다시 (세 번까지) */
  async function again({ send, html }, ask) {
    let parts = [{ text: send, stray: true }];
    for (let turn = 0; turn < 3 && parts.some((p) => p.stray); turn++) {
      parts = parts.flatMap((p) => (p.stray ? halves(p.text).map((text) => ({ text })) : [p]));
      const fresh = parts.filter((p) => p.ko === undefined);
      const said = await ask(fresh.map(({ text }) => ({ text, html })));
      if (!said) return null;
      fresh.forEach((p, i) => { p.ko = unecho(said[i], p.text); p.stray = isStray(p.ko, p.text, lang); });
    }
    return parts.map((p) => p.ko).join(' ');
  }
}
function finish(unit, ko, source) {
  unit.said = unit.html ? polishTagged(ko, source) : polish(ko, source);
  unit.ko = unit.first = unit.html ? polish(unit.plain?.(unit.said) ?? plainOf(unit.said), source).trim() : unit.said.trim();
  unit.whole = unit.html && !/<b /.test(ko); // 꼬리표 없이 돌아온 글은 한 모양으로
}

/** 마침표 없이 길게 이어진 글은 쉼표나 빈칸에서 나눔 */
export function cut(text) {
  if (text.length <= LONGEST) return [text];
  const out = [];
  let rest = text;
  while (rest.length > LONGEST) {
    const head = rest.slice(0, LONGEST);
    const ends = [/.*[.!?。！？]\s*/s, /.*[,;、，]\s*/s, /.*\s/s].map((mark) => head.match(mark)?.[0].length ?? 0);
    const spot = ends.find((n) => n > LONGEST * 0.4) ?? LONGEST; // 문장 끝이 먼저, 없으면 쉼표, 그다음 빈칸
    out.push(rest.slice(0, spot).trim());
    rest = rest.slice(spot);
  }
  return [...out, rest.trim()].filter(Boolean);
}

/** 옮긴 것을 문서에 되돌려 넣기. 손으로 고친 것은 고친 대로, 지운 것은 원문대로 */
export function putAll(units) {
  for (const unit of units) {
    if (unit.ko === null || unit.ko === undefined) continue;
    const edited = unit.ko !== unit.first;
    if (!edited) unit.put(unit.said, unit.whole || undefined);
    else if (unit.ko.trim()) unit.put(unit.text.match(/^\s*/)[0] + unit.ko.trim() + unit.text.match(/\s*$/)[0], true);
  }
}
