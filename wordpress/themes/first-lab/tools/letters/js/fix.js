// 글 정리 (화면 없음). 모두 (글, 고른 것) → { text, count }. count 는 고친 곳 수
const lines = (text) => text.replace(/\r\n?/g, '\n').split('\n');
const BULLET = /^\s*([-*•·▪▶■□○●◆※☞–—]|\d{1,3}[.)]\s|[가-힣a-zA-Z][.)]\s|[①-⑳]|\(\d+\)|제\s?\d+\s?[조장절항])/;
const ENDS = /[.!?。…:;][)"'”’\]]*$/;
/** 낱말 가운데서 끊겨야만 줄 앞에 올 수 있는 토막 */
const TORN = /^(을|를|는|은|의|에|에서|에게|에는|에서는|으로|으로써|로|로서|와|과|들|들이|들을|들은|들의|까지|부터|니다|습니다|입니다|합니다|됩니다|였다|했다|한다|된다|었다|았다|하고|하며|하는|하여|되어|되는|이다|이며|이고)(?=[\s.,!?)]|$)/;

/** PDF·메일에서 복사해 줄마다 끊긴 글을 문단으로 이음. glue: 'auto' 낱말이 갈라졌으면 붙임, 'space' 늘 띄움, 'none' 늘 붙임 */
export function joinLines(text, { glue = 'auto' } = {}) {
  const all = lines(text).map((l) => l.replace(/[ \t\u00a0]+$/, ''));
  const sizes = all.map((l) => l.length).filter((n) => n > 5).sort((a, b) => a - b);
  const full = sizes.length ? sizes[Math.floor(sizes.length * 0.85)] : 0;
  const wide = sizes.filter((n) => n >= full * 0.8).length > 1; // 비슷하게 꽉 찬 줄이 둘 이상이어야 문장 끝에서도 이음
  const words = new Set(text.match(/[가-힣]{2,}/g) ?? []);
  const out = [];
  let count = 0;
  let last = ''; // 바로 앞 원래 줄
  for (const line of all) {
    const prev = out.at(-1);
    const soft = prev !== undefined && prev.trim() && line.trim() && !BULLET.test(line) && (ENDS.test(last) ? wide && last.length >= full * 0.8 : last.length >= Math.max(8, full * 0.6));
    if (!soft) { out.push(line); last = line; continue; }
    const next = line.trimStart();
    if (/[A-Za-z]-$/.test(prev) && /^[a-z]/.test(next)) out[out.length - 1] = prev.slice(0, -1) + next;
    else {
      const [a, b] = [prev.match(/[가-힣]+$/)?.[0] ?? '', next.match(/^[가-힣]+/)?.[0] ?? ''];
      const torn = a && b && (TORN.test(next) || words.has(a + b));
      const tight = glue === 'none' || (glue === 'auto' && torn);
      out[out.length - 1] = prev + (tight ? '' : ' ') + next;
    }
    count += 1;
    last = line;
  }
  return { text: out.join('\n'), count };
}

/** 빈 줄·빈칸 정리 */
export function tidy(text, { blank = 'one' } = {}) {
  const before = text.replace(/\r\n?/g, '\n');
  let out = before.replace(/[\u200b\u200c\ufeff\u00ad]/g, '').replace(/[\u00a0\u3000]/g, ' ').split('\n').map((l) => l.replace(/(\S)[ \t]{2,}/g, '$1 ').trim()).join('\n');
  out = blank === 'none' ? out.replace(/\n{2,}/g, '\n') : out.replace(/\n{3,}/g, '\n\n');
  out = out.trim();
  return { text: out, count: before.length - out.length };
}

const EMOJI = /(\p{Extended_Pictographic}|\p{Regional_Indicator})(\ufe0f|\u200d|\p{Emoji_Modifier}|\p{Extended_Pictographic})*|[0-9#*]\ufe0f?\u20e3/gu;
const MARKS = /[★☆●○■□◆◇▲△▼▽▶▷◀◁♥♡♪♬♩※→←↑↓↔⇒⇔☞☎◎⊙▣▒░▩]/g;
/** 이모지·장식 기호 지우기. what: 'emoji' | 'marks' 둘 다 | 'all' 글자·숫자·기본 문장부호만 남김 */
export function strip(text, { what = 'marks' } = {}) {
  let count = 0;
  const drop = (t, re) => t.replace(re, (m) => { count += 1; return m.includes(' ') ? ' ' : ''; });
  let out = drop(text, EMOJI);
  if (what !== 'emoji') out = drop(out, MARKS);
  if (what === 'all') out = drop(out, /[^\p{L}\p{N}\s.,!?'"()%:/~-]/gu);
  return { text: out.replace(/([^\s]) {2,}/g, '$1 ').replace(/^ +/gm, ''), count };
}

/** 겹친 줄 지우기 (처음 것만 남김). 빈 줄은 그대로 */
export function unique(text, { loose = true } = {}) {
  const seen = new Set();
  let count = 0;
  const out = lines(text).filter((line) => {
    const key = loose ? line.trim().replace(/\s+/g, ' ').toLowerCase() : line;
    if (!key.trim()) return true;
    if (seen.has(key)) { count += 1; return false; }
    seen.add(key);
    return true;
  });
  return { text: out.join('\n'), count };
}

const byWord = new Intl.Collator('ko', { numeric: true });
/** 줄 순서. how: up 가나다, down 거꾸로, short 짧은 것부터, long 긴 것부터, flip 뒤집기, mix 섞기 */
export function sortLines(text, { how = 'up' } = {}, random = Math.random) {
  const list = lines(text).filter((l) => l.trim());
  if (how === 'flip') list.reverse();
  else if (how === 'mix') { for (let i = list.length - 1; i > 0; i -= 1) { const j = Math.floor(random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } } else list.sort({ up: byWord.compare, down: (a, b) => byWord.compare(b, a), short: (a, b) => a.length - b.length, long: (a, b) => b.length - a.length }[how]);
  return { text: list.join('\n'), count: list.length };
}

export function replaceAll(text, { find, put = '', loose = false }) {
  if (!find) return { text, count: 0 };
  let count = 0;
  const from = find.replaceAll('\\n', '\n').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const to = put.replaceAll('\\n', '\n');
  return { text: text.replace(new RegExp(from, loose ? 'gi' : 'g'), () => { count += 1; return to; }), count };
}

/** 줄마다 앞뒤에 붙이기. num: 앞에 번호 */
export function wrapLines(text, { before = '', after = '', num = 'no' }) {
  let n = 0;
  const head = { no: () => '', dot: () => `${n}. `, paren: () => `${n}) `, dash: () => '- ' }[num];
  return { text: lines(text).map((l) => { if (!l.trim()) return l; n += 1; return head() + before + l + after; }).join('\n'), count: n };
}

const PARTS = { line: '\n', comma: ', ', space: ' ', tab: '\t', slash: ' / ' };
/** 세로로 적은 것을 가로로, 가로로 적은 것을 세로로 */
export function reshape(text, { to = 'comma' } = {}) {
  const list = to === 'line' ? text.split(text.includes('\t') ? /[\t\n]+/ : /[,;/、\n]+/.test(text) ? /\s*[,;/、\n]+\s*/ : /\s+/) : lines(text);
  const items = list.map((t) => t.trim()).filter(Boolean);
  return { text: items.join(PARTS[to]), count: items.length };
}

const FINDS = {
  phone: /(?:\+82[- .]?)?0?1[016789][- .]?\d{3,4}[- .]?\d{4}|0(?:2|[3-6]\d|70|80)[- .)]?\d{3,4}[- .]?\d{4}|1[5-9]\d{2}-\d{4}/g,
  mail: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,
  link: /(?:https?:\/\/|www\.)[^\s<>"'가-힣]+[^\s<>"'가-힣.,)]/g,
  number: /-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:\.\d+)?/g,
};
/** 전화번호·메일·주소·숫자만 뽑아 한 줄에 하나씩 */
export function pull(text, { what = 'phone' } = {}) {
  const inNumber = (m) => what === 'phone' && (/\d/.test(text[m.index - 1] ?? '') || /\d/.test(text[m.index + m[0].length] ?? '')); // 긴 번호의 한 토막
  const list = [...new Set([...text.matchAll(FINDS[what])].filter((m) => !inNumber(m)).map((m) => m[0]))];
  return { text: list.join('\n'), count: list.length };
}

/** 글자 모양: 대문자·소문자·첫 글자만 크게, 전각 → 반각, 흩어진 자모 모으기 (맥에서 온 글) */
export function recase(text, { to = 'upper' } = {}) {
  const out = { upper: () => text.toUpperCase(), lower: () => text.toLowerCase(), title: () => text.toLowerCase().replace(/(^|[\s("'-])([a-z])/g, (_, a, b) => a + b.toUpperCase()), half: () => text.replace(/[\uff01-\uff5e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\u3000/g, ' '), nfc: () => text.normalize('NFC') }[to]();
  let count = 0;
  if (out.length === text.length) for (let i = 0; i < out.length; i += 1) count += out[i] === text[i] ? 0 : 1; else count = Math.abs(text.length - out.length);
  return { text: out, count };
}
