// 글 파일(TXT·MD)과 자막(SRT·VTT·SMI) → 옮길 토막, 그리고 도로 파일로
import { rejoin } from './words.js';

const unit = (text, more = {}) => ({ text, send: text, html: false, placed: null, put(ko) { this.placed = ko; }, ...more });

/** 붙여 넣은 글이나 글 파일. 줄마다 한 토막, 문장 가운데서 바뀐 줄은 이음 */
export function openText(raw) {
  const rows = rejoin(raw.replace(/^\ufeff/, '')).split('\n').map((line) => {
    const [, lead, body] = line.match(/^(\s*(?:#{1,6}\s+|[-*+•·]\s+|>\s+|\d+[.)]\s+)?)(.*)$/s); // 목록·제목 표시는 옮기지 않고 그대로
    return body.trim() ? { lead, one: unit(body) } : { lead: line, one: null };
  });
  return {
    units: rows.flatMap(({ one }) => (one ? [one] : [])),
    /** both: 원문 줄 아래에 옮긴 줄 */
    save(put, { both = false } = {}) {
      rows.forEach(({ one }) => { if (one) one.placed = null; });
      put();
      return rows.map(({ lead, one }) => (!one ? lead : one.placed === null ? lead + one.text : (both ? `${lead}${one.text}\n` : '') + lead + one.placed)).join('\n');
    },
  };
}

const TIME = /^\s*(?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3}\s*-->/;
const strip = (text) => text.replace(/<\/?(?:i|b|u|font|c|v|ruby|rt)[^>]*>|\{\\[^}]*\}/gi, '');
/** 자막 하나를 통째로 감싼 표시(기울임·색·말하는 사람) → [앞, 뒤] */
function lookOf(raw) {
  const [, open, body, end] = raw.match(/^((?:<[^/>][^>]*>)+)([\s\S]*?)((?:<\/[^>]+>)*)$/) ?? [];
  return open && !/<|^\s*[-–]/.test(body) ? [open, end] : ['', ''];
}
/** 자막: 시간 줄은 두고 말만. 한 문장이 여러 자막에 나뉘어 있으면 이어서 옮긴 뒤 길이대로 다시 나눔 */
export function openSubtitles(raw) {
  const text = raw.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  const lines = text.split('\n');
  const cues = [];
  for (let i = 0; i < lines.length; i++) {
    if (!TIME.test(lines[i])) continue;
    const from = i + 1;
    while (i + 1 < lines.length && lines[i + 1].trim()) i += 1;
    if (i >= from) cues.push({ from, to: i, look: lookOf(lines.slice(from, i + 1).join('\n').trim()), text: strip(lines.slice(from, i + 1).join('\n')).trim() });
  }
  if (!cues.length) throw new Error('자막 시간을 찾지 못했어요. SRT나 VTT 자막 파일인지 확인해 주세요');
  const units = [];
  const groups = [];
  for (const cue of cues) {
    const last = groups.at(-1);
    const before = last?.at(-1).text;
    const goesOn = before && /[a-z,'’-]$/.test(before) && /^[a-z'’]/.test(cue.text) && last.length < 3 && !/^[-–]/.test(before);
    if (goesOn) last.push(cue); else groups.push([cue]);
  }
  for (const group of groups) {
    const talk = group.length === 1 && /^[-–]\s*\S/m.test(group[0].text) && group[0].text.includes('\n'); // 두 사람이 주고받는 자막은 줄마다
    if (talk) {
      const rows = group[0].text.split('\n');
      const said = [];
      rows.forEach((row, i) => { const [, dash, body] = row.match(/^(\s*[-–]?\s*)(.*)$/); units.push(unit(body, { put(ko) { said[i] = `${dash.trim() ? '- ' : ''}${ko}`; group[0].said = rows.map((r, k) => said[k] ?? r).join('\n'); } })); });
    } else units.push(unit(group.map((c) => c.text.replace(/\n/g, ' ')).join(' '), { put(ko) { share(ko, group); } }));
  }
  return {
    units,
    save(put, { both = false } = {}) {
      cues.forEach((c) => { c.said = null; });
      put();
      const out = [];
      let at = 0;
      for (const cue of cues) {
        out.push(...lines.slice(at, cue.from), ...(cue.said === null ? lines.slice(cue.from, cue.to + 1) : [cue.look[0] + cue.said + cue.look[1], ...(both ? lines.slice(cue.from, cue.to + 1) : [])]));
        at = cue.to + 1;
      }
      return [...out, ...lines.slice(at)].join('\r\n');
    },
  };
}
/** 옮긴 한 문장을 자막 여럿에 원문 길이만큼 낱말 단위로 나눔. 긴 줄은 두 줄로 */
function share(ko, group) {
  const words = ko.split(/\s+/).filter(Boolean);
  const total = group.reduce((n, c) => n + c.text.length, 0);
  let seen = 0;
  let from = 0;
  group.forEach((cue, i) => {
    seen += cue.text.length;
    const about = Math.round((words.length * seen) / total);
    const rest = [0, 1, -1, 2, -2].map((d) => about + d).find((n) => n > from && n < words.length && /[,.!?]$/.test(words[n - 1])); // 가까이에 쉼표가 있으면 거기서
    const to = i === group.length - 1 ? words.length : rest ?? Math.max(from + (words.length - from > 0 ? 1 : 0), about);
    cue.said = fold(words.slice(from, to).join(' '));
    from = to;
  });
}
const LINE = 24; // 한 줄에 읽기 좋은 한글 수
function fold(text) {
  if (text.length <= LINE) return text;
  const spots = [...text.matchAll(/ /g)].map((m) => m.index);
  const cut = spots.sort((a, b) => Math.abs(a - text.length / 2) - Math.abs(b - text.length / 2))[0];
  return cut ? `${text.slice(0, cut)}\n${text.slice(cut + 1)}` : text;
}

/* ---------- 글자 부호 ---------- */
/** 부호마다 그 나라 글에 꼭 나오는 글자. 많이 나오는 쪽이 맞는 부호 */
const TELLS = { 'euc-kr': /[이다는은을를에의가고하지도한로서]/g, shift_jis: /[のにはをがでとてしたますいる]/g, gb18030: /[的是不了在有我他这中大来上国个到说们为子和你地出也时]/g, big5: /[的是不了在有我他這中大來上國個到說們為子和你地出也時]/g };
/** 옛 부호로 저장한 한국·일본·중국·서양 글도 읽음. 글이 아니면 null */
export function decode(bytes) {
  const say = (kind, options) => new TextDecoder(kind, options).decode(bytes);
  const text = (() => {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return say('utf-16le');
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return say('utf-16be');
    try { return say('utf-8', { fatal: true }); } catch { /* 옛 부호 */ }
    const high = bytes.reduce((n, b) => n + (b > 127), 0);
    if (high < bytes.length * 0.1) return say('windows-1252');
    const score = (one) => (one.match(/\ufffd/g)?.length ?? 0) * -5;
    return Object.entries(TELLS).map(([kind, tell]) => { const one = say(kind); return { one, points: score(one) + (one.match(tell)?.length ?? 0) }; }).reduce((a, b) => (b.points > a.points ? b : a)).one;
  })();
  return /[\0-\x08\x0e-\x1f]/.test(text) ? null : text;
}
