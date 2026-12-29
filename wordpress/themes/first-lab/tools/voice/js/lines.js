// 글 ↔ 한 문장씩, 자막(SRT)
const LONGEST = 110; // 한 번에 읽히는 글자 수. 더 길면 모델이 말을 빠뜨림
const SHORTEST = 6; // 너무 짧은 말은 혼자 읽히면 뭉개져 앞이나 뒤에 붙임
const letters = (text) => (text.match(/[가-힣A-Za-z0-9]/g) ?? []).length;

/** 글 → [{ text, end }] end: 문단이 끝나는 문장 (뒤에서 더 오래 쉼) */
export function toLines(text) {
  const lines = [];
  for (const paragraph of text.normalize('NFC').split(/\n+/)) {
    const some = join(paragraph.replace(/([^\d\s][.!?…]+["'”’)\]]*|\d[!?]+)\s+/g, '$1\n').split('\n').flatMap(cut)).filter(letters);
    some.forEach((line, i) => lines.push({ text: line, end: i === some.length - 1 }));
  }
  return lines;
}

/** 긴 문장은 쉼표에서, 없으면 띄어 쓴 곳에서 */
function cut(sentence) {
  const text = sentence.trim();
  if (text.length <= LONGEST) return text ? [text] : [];
  const middle = text.length / 2;
  const near = (find) => [...text.matchAll(find)].map((m) => m.index + 1).filter((i) => i > 15 && i < text.length - 15).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0];
  const at = near(/, /g) ?? near(/ /g) ?? LONGEST;
  return [...cut(text.slice(0, at)), ...cut(text.slice(at))];
}

function join(sentences) {
  const out = [];
  for (const line of sentences) {
    const last = out.at(-1);
    if (last !== undefined && (letters(line) < SHORTEST || letters(last) < SHORTEST) && last.length + line.length < LONGEST) out[out.length - 1] = `${last} ${line}`;
    else out.push(line);
  }
  return out;
}

/* ---------- 자막 ---------- */
const CAPTION = 24; // 세로 영상에서 한 번에 보이는 글자 수
const stamp = (seconds) => {
  const ms = Math.round(seconds * 1000);
  const two = (n) => String(n).padStart(2, '0');
  return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)},${String(ms % 1000).padStart(3, '0')}`;
};

/** 한 문장 → 자막 한 줄씩 (띄어 쓴 곳에서만 나눔) */
export function captions(text) {
  const out = [''];
  const rows = Math.ceil(text.length / CAPTION);
  const goal = text.length / rows; // 마지막 줄에 한 낱말만 남지 않게 고르게
  for (const word of text.split(/\s+/)) {
    const last = out.at(-1);
    if (last && out.length < rows && last.length + word.length / 2 > goal) out.push(word);
    else out[out.length - 1] = last ? `${last} ${word}` : word;
  }
  return out;
}

/** [{ text, from, to }] (초) → SRT. 문장 안에서는 글자 수대로 시간을 나눔 */
export function toSrt(spoken) {
  const rows = spoken.flatMap(({ text, from, to }) => {
    let at = from;
    const parts = captions(text);
    const all = parts.reduce((n, p) => n + p.length, 0);
    return parts.map((part) => { const start = at; at += ((to - from) * part.length) / all; return [start, at, part]; });
  });
  return rows.map(([from, to, text], i) => `${i + 1}\r\n${stamp(from)} --> ${stamp(to)}\r\n${text}\r\n`).join('\r\n');
}
