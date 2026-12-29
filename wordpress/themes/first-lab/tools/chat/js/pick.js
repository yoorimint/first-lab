// 넣을 말 고르기: 기간, 찾는 말, 뺀 말, 이름·번호 가리기 (화면 없이 검사)
/** '앞뒤 대화도 같이': 앞뒤 1시간 안의 말 5개까지. 그 안에 답이 없으면 하루 안의 첫 답장까지 (약속한 말이 빠지지 않게) */
const NEAR = 5;
const HOUR = 36e5;
const DAY = 24 * HOUR;

export const TOPICS = {
  money: ['돈 이야기', /\d\s*(?:만|천|백|억)?\s*원|\d\s*(?:만|천만|억)(?![가-힣])|입금|송금|이체|계좌|잔금|월급|급여|임금|빌려|빌린|빌렸|갚|환불|대금|보증금|월세|이자|정산|밀린|못 받|달 ?치|(?:까지|먼저|이번 ?달|다음 ?달|다음 ?주|내일).{0,20}(?:줄게|드릴게|보낼게|넣을게|주겠)/],
  link: ['링크', /https?:\/\/|www\./i],
  media: ['사진·파일', null],
};

/** "보증금, 이사" → ['보증금', '이사'] */
export const wordsOf = (text) => text.toLowerCase().split(/[,，\n]+/).map((w) => w.trim()).filter(Boolean);

/** 넣을 말의 번호들. 찾는 말이 없으면 기간 안의 전부. want: { first, last, words, topics, near, dropped, notices } */
export function select(messages, { first = 0, last = messages.length - 1, words = [], topics = [], near = false, dropped = new Set(), notices = true }) {
  const ok = (i) => !dropped.has(i) && (notices || messages[i].kind !== 'notice');
  const looking = words.length > 0 || topics.length > 0;
  const hits = new Set();
  const range = [];
  for (let i = first; i <= last; i += 1) if (ok(i)) range.push(i);
  if (!looking) return { list: range, hits };
  const keep = new Set();
  range.forEach((i, at) => {
    if (!matches(messages[i], words, topics)) return;
    hits.add(i);
    keep.add(i);
    if (near) around(messages, range, at).forEach((k) => keep.add(k));
  });
  return { list: range.filter((i) => keep.has(i)), hits };
}

/** range[at] 의 앞뒤 대화 */
function around(messages, range, at) {
  const me = messages[range[at]];
  const out = [];
  for (let k = at - 1; k >= Math.max(0, at - NEAR) && me.at - messages[range[k]].at <= HOUR; k -= 1) out.push(range[k]);
  const next = range.slice(at + 1, at + 1 + NEAR);
  const isReply = (i) => messages[i].who && messages[i].who !== me.who && messages[i].at - me.at <= DAY;
  const reply = next.findIndex(isReply);
  next.forEach((i, n) => { if (messages[i].at - me.at <= HOUR || n <= reply) out.push(i); });
  return out;
}

function matches(m, words, topics) {
  if (m.kind === 'notice') return false;
  const text = m.text.toLowerCase();
  return words.some((w) => text.includes(w)) || topics.some((t) => (t === 'media' ? m.kind === 'media' : TOPICS[t][1].test(m.text)));
}

/** 기간(YYYY-MM-DD) → 처음·끝 번호. 그 사이에 말이 없으면 null */
export function rangeOf(messages, from, to) {
  const start = from ? Date.parse(from) : -Infinity;
  const end = to ? Date.parse(to) + 864e5 : Infinity;
  const first = messages.findIndex((m) => m.at >= start);
  const last = messages.findLastIndex ? messages.findLastIndex((m) => m.at < end) : messages.length - 1 - [...messages].reverse().findIndex((m) => m.at < end);
  return first < 0 || last < first ? null : { first, last };
}

const two = (n) => String(n).padStart(2, '0');
const WEEK = '일월화수목금토';
export const isoDay = (at) => new Date(at).toISOString().slice(0, 10);
export const dayText = (at) => { const d = new Date(at); return `${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${WEEK[d.getUTCDay()]}요일`; };
export const clock = (at) => { const d = new Date(at); const h = d.getUTCHours(); return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${two(d.getUTCMinutes())}`; };

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 여덟 자리 넘게 이어진 숫자: 전화·계좌·주민번호. 날짜와 금액은 빼고 */
const LONG_NUMBER = /(^|[^\d,.])(\d(?:[- ]?\d){7,})(?![\d,]*\s*(?:원|만|억))/g;
const DATE_LIKE = /^(?:19|20)\d{2}[- ]?(?:0?[1-9]|1[0-2])[- ]?(?:0?[1-9]|[12]\d|3[01])$/;
export const hideNumbers = (text) => text.replace(LONG_NUMBER, (all, before, n) => (DATE_LIKE.test(n) ? all : `${before}(번호 가림)`));

/** 이름 가리기: 둘뿐이면 나·상대방, 여럿이면 사람 1·사람 2. 말 속에 나온 그 이름도 바꿈 */
export function masker(names, me, { hideName, hideNumber }) {
  if (!hideName) return { name: (who) => who, text: (t) => (hideNumber ? hideNumbers(t) : t) };
  const others = names.filter((n) => n !== me);
  const alias = new Map(others.map((n, i) => [n, me && others.length === 1 ? '상대방' : `사람 ${i + 1}`]));
  if (me) alias.set(me, '나');
  const long = names.filter((n) => n.length > 1).sort((a, b) => b.length - a.length);
  const all = long.length ? new RegExp(long.map(escape).join('|'), 'g') : null;
  const text = (t) => { const s = all ? t.replace(all, (n) => alias.get(n)) : t; return hideNumber ? hideNumbers(s) : s; };
  return { name: (who) => alias.get(who) ?? who, text };
}
