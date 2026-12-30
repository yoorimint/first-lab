// 글 정리 (화면 없음). 모두 (글, 고른 것) → { text, count }. count 는 고친 곳 수
const lines = (text) => text.replace(/\r\n?/g, '\n').split('\n');
const BULLET = /^\s*([-*•·▪▶■□○●◆※☞–—]|\d{1,3}[.)]\s|[가-힣a-zA-Z][.)]\s|[①-⑳]|\(\d+\)|제\s?\d+\s?[조장절항])/;
const ENDS = /[.!?。…:;][)"'”’\]]*$/;
/** 낱말 가운데서 끊겨야만 줄 앞에 올 수 있는 토막 */
const TORN = /^(을|를|는|은|의|에|에서|에게|에는|에서는|으로|으로써|로|로서|와|들|들이|들을|들은|들의|까지|부터|서부터|니다|습니다|입니다|합니다|됩니다|였다|했다|한다|된다|었다|았다|하고|하며|하는|하여|되어|되는|이다|이며|이고|기|며|면|고|던|게|도록|므로|거나)(?=[\s.,!?)]|$)/;
const NO_END = /[겠었았였했됐갔왔봤졌않있없]$/; // 이 글자로 끝나는 낱말은 없음
/** 낱말이 다 끝났음을 보여 주는 조사·어미 */
const DONE = /(은|는|을|를|의|에|에서|에게|으로|로|와|과|도|만|까지|부터|고|며|면|여|어|아|서|한|할|된|될|인|던|게|히|지|려|및|또는|그리고|위하여|대한|따른)$/;
const hasFinal = (c) => (c.charCodeAt(0) - 0xac00) % 28 > 0;

/** 홀로 서는 흔한 말. 줄이 이것으로 시작하거나 끝나면 낱말이 갈라진 것이 아님 */
const ALONE = new Set('이 저 때 때는 때문에 것 것은 것을 것이 것도 것입니다 수 수는 수가 수도 등 등을 등의 등이 및 또는 그 그런 그리고 그래서 다른 바로 다시 더 안 못 잘 다 첫 한 두 세 네 몇 각 매 이런 이렇게 그렇게 따로 함께 모두 먼저 가장 아주 너무 조금 많이 많은 같은 같이 새 새로 큰 작은 긴 좋은 좋습니다 있는 있습니다 있으며 있고 있을 있어 없는 없습니다 없이 없으면 않은 않는 않습니다 않고 않으면 않아 하는 합니다 하면 하고 할 한다 된 되는 됩니다 되면 되고 될 위해 위한 위하여 대한 대해 대하여 따라 따른 통해 경우 경우에는 경우는 후 뒤 뒤에 앞 앞에 중 중에 안에 밖에 위에 아래 아래에 사이 번 번째 개 명 년 월 일 시 분 원 이상 이하 이내 정도 쪽 쪽에 곳 곳이 곳은 줄 점 데 만큼 대로'.split(' '));
const OPENED = /(^|\s)["'“‘([{「『]$/;

/** 갈라진 낱말인가. byLetter: 낱말을 안 보고 칸이 차면 끊는 글 (한글 문서·공문 PDF). seen: 줄 가운데에 온전히 나온 낱말 */
function isTorn(prev, next, { words, seen, byLetter }) {
  const [a, b] = [prev.match(/[가-힣]+$/)?.[0] ?? '', next.match(/^[가-힣]+/)?.[0] ?? ''];
  if (a && b) {
    if (TORN.test(next) || NO_END.test(a) || (b === '나' && /[거이]$/.test(a)) || (b === '가' && !hasFinal(a.at(-1))) || (b === '다' && /[니이하았었는]$/.test(a))) return true;
    for (const w of words) if (w.length > a.length && w.startsWith(a) && (a + b).startsWith(w) && (a.length > 1 || w.length > 2)) return true; // 같은 말이 다른 곳에 온전히 있음
  }
  if (!byLetter) return false;
  if (OPENED.test(prev) || /^[.,!?%)\]}”’」』]/.test(next)) return true;
  if (!a || !b) return /[A-Za-z0-9]$/.test(prev) ? /^([A-Za-z0-9]|[가-힣])/.test(next) && !ALONE.has(b) : false;
  if (b === '이') return hasFinal(a.at(-1)) && a.length > 1;
  // 칸이 차면 끊는 글에서는 낱말 가운데가 걸리는 일이 더 많음. 온전한 말이라는 증거가 쌓이면 띄움
  const whole = (word) => (ALONE.has(word) ? 2 : seen.has(word) ? 1 : 0);
  return whole(a) + whole(b) + (a.length > 1 && DONE.test(a) ? 1 : 0) - (b.length === 1 && !ALONE.has(b) ? 2 : 0) < 1;
}

/** PDF·메일에서 복사해 줄마다 끊긴 글을 문단으로 이음. glue: 'auto' 낱말이 갈라졌으면 붙임, 'space' 늘 띄움, 'none' 늘 붙임 */
export function joinLines(text, { glue = 'auto' } = {}) {
  const all = lines(text).map((l) => l.replace(/[ \t\u00a0]+$/, ''));
  const sizes = all.map((l) => l.length).filter((n) => n > 5).sort((a, b) => a - b);
  const full = sizes.length ? sizes[Math.floor(sizes.length * 0.85)] : 0;
  const wide = sizes.filter((n) => n >= full * 0.8).length > 1; // 비슷하게 꽉 찬 줄이 둘 이상이어야 문장 끝에서도 이음
  const goesOn = (last, line) => Boolean(last?.trim() && line.trim()) && (!BULLET.test(line) || (/^다\.\s/.test(line) && /[니이하았었였한된는]$/.test(last))) && (ENDS.test(last) ? wide && last.length >= full * 0.8 : last.length >= Math.max(8, full * 0.6));
  const seams = all.filter((line, i) => i && goesOn(all[i - 1], line));
  const byLetter = seams.filter((line) => { const head = line.trimStart(); return TORN.test(head) || /^[가-힣](?=[\s.,]|$)/.test(head) && !ALONE.has(head[0]); }).length > seams.length * 0.12;
  const words = new Set(text.match(/[가-힣]{2,}/g) ?? []);
  const seen = new Set(all.flatMap((line) => line.trim().split(/\s+/).slice(1, -1).map((w) => w.replace(/[^가-힣]/g, ''))).filter((w) => w.length > 1));
  const out = [];
  let [tight, loose] = [0, 0];
  all.forEach((line, i) => {
    if (!i || !goesOn(all[i - 1], line)) { out.push(line); return; }
    const [prev, next] = [out.at(-1), line.trimStart()];
    if (/[A-Za-z]-$/.test(prev) && /^[a-z]/.test(next)) { out[out.length - 1] = prev.slice(0, -1) + next; tight += 1; return; }
    const stick = glue === 'none' || (glue === 'auto' && isTorn(prev, next, { words, seen, byLetter }));
    out[out.length - 1] = prev + (stick ? '' : ' ') + next;
    if (stick) tight += 1; else loose += 1;
  });
  return { text: out.join('\n'), count: tight + loose, said: glue === 'auto' && tight ? `끊긴 줄 ${tight + loose}곳을 이었어요 (붙임 ${tight}, 띄움 ${loose})` : '' };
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

const words = new Intl.Collator('ko', { numeric: true });
/** 전화번호뿐인 줄은 줄표·빈칸을 빼고 앞자리부터 견줌 */
const digits = (line) => (/^[\d\s().+-]{8,}$/.test(line) ? line.replace(/\D/g, '') : '');
const byWord = { compare: (a, b) => { const [x, y] = [digits(a), digits(b)]; return x && y ? (x < y ? -1 : Number(x > y)) : words.compare(a, b); } };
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
  phone: /(?:\+82[- .]?)?0?1[016789][- .]?\d{3,4}[- .]?\d{4}|0(?:2|[3-6]\d|70|80)[- .)]{0,2}\d{3,4}[- .]?\d{4}|1[5-9]\d{2}-\d{4}/g,
  mail: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,
  link: /(?:https?:\/\/|www\.)[^\s<>"'가-힣]+[^\s<>"'가-힣.,)]/g,
  number: /-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:\.\d+)?/g,
};
/** 01012345678, 010 1234 5678 → 010-1234-5678 */
export function dashed(phone) {
  const n = phone.replace(/\D/g, '').replace(/^82/, '0');
  const all = /^1[5-9]\d{6}$/.test(n) ? [n.slice(0, 4), n.slice(4)] : /^02/.test(n) ? ['02', n.slice(2, -4), n.slice(-4)] : [n.slice(0, 3), n.slice(3, -4), n.slice(-4)];
  return all.join('-');
}
/** 전화번호·메일·주소·숫자만 뽑아 한 줄에 하나씩 */
export function pull(text, { what = 'phone' } = {}) {
  const inNumber = (m) => what === 'phone' && (/\d/.test(text[m.index - 1] ?? '') || /\d/.test(text[m.index + m[0].length] ?? '')); // 긴 번호의 한 토막
  const found = [...text.matchAll(FINDS[what])].filter((m) => !inNumber(m)).map((m) => (what === 'phone' ? dashed(m[0]) : m[0]));
  const list = [...new Set(found)];
  const twice = found.length - list.length;
  return { text: list.join('\n'), count: list.length, said: `${list.length}개를 뽑았어요${twice ? ` (겹친 ${twice}개는 한 번만)` : ''}` };
}

/** 글자 모양: 대문자·소문자·첫 글자만 크게, 전각 → 반각, 흩어진 자모 모으기 (맥에서 온 글) */
export function recase(text, { to = 'upper' } = {}) {
  const out = { upper: () => text.toUpperCase(), lower: () => text.toLowerCase(), title: () => text.toLowerCase().replace(/(^|[\s("'-])([a-z])/g, (_, a, b) => a + b.toUpperCase()), half: () => text.replace(/[\uff01-\uff5e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\u3000/g, ' '), nfc: () => text.normalize('NFC') }[to]();
  let count = 0;
  if (out.length === text.length) for (let i = 0; i < out.length; i += 1) count += out[i] === text[i] ? 0 : 1; else count = Math.abs(text.length - out.length);
  return { text: out, count };
}
