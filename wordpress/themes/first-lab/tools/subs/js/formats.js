// 자막 파일 읽고 쓰기. 어떤 형식이든 [{ from, to, text }] (초, <i>·<b>·<u>·<font color> 만 남긴 글) 로 다룸
const LAST = 3; // 끝나는 때가 안 적힌 마지막 자막을 보여 줄 시간 (초)
const FILM = 24000 / 1001; // 장면 번호로 적힌 자막에 빠르기가 안 적혔을 때

const ENTITY = { nbsp: ' ', lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", lrm: '', rlm: '' };
const plainText = (text) => text.replace(/&(?:#x([\da-f]+)|#(\d+)|([a-z]+));?/gi, (all, hex, ten, name) => (name ? ENTITY[name.toLowerCase()] ?? all : String.fromCodePoint(Math.min(0x10ffff, parseInt(hex ?? ten, hex ? 16 : 10)))));
/** 기울임·굵게·밑줄·글자색만 남기고 나머지 꾸밈은 지움 */
const keepLook = (text) => text
  .replace(/<(rt|rp)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
  .replace(/<(\/?)([a-z]+)([^>]*)>/gi, (all, close, name, rest) => {
    const tag = { em: 'i', strong: 'b' }[name.toLowerCase()] ?? name.toLowerCase();
    if (/^[ibu]$/.test(tag)) return `<${close}${tag}>`;
    const color = rest.match(/color\s*=\s*["']?\s*(#?\w+)/i)?.[1];
    return tag === 'font' && (close || color) ? (close ? '</font>' : `<font color="${/^[\da-f]{6}$/i.test(color) ? `#${color}` : color}">`) : '';
  });
/** 여는 표시 없이 닫기만 한 것과, 안 닫힌 것을 고침 */
function balance(text) {
  const open = [];
  const out = text.replace(/<(\/?)([ibu]|font)([^>]*)>/g, (all, close, tag) => {
    if (!close) { open.push(tag); return all; }
    const at = open.lastIndexOf(tag);
    if (at < 0) return '';
    return open.splice(at).reverse().map((one) => `</${one}>`).join('');
  });
  return (out + open.reverse().map((one) => `</${one}>`).join('')).replace(/<([ibu]|font)[^>]*>\s*<\/\1>/g, '').trim();
}
export const tidy = (text) => balance(text.split('\n').map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim()).filter((line) => bare(line)).join('\n'));
/** 꾸밈을 뺀 글 */
export const bare = (text) => text.replace(/<\/?(?:[ibu]|font)\b[^>]*>|\{\\[^}]*\}/g, '').trim();

/* ---------- 읽기 ---------- */
const secondsOf = (text) => text.trim().replace(',', '.').split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
const TIMES = /^\s*((?:\d+:)?\d{1,2}:\d{1,2}(?:[.,]\d{1,3})?)\s*-{1,2}>\s*((?:\d+:)?\d{1,2}:\d{1,2}(?:[.,]\d{1,3})?)/;

/** SRT·VTT */
function readBlocks(text) {
  const lines = text.split('\n');
  const starts = lines.flatMap((line, i) => (TIMES.test(line) ? [i] : []));
  return starts.map((at, n) => {
    const [, from, to] = lines[at].match(TIMES);
    const body = lines.slice(at + 1, starts[n + 1] ?? lines.length);
    if (n + 1 < starts.length) { while (body.length && !body.at(-1).trim()) body.pop(); if (/^\s*\d+\s*$/.test(body.at(-1) ?? '') && (body.length === 1 || !body.at(-2).trim())) body.pop(); } // 다음 자막의 번호
    const note = body.findIndex((line, i) => /^(?:NOTE|STYLE|REGION)\b/.test(line) && (!i || !body[i - 1].trim()));
    return { from: secondsOf(from), to: secondsOf(to), text: plainText(keepLook((note < 0 ? body : body.slice(0, note)).join('\n').replace(/<\d[\d:.]*>/g, ''))) };
  });
}

/** SMI: 말이 여럿이면 말마다 따로 */
function readSmi(text) {
  const names = new Map([...text.matchAll(/\.(\w+)\s*\{[^}]*?name\s*:\s*([^;}"]+)/gi)].map(([, id, name]) => [id.toUpperCase(), name.trim()]));
  const spots = [...text.matchAll(/<sync\b[^>]*?start\s*=\s*["']?\s*(-?\d+)[^>]*>/gi)];
  const tracks = new Map();
  spots.forEach((spot, n) => {
    const body = text.slice(spot.index + spot[0].length, spots[n + 1]?.index ?? text.length).replace(/<\/(?:body|sami)>[\s\S]*/i, '').replace(/<!--[\s\S]*?-->/g, '');
    const parts = body.split(/(?=<p\b)/i).filter((part, i, all) => /^<p\b/i.test(part) || all.length === 1 || part.trim());
    for (const part of parts) {
      const id = (part.match(/^<p\b[^>]*?class\s*=\s*["']?\s*(\w+)/i)?.[1] ?? '').toUpperCase();
      const said = plainText(keepLook(part.replace(/\s*\n\s*/g, ' ').replace(/<br\s*\/?>/gi, '\n')));
      if (!tracks.has(id)) tracks.set(id, []);
      tracks.get(id).push({ from: Number(spot[1]) / 1000, text: said });
    }
  });
  return [...tracks].map(([id, marks]) => {
    marks.sort((a, b) => a.from - b.from);
    return { name: names.get(id) ?? id, cues: marks.flatMap((mark, i) => (bare(mark.text) ? [{ ...mark, to: marks[i + 1]?.from ?? mark.from + LAST }] : [])) };
  });
}

/** ASS 한 마디의 꾸밈 → 기울임 따위만. 글이 아니라 그림이면 빈 글 */
export function fromAss(raw) {
  if (/\{[^}]*\\p[1-9]/.test(raw)) return '';
  return raw.replace(/\{([^}]*)\}/g, (all, codes) => [...codes.matchAll(/\\([ibu])([01])(?!\d)/g)].map(([, tag, on]) => `<${on === '1' ? '' : '/'}${tag}>`).join('')).replace(/\\n/gi, '\n').replace(/\\h/g, ' ');
}
/** ASS·SSA */
function readAss(text) {
  const events = text.slice(Math.max(0, text.search(/^\s*\[events\]/im)));
  const order = (events.match(/^\s*format\s*:(.*)$/im)?.[1] ?? 'Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text').split(',').map((one) => one.trim().toLowerCase());
  return [...events.matchAll(/^\s*dialogue\s*:(.*)$/gim)].flatMap(([, line]) => {
    const parts = line.split(',');
    const get = (name) => (name === 'text' ? parts.slice(order.indexOf('text')).join(',') : parts[order.indexOf(name)] ?? '');
    return [{ from: secondsOf(get('start')), to: secondsOf(get('end')), text: fromAss(get('text')) }];
  });
}

/** 장면 번호로 적힌 자막: {120}{180}글|둘째 줄 */
function readFrames(text) {
  const rows = [...text.matchAll(/^\{(\d+)\}\{(\d*)\}(.*)$/gm)].map(([, from, to, said]) => ({ from: Number(from), to: Number(to), said }));
  const told = rows[0]?.from <= 1 && /^[\d.]+$/.test(rows[0].said.trim()) ? Number(rows.shift().said) : 0;
  const fps = told > 5 ? told : FILM;
  return rows.map(({ from, to, said }, i) => ({ from: from / fps, to: to ? to / fps : Math.min(from / fps + LAST, (rows[i + 1]?.from ?? Infinity) / fps), text: said.replace(/\{([yY]):i\}/g, '<i>').replace(/\{[^}]*\}/g, '').replace(/\|/g, '\n') }));
}

const clean = (cues) => cues.map((cue) => ({ ...cue, text: tidy(cue.text) })).filter(({ from, to, text }) => bare(text) && Number.isFinite(from) && Number.isFinite(to)).map((cue) => ({ ...cue, to: Math.max(cue.to, cue.from + 0.1) })).sort((a, b) => a.from - b.from || a.to - b.to);
const hangul = (cues) => cues.slice(0, 200).filter(({ text }) => /[가-힣]/.test(text)).length / Math.min(200, cues.length);

/** 자막 글 → { kind, tracks: [{ name, cues }] }. 한국어가 앞에 오게. easy 면 비어 있어도 넘어감 */
export function read(raw, easy = false) {
  const text = raw.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').replaceAll('\0', '');
  const [kind, tracks] = /<sync\b/i.test(text) ? ['smi', readSmi(text)]
    : /^\s*\[(?:script info|events|v4\+? styles)\]/im.test(text) ? ['ass', [{ name: '', cues: readAss(text) }]]
      : /^\{\d+\}\{\d*\}/m.test(text) ? ['sub', [{ name: '', cues: readFrames(text) }]]
        : [/^\s*WEBVTT/.test(text) ? 'vtt' : 'srt', [{ name: '', cues: readBlocks(text) }]];
  const good = tracks.map((track) => ({ ...track, cues: clean(track.cues) })).filter(({ cues }) => cues.length);
  if (!good.length && !easy) throw new Error('자막 시각을 찾지 못했어요. SMI, SRT, VTT, ASS 자막 파일인지 확인해 주세요');
  return { kind, tracks: good.sort((a, b) => hangul(b.cues) - hangul(a.cues) || b.cues.length - a.cues.length) };
}

/* ---------- 쓰기 ---------- */
const two = (n, size = 2) => String(n).padStart(size, '0');
export function stamp(seconds, dot = ',') {
  const ms = Math.max(0, Math.round(seconds * 1000));
  return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)}${dot}${two(ms % 1000, 3)}`;
}
/** 겹치는 자막을 한 때에 하나만 있게 나눔 (SMI 와 영상에 입힐 때). 같이 나올 말은 위아래로 */
export function flatten(cues) {
  if (cues.every((cue, i) => !i || cue.from >= cues[i - 1].to - 0.0005)) return cues;
  const times = [...new Set(cues.flatMap(({ from, to }) => [from, to]))].sort((a, b) => a - b);
  const out = [];
  let first = 0;
  for (let i = 0; i + 1 < times.length; i++) {
    const [from, to] = [times[i], times[i + 1]];
    while (first < cues.length && cues[first].to <= from) first += 1;
    const now = [];
    for (let k = first; k < cues.length && cues[k].from < to; k++) if (cues[k].to > from) now.push(cues[k].text);
    if (!now.length) continue;
    const text = now.join('\n');
    if (out.at(-1)?.to === from && out.at(-1).text === text) out.at(-1).to = to; else out.push({ from, to, text });
  }
  return out;
}

const escape = (text) => text.replace(/&/g, '&amp;').replace(/<(?!\/?(?:[ibu]|font)\b)/g, '&lt;');
const SMI_HEAD = `<SAMI>\n<HEAD>\n<TITLE></TITLE>\n<STYLE TYPE="text/css">\n<!--\nP { margin-left:8pt; margin-right:8pt; margin-bottom:2pt; margin-top:2pt; text-align:center; font-size:20pt; font-family:Arial, Sans-serif; font-weight:bold; color:white; }\n.KRCC { Name:Korean; lang:ko-KR; SAMIType:CC; }\n-->\n</STYLE>\n</HEAD>\n<BODY>`;
const WRITERS = {
  srt: (cues) => cues.map(({ from, to, text }, i) => `${i + 1}\n${stamp(from)} --> ${stamp(to)}\n${text}\n`).join('\n'),
  vtt: (cues) => `WEBVTT\n\n${cues.map(({ from, to, text }) => `${stamp(from, '.')} --> ${stamp(to, '.')}\n${escape(text.replace(/<\/?font[^>]*>/g, ''))}\n`).join('\n')}`,
  smi(cues) {
    const flat = flatten(cues);
    const mark = (at, said) => `<SYNC Start=${Math.max(0, Math.round(at * 1000))}><P Class=KRCC>\n${said}`;
    return [SMI_HEAD, ...flat.flatMap(({ from, to, text }, i) => [mark(from, escape(text).replace(/\n/g, '<br>\n')), ...((flat[i + 1]?.from ?? Infinity) - to > 0.0015 ? [mark(to, '&nbsp;')] : [])]), '</BODY>\n</SAMI>\n'].join('\n');
  },
  txt: (cues) => `${cues.map(({ text }) => bare(text)).join('\n')}\n`,
};
export const FORMATS = Object.keys(WRITERS);
/** → 줄 끝이 \r\n 인 글 */
export const write = (kind, cues) => WRITERS[kind](cues).replace(/\r?\n/g, '\r\n');

/* ---------- 글자 부호 ---------- */
let table = null;
/** 글 → EUC-KR(CP949) 바이트와, 그 부호에 없어 바꿔 적은 글자 수. 옛 TV·차량용 */
export function toEucKr(text) {
  if (!table) {
    table = new Map();
    const say = new TextDecoder('euc-kr');
    for (let a = 0x81; a <= 0xfe; a++) {
      const row = new Uint8Array(0xbe * 2);
      for (let b = 0x41; b <= 0xfe; b++) row.set([a, b], (b - 0x41) * 2);
      for (let b = 0x41; b <= 0xfe; b++) { const [c, more] = say.decode(row.subarray((b - 0x41) * 2, (b - 0x41) * 2 + 2)); if (!more && c !== '\ufffd' && !table.has(c)) table.set(c, (a << 8) | b); }
    }
  }
  const NEAR = { '–': '-', '—': '―', '•': '·', '\u00a0': ' ', '♫': '♪', '…': '…' };
  const out = [];
  let lost = 0;
  for (const c of text) {
    const code = c.charCodeAt(0);
    if (code < 128) { out.push(code); continue; }
    const pair = table.get(c) ?? table.get(NEAR[c]);
    if (pair) out.push(pair >> 8, pair & 255); else if (NEAR[c]?.charCodeAt(0) < 128) out.push(NEAR[c].charCodeAt(0)); else { out.push(63); lost += 1; }
  }
  return { bytes: new Uint8Array(out), lost };
}
