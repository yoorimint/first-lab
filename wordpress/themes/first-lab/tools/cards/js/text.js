// 붙여 넣은 글을 장으로 나누고, 상자에 꼭 맞는 크기로 줄을 나눔

/** '큰 글 [강조]' → [{ text, strong }]. 대괄호 안이 강조 */
export function runs(line) {
  return line.split(/(\[[^[\]]+\])/).filter(Boolean).map((bit) => (/^\[.+\]$/.test(bit) ? { text: bit.slice(1, -1), strong: true } : { text: bit, strong: false }));
}
export const plain = (text) => runs(text).map((r) => r.text).join('');

// 인공지능이 써 준 글에 붙어 오는 '슬라이드 1: 제목', '[카드 2]', '3장', '1/5', '---'
const HEADING = /^[[(【]?\s*(?:(?:슬라이드|카드|페이지|컷|slide|card|page)\s*\d+|\d+\s*(?:장|번째 ?장|페이지|컷)|\d+\s*\/\s*\d+)\s*[\])】]?\s*(?:[:：.\-–|]\s*|$)/i;
const RULE = /^([-*_=])\1{2,}$/;
const BREAK = '\u0000';

/** 한 줄에서 꾸밈 글자를 걷어 냄: '## **제목**' → '[제목]' */
const tidy = (line) => line.trim().replace(/^#{1,6}\s+/, '').replace(/^[-*•]\s+/, '· ').replace(/\*\*([^*]+)\*\*/g, '[$1]').replace(/^(?:큰 ?제목|부제목|소제목|제목|부제|본문|내용|문구|텍스트|title|subtitle|body)\s*[:：]\s*/i, '');

/** 글 → 장 [{ title, body }]. 빈 줄마다 새 장, 장의 첫 줄이 큰 글. '슬라이드 1' 같은 표시가 있으면 그것으로 나눔 */
export function toPages(text) {
  const lines = text.replace(/\r/g, '').split('\n').map((line) => line.trim());
  const marked = lines.filter((line) => HEADING.test(tidy(line).replace(/^\[|\]$/g, '')) || RULE.test(line)).length > 1;
  const flat = lines.flatMap((line) => {
    if (!marked) return [line ? tidy(line) : BREAK];
    if (RULE.test(line)) return [BREAK];
    const plainLine = tidy(line).replace(/^\[(.*)\]$/, '$1');
    return HEADING.test(plainLine) ? [BREAK, plainLine.replace(HEADING, '')] : [tidy(line)];
  });
  return flat.join('\n').split(BREAK).map((part) => part.split('\n').filter(Boolean)).filter((page) => page.length)
    .map(([title, ...rest]) => ({ title, body: rest.join('\n') }));
}

const CROWDED = 170; // 작은 글이 이보다 길면 한 장에 많음 (글자)
const LONG_TITLE = 60;
const sentencesOf = (text) => text.replace(/([.?!])\s+/g, '$1\n').split('\n').map((one) => one.trim()).filter(Boolean);
/** 줄을 안 나누고 이어 쓴 글: 첫 줄에 문장이 여럿 */
const isRunOn = ({ title }) => title.length > LONG_TITLE && sentencesOf(title).length > 2;
const isMuch = (page) => page.body.length > CROWDED || isRunOn(page);
export const isCrowded = (pages) => pages.some(isMuch);
/** 긴 글을 문장에서 끊어 여러 장으로. 짧은 문장이 앞에 오면 그것이 큰 글 */
export function spread(text, most = 90) {
  return toPages(text).flatMap((page) => {
    if (!isMuch(page)) return [page];
    const [first, ...more] = sentencesOf(page.title);
    const pages = [{ title: isRunOn(page) ? first.replace(/\.$/, '') : page.title, body: '' }];
    const sentences = [...(isRunOn(page) ? more : []), ...sentencesOf(page.body)];
    let now = null;
    for (const one of sentences) {
      if (!now || now.body.length + one.length > most) { now = { title: '', body: '' }; pages.push(now); }
      if (!now.title && one.length <= LONG_TITLE) now.title = one.replace(/\.$/, ''); else now.body += (now.body ? '\n' : '') + one;
    }
    return pages.map((one) => (one.title ? one : { title: one.body, body: '' }));
  }).map(({ title, body }) => (body ? `${title}\n${body}` : title)).join('\n\n');
}

/** 장이 늘거나 줄어도 사진이 제 글을 따라가게: 앞뒤로 같은 장은 그대로 두고 가운데만 밀거나 당김 */
export function carry(photos, before, after) {
  const same = (a, b) => a && b && a.title === b.title && a.body === b.body;
  if (before.length === after.length || !after.length || !before.length) return photos; // 글을 비웠다 다시 적는 동안에도 사진은 남김
  let head = 0;
  while (head < Math.min(before.length, after.length) && same(before[head], after[head])) head += 1;
  let tail = 0;
  while (tail < Math.min(before.length, after.length) - head && same(before.at(-1 - tail), after.at(-1 - tail))) tail += 1;
  return after.map((_, i) => (i >= after.length - tail ? photos[before.length - (after.length - i)] : i < before.length - tail ? photos[i] : undefined));
}

/** 고른 말을 [강조]로 감싸거나 풂 → { text, from, to } */
export function toggleStrong(text, from, to) {
  let [a, b] = [from, to];
  if (a === b) { while (a > 0 && !/[\s[\]]/.test(text[a - 1])) a -= 1; while (b < text.length && !/[\s[\]]/.test(text[b])) b += 1; } // 고르지 않았으면 놓인 낱말
  while (a < b && /\s/.test(text[a])) a += 1;
  while (b > a && /\s/.test(text[b - 1])) b -= 1;
  if (a === b) return null;
  if (text[a - 1] === '[' && text[b] === ']') return { text: text.slice(0, a - 1) + text.slice(a, b) + text.slice(b + 1), from: a - 1, to: b - 1 };
  const inner = text.slice(a, b);
  if (/[[\]]/.test(inner)) { const bare = inner.replace(/[[\]]/g, ''); return { text: text.slice(0, a) + bare + text.slice(b), from: a, to: a + bare.length }; }
  const wrapped = inner.split('\n').map((line) => (line.trim() ? `[${line}]` : line)).join('\n');
  return { text: text.slice(0, a) + wrapped + text.slice(b), from: a + 1, to: a + wrapped.length - 1 };
}

/** 한 문단 → 낱말 [{ bits: [{ text, strong }] }]. 낱말 가운데서 강조가 바뀌어도 한 낱말 */
function toWords(paragraph) {
  const words = [];
  let open = false; // 앞 조각이 빈칸 없이 끝났는지
  for (const { text, strong } of runs(paragraph)) {
    text.split(/(\s+)/).forEach((bit) => {
      if (!bit) return;
      if (/^\s+$/.test(bit)) { open = false; return; }
      if (open) words.at(-1).bits.push({ text: bit, strong }); else words.push({ bits: [{ text: bit, strong }] });
      open = true;
    });
  }
  return words;
}
const wordText = (word) => word.bits.map((b) => b.text).join('');

/* ---------- 갈라지면 어색한 말 ---------- */
const NEXT = /^(한|두|세|네|다섯|여섯|몇|첫|이|그|저|안|못|더|꼭|잘|약|총|단|매|새|또|각|오전|오후|\d+(년|월|박|시))$/; // 뒷말과 붙음: 한 끼, 1월 9일, 오전 10시
const TAIL = '(은|는|이|가|을|를|에|의|도|만|과|와|로|으로|부터|까지|에서|마다|입니다|이에요|예요)?[.,!?]?';
const BEFORE = new RegExp(`^((것|수|때|번|끼|개|명|곳|줄|가지|전|후|뒤|중|때문|만큼|뿐|적|채|년|시간|분|쪽)${TAIL}|[^가-힣a-z0-9]{1,3})$`, 'i'); // 앞말과 붙음: 볼 것, 계약 전, ㅋㅋㅋ 😹
const TOGETHER = 9; // 붙여 두는 길이 (글자)
/** 붙어 다닐 낱말들을 한 덩이로. 덩이는 of 에 원래 낱말을 갖고 있음 */
function glue(words) {
  const out = [];
  for (const word of words) {
    const last = out.at(-1);
    const both = last && `${wordText(last)} ${wordText(word)}`.length <= TOGETHER;
    if (both && (NEXT.test(wordText((last.of ?? [last]).at(-1))) || BEFORE.test(wordText(word)))) {
      const strong = last.bits.at(-1).strong && word.bits[0].strong;
      out[out.length - 1] = { of: [...(last.of ?? [last]), word], bits: [...last.bits, { text: ' ', strong }, ...word.bits] };
    } else out.push(word);
  }
  return out;
}

const ADDRESS = 14; // 이보다 긴 낱말(인터넷 주소)은 끊어도 됨. 이것 하나 때문에 글이 깨알만 해지지 않게
/** 낱말들을 너비 안에서 줄로. 한 낱말이 너비보다 길면 글자에서 끊음 */
function greedy(words, width, measure) {
  const lines = [[]];
  let used = 0;
  const space = measure(' ');
  for (const word of words) {
    let size = measure(wordText(word));
    if (lines.at(-1).length && used + space + size > width) { lines.push([]); used = 0; }
    if (size > width) {
      const torn = Boolean(word.of) || wordText(word).length <= ADDRESS;
      for (const { text, strong } of word.bits) for (const letter of text) {
        const w = measure(letter);
        const line = lines.at(-1);
        if (used + w > width && line.length) { lines.push([{ piece: true, torn, bits: [{ text: letter, strong }] }]); used = w; continue; }
        const last = line.at(-1)?.piece ? line.at(-1) : null;
        if (last) { const bit = last.bits.at(-1); if (bit.strong === strong) bit.text += letter; else last.bits.push({ text: letter, strong }); } else line.push({ piece: true, torn, bits: [{ text: letter, strong }] });
        used += w;
      }
      continue;
    }
    if (lines.at(-1).length) size += space;
    lines.at(-1).push(word);
    used += size;
  }
  return lines;
}

/** 줄 수는 그대로 두고 줄 길이를 고르게: 마지막 줄에 한 낱말만 남지 않게 */
function balanced(words, width, measure) {
  const first = greedy(words, width, measure);
  if (first.length < 2) return first;
  let [low, high] = [width * 0.4, width];
  for (let i = 0; i < 9; i += 1) { const middle = (low + high) / 2; if (greedy(words, middle, measure).length > first.length) low = middle; else high = middle; }
  return greedy(words, high, measure);
}

/** 상자에 들어가는 가장 큰 크기 → { size, lines: [[낱말]], height }. measure(글, 크기). 붙어 다닐 말이 안 갈라지는 쪽을 고르되, 그러느라 글이 너무 작아지면 갈라 놓음 */
export function fit(text, { width, height, most, least, leading = 1.25 }, measure) {
  const at = (paragraphs, size) => {
    const lines = paragraphs.flatMap((words) => (words.length ? balanced(words, width, (t) => measure(t, size)) : [[]]));
    return { size, lines, height: lines.length * size * leading, broken: lines.flat().some((w) => w.torn) };
  };
  const largest = (paragraphs) => {
    let [low, high, best] = [least, most, null];
    for (let i = 0; i < 9; i += 1) {
      const now = at(paragraphs, (low + high) / 2);
      if (now.height <= height && !now.broken) { best = now; low = now.size; } else high = now.size;
    }
    return best;
  };
  const words = text.split('\n').map(toWords);
  const [free, kept] = [largest(words), largest(words.map(glue))];
  return (kept && kept.size > (free?.size ?? 0) * 0.7 ? kept : free) ?? at(words, least);
}
