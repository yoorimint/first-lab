// 말한 것과 글을 낱말로 견줌 (화면 없음). 받아쓴 영어는 숫자·줄임말을 제멋대로 적으므로 같은 모양으로 고쳐 놓고 봄
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = 'zero ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
function numberWords(n) {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ` ${ONES[n % 10]}` : '');
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` ${numberWords(n % 100)}` : ''}`;
  if (n < 2000 && n % 1000 && !(n % 100)) return `${numberWords(n / 100)} hundred`; // 1200 = twelve hundred
  if (n < 1e6) return `${numberWords(Math.floor(n / 1000))} thousand${n % 1000 ? ` ${numberWords(n % 1000)}` : ''}`;
  return String(n);
}
/** 소리가 (거의) 같은데 적는 법이 여럿인 것 */
const SAME = Object.entries({
  "i'm": 'i am', "you're": 'you are', "we're": 'we are', "they're": 'they are', "it's": 'it is', "that's": 'that is', "what's": 'what is', "there's": 'there is', "here's": 'here is', "she's": 'she is', "he's": 'he is', "how's": 'how is', "who's": 'who is', "where's": 'where is', "let's": 'let us',
  "i've": 'i have', "you've": 'you have', "we've": 'we have', "they've": 'they have', "i'll": 'i will', "you'll": 'you will', "we'll": 'we will', "it'll": 'it will', "that'll": 'that will', "they'll": 'they will', "she'll": 'she will', "he'll": 'he will', "i'd": 'i would', "you'd": 'you would', "we'd": 'we would', "they'd": 'they would',
  "don't": 'do not', "doesn't": 'does not', "didn't": 'did not', "won't": 'will not', "can't": 'can not', cannot: 'can not', "isn't": 'is not', "aren't": 'are not', "wasn't": 'was not', "weren't": 'were not', "haven't": 'have not', "hasn't": 'has not', "hadn't": 'had not', "shouldn't": 'should not', "wouldn't": 'would not', "couldn't": 'could not',
  im: 'i am', ive: 'i have', dont: 'do not', cant: 'can not', didnt: 'did not', doesnt: 'does not', youre: 'you are', thats: 'that is', whats: 'what is', theyre: 'they are',
  gonna: 'going to', wanna: 'want to', gotta: 'got to', okay: 'ok', 'o\'clock': 'oclock', wifi: 'wi fi', anytime: 'any time', cancelled: 'canceled', mr: 'mister', mrs: 'missus', dr: 'doctor',
});
const same = new Map(SAME);
/** 소리가 똑같아 어느 쪽으로 받아써도 맞는 말 */
const TWINS = ['to too two', 'there their', 'your you\'re', 'its it\'s', 'for four', 'here hear', 'by buy bye', 'right write', 'one won', 'see sea', 'week weak', 'meet meat', 'know no', 'new knew', 'eight ate', 'our hour', 'son sun', 'read red', 'where wear', 'would wood', 'way weigh', 'whole hole', 'sale sail', 'break brake', 'fair fare', 'plain plane', 'wait weight', 'piece peace'];
const twin = new Map(TWINS.flatMap((row) => { const all = row.split(' '); return all.map((word) => [word, all[0]]); }));

/** 530 → 'five thirty' (시각을 콜론 없이 받아썼을 때) */
const clockWords = (n) => (n > 100 && n < 1260 && n % 100 >= 10 && n % 100 < 60 ? `${numberWords(Math.floor(n / 100))} ${numberWords(n % 100)}` : numberWords(n));
/** 글 → 견줄 낱말 [{ word, at: 글의 몇 번째 낱말에서 왔는지 }]. clock: 세 자리 수를 시각으로 읽음 */
export function wordsOf(text, { clock = false } = {}) {
  const shown = text.normalize('NFKC').replace(/[’‘`]/g, "'").split(/\s+/).filter(Boolean);
  return shown.flatMap((piece, at) => {
    const clean = piece.toLowerCase()
      .replace(/^\$([\d,.]*\d)/, '$1 dollars').replace(/%/g, ' percent ').replace(/(\d),(?=\d{3})/g, '$1')
      .replace(/(\d+):(\d\d)/, (_, h, m) => `${h} ${+m ? m : ''}`)
      .replace(/\d+/g, (n) => ` ${+n < 1e6 ? (clock ? clockWords : numberWords)(+n) : n} `)
      .replace(/[^a-z0-9' ]+/g, ' ');
    return clean.split(' ').map((w) => w.replace(/^'+|'+$/g, '')).filter(Boolean).flatMap((w) => (same.get(w) ?? w).split(' ')).map((word) => ({ word, at }));
  });
}
const isSame = (a, b) => a === b || (twin.get(a) ?? a) === (twin.get(b) ?? b);

/** 글의 낱말마다 시작하는 때(초). heard: 그 소리를 받아쓴 [{ text, from }], seconds: 소리의 길이. 못 알아들은 낱말은 앞뒤 사이를 글자 수로 나눔 */
export function wordStarts(text, heard, seconds) {
  const { words } = heardAs(text, heard.map((w) => w.text).join(' '));
  const starts = words.map((w, i) => (i && w.from !== undefined && heard[w.from] ? Math.max(0, heard[w.from].from) : i ? null : 0));
  for (let i = 1; i < starts.length; i += 1) if (starts[i] !== null && starts[i] <= Math.max(...starts.slice(0, i).filter((v) => v !== null))) starts[i] = null; // 거꾸로 간 것은 버림
  for (let i = 1; i < starts.length; i += 1) {
    if (starts[i] !== null) continue;
    let end = i;
    while (end < starts.length && starts[end] === null) end += 1;
    const sizes = words.slice(i - 1, end).map((w) => w.text.length + 1);
    const span = ((starts[end] ?? seconds) - starts[i - 1]) / sizes.reduce((a, b) => a + b, 0);
    for (let k = i; k < end; k += 1) starts[k] = starts[k - 1] + sizes[k - i] * span;
  }
  return starts.map((v) => Math.round(v * 100) / 100);
}

/** 읽을 글과 받아쓴 말 → { words: [{ text, ok, heard, from: 받아쓴 말의 몇 번째 낱말부터 }] 글의 낱말마다 들렸는지, score: 0~1, extra: 글에 없는 말 } */
export function heardAs(text, said) {
  const [want, got] = [wordsOf(text), wordsOf(said, { clock: !/hundred|\d{3}/i.test(text) })];
  // 가장 적게 고쳐서 맞추는 길 (편집 거리)
  const cost = Array.from({ length: want.length + 1 }, (_, i) => Array.from({ length: got.length + 1 }, (__, j) => (i && j ? 0 : i + j)));
  const step = (i, j) => cost[i - 1][j - 1] + (isSame(want[i - 1].word, got[j - 1].word) ? 0 : 1);
  for (let i = 1; i <= want.length; i += 1) for (let j = 1; j <= got.length; j += 1) cost[i][j] = Math.min(step(i, j), cost[i - 1][j] + 1, cost[i][j - 1] + 1);
  const words = text.split(/\s+/).filter(Boolean).map((piece) => ({ text: piece, ok: true, heard: [] }));
  const extra = [];
  let hits = 0;
  let [i, j] = [want.length, got.length];
  while (i || j) {
    if (i && j && cost[i][j] === step(i, j)) {
      i -= 1; j -= 1;
      if (isSame(want[i].word, got[j].word)) hits += 1; else words[want[i].at].ok = false;
      words[want[i].at].heard.unshift(got[j].at);
      words[want[i].at].from = got[j].at;
    } else if (i && cost[i][j] === cost[i - 1][j] + 1) { i -= 1; words[want[i].at].ok = false; } else { j -= 1; extra.unshift(got[j].word); }
  }
  const spoken = said.split(/\s+/).filter(Boolean);
  return { words: words.map((w) => ({ ...w, heard: [...new Set(w.heard)].map((n) => spoken[n].replace(/^[^\w$']+|[^\w%']+$/g, '')).join(' ') })) /* 적은(들린) 그대로 */, score: want.length ? hits / Math.max(want.length, got.length) : 0, extra };
}
