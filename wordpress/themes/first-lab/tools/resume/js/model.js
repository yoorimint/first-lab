// 이력서에 적는 것들. 화면 없이 계산만 (검사: tests/test_resume_tool.mjs)
export const STATES = ['졸업', '졸업 예정', '재학', '휴학', '수료', '중퇴'];
export const ESSAYS = ['지원 동기', '성장 과정', '성격의 장점과 단점', '직무와 관련한 경험', '입사 후 포부'];

export const newDoc = () => ({
  goal: '', name: '', birth: '', phone: '', email: '', address: '', photo: '', army: '', about: '',
  schools: [], jobs: [], papers: [], others: [], essays: [],
  look: 'table', color: 'black', order: 'new', sign: true, part: '',
});
/** 줄마다 적는 칸 */
export const ROWS = {
  schools: () => ({ from: '', to: '', name: '', major: '', state: '졸업' }),
  jobs: () => ({ from: '', to: '', now: false, name: '', role: '', work: '' }),
  papers: () => ({ date: '', name: '', by: '' }),
  others: () => ({ from: '', to: '', name: '', work: '' }),
  essays: () => ({ ask: '', text: '', limit: '' }),
};

/** 밖에서 온 것(저장해 둔 파일)을 아는 칸만 골라 받음 */
export function clean(raw) {
  const doc = newDoc();
  if (!raw || typeof raw !== 'object') return doc;
  const like = (value, sample) => (typeof value === typeof sample ? value : sample);
  for (const key of Object.keys(doc)) {
    if (!Array.isArray(doc[key])) { doc[key] = like(raw[key], doc[key]); continue; }
    doc[key] = (Array.isArray(raw[key]) ? raw[key] : []).map((row) => Object.fromEntries(Object.entries(ROWS[key]()).map(([k, sample]) => [k, like(row?.[k], sample)])));
  }
  if (!/^data:image\/jpeg;base64,/.test(doc.photo)) doc.photo = '';
  return doc;
}

const two = (n) => String(n).padStart(2, '0');
/** '201903', '2019-3', '19년 3월' → '2019.03'. 모르는 꼴이면 적은 그대로 */
export function tidyMonth(text) {
  const t = String(text).trim();
  const [, y, m, d] = t.match(/^(\d{4}|\d{2})\s*[.\-/년]\s*(\d{1,2})(?:\s*[.\-/월]\s*(\d{1,2}))?\s*[.일월]?$/) ?? t.match(/^(\d{4})(\d{2})(\d{2})?$/) ?? [];
  if (!m || +m < 1 || +m > 12 || +d > 31) return t;
  return [fullYear(y), two(m), ...(d ? [two(d)] : [])].join('.');
}
const fullYear = (y) => (y.length === 4 ? y : `${+y > 40 ? 19 : 20}${y}`);
/** '900101', '1990-1-1' → '1990.01.01' */
export function tidyBirth(text) {
  const t = String(text).trim();
  const [, y, m, d] = t.match(/^(\d{2}|\d{4})(\d{2})(\d{2})$/) ?? t.match(/^(\d{4}|\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*[.일]?$/) ?? [];
  return m && +m >= 1 && +m <= 12 && +d >= 1 && +d <= 31 ? `${fullYear(y)}.${two(m)}.${two(d)}` : t;
}
export function tidyPhone(text) {
  const d = String(text).replace(/\D/g, '');
  const [, a, b, c] = d.match(/^(01\d)(\d{3,4})(\d{4})$/) ?? d.match(/^(02|0\d\d)(\d{3,4})(\d{4})$/) ?? [];
  return a ? `${a}-${b}-${c}` : String(text).trim();
}
/** 만 나이. 날짜를 모르면 null */
export function ageOf(birth, today = new Date()) {
  const [, y, m, d] = tidyBirth(birth).match(/^(\d{4})\.(\d{2})\.(\d{2})$/)?.map(Number) ?? [];
  if (!y) return null;
  const age = today.getFullYear() - y - (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d) ? 1 : 0);
  return age >= 0 && age < 120 ? age : null;
}

/** '2019.03' → 달 번호. 모르면 null */
const monthNo = (text) => { const [, y, m] = tidyMonth(text).match(/^(\d{4})\.(\d{2})/)?.map(Number) ?? []; return m ? y * 12 + m - 1 : null; };
/** 일한 달 수: 시작 달과 끝 달을 모두 세고, 겹친 기간은 한 번만 */
export function careerMonths(jobs, today = new Date()) {
  const now = today.getFullYear() * 12 + today.getMonth();
  const spans = jobs.map((j) => [monthNo(j.from), j.now ? now : monthNo(j.to)]).filter(([a, b]) => a !== null && b !== null && a <= b).sort((x, y) => x[0] - y[0]);
  let total = 0;
  let last = -1;
  for (const [a, b] of spans) { total += Math.max(0, b - Math.max(a, last + 1) + 1); last = Math.max(last, b); }
  return total;
}
export const spanText = (months) => [Math.floor(months / 12) && `${Math.floor(months / 12)}년`, months % 12 && `${months % 12}개월`].filter(Boolean).join(' ');
/** 끝이 시작보다 앞선 줄 (잘못 적은 것) */
export const isBackward = ({ from, to, now }) => { const [a, b] = [monthNo(from), monthNo(to)]; return !now && a !== null && b !== null && a > b; };

export const period = ({ from, to, now }) => {
  const [a, b] = [tidyMonth(from), now ? '현재' : tidyMonth(to)];
  return a && b ? `${a} ~ ${b}` : a ? (now === undefined ? a : `${a} ~`) : b;
};
/** 적은 것이 하나라도 있는 줄 */
export const isFilled = (row) => Object.entries(row).some(([k, v]) => typeof v === 'string' && k !== 'state' && k !== 'limit' && v.trim());
/** 날짜 순서로. 날짜를 안 적은 줄은 적은 차례대로 뒤에 */
export function sorted(rows, order) {
  const at = (r) => monthNo(r.from ?? r.date);
  const known = rows.filter((r) => isFilled(r) && at(r) !== null).sort((a, b) => (order === 'new' ? at(b) - at(a) : at(a) - at(b)));
  return [...known, ...rows.filter((r) => isFilled(r) && at(r) === null)];
}

/** 채용 사이트마다 세는 법이 달라 셋 다. bytes 는 한글 2바이트 */
export function letters(text) {
  const all = [...text.replace(/\r\n/g, '\n')];
  return { all: all.length, tight: all.filter((c) => !/\s/.test(c)).length, bytes: all.reduce((n, c) => n + (c.codePointAt(0) < 128 ? 1 : 2), 0) };
}

/** 이력서로 볼 만한 것을 적었나. 이름·연락처·지원할 곳만 있으면 자기소개서만 쓰는 사람 */
export const hasResume = (doc) => ['photo', 'birth', 'address', 'army', 'about'].some((k) => doc[k].trim()) || ['schools', 'jobs', 'papers', 'others'].some((k) => doc[k].some(isFilled));
/** 따로 고르지 않았을 때 종이에 넣을 것 */
export const usualPart = (doc) => (doc.essays.length && !hasResume(doc) ? 'essay' : 'all');

/** 저장하기 전에 다시 볼 것들. 막지는 않음 */
export function doubts(doc, today = new Date()) {
  const out = [];
  const dateOf = (text) => tidyMonth(text).match(/^\d{4}\.\d{2}/);
  const oddDate = (text) => /^\d/.test(text.trim()) && !/^\d{4}$/.test(text.trim()) && !dateOf(text);
  if (!doc.name.trim()) out.push('이름이 비어 있음');
  if (doc.birth.trim() && !(ageOf(doc.birth, today) >= 10)) out.push(`생년월일 '${doc.birth.trim()}'`);
  if (doc.phone.trim() && !/^(\d{2,3}-\d{3,4}-\d{4}|\+.*|1\d{3}-?\d{4})$/.test(tidyPhone(doc.phone))) out.push(`휴대폰 '${doc.phone.trim()}'`);
  if (doc.email.trim() && !/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(doc.email.trim())) out.push(`이메일 '${doc.email.trim()}'`);
  for (const [key, title] of [['schools', '학력'], ['jobs', '경력'], ['papers', '자격증'], ['others', '활동']]) {
    for (const row of doc[key].filter(isFilled)) {
      const name = `${title} ${row.name.trim()}`.trim();
      const odd = [row.from, row.to, row.date].find((t) => t && oddDate(t));
      if (odd) out.push(`${name}의 날짜 '${odd.trim()}'`);
      else if (isBackward(row)) out.push(`${name}: 끝난 달이 시작한 달보다 앞`);
    }
  }
  doc.essays.forEach((e, i) => { const over = letters(e.text).all - Number(e.limit); if (Number(e.limit) && over > 0) out.push(`${e.ask.trim() || `자기소개서 ${i + 1}번`}: ${over.toLocaleString()}자 넘음`); });
  return out;
}
export const isOddRow = (row) => doubts({ ...newDoc(), jobs: [row] }).some((t) => t.includes('날짜'));

/* 블라인드 채용: 사진·생년월일·주소·학교 이름을 뺌. 글 속에 적은 학교 이름은 물어보고 가림 */
const SCHOOL = /[가-힣A-Za-z]{2,}(?:대학교|대학원|고등학교)/g;
const namesIn = (doc) => {
  const full = doc.schools.map((s) => s.name.trim()).filter((n) => n.length > 2);
  return [...full, ...full.filter((n) => /..대학교$/.test(n)).map((n) => n.slice(0, -2))]; // '한빛대학교' 와 '한빛대'
};
/** 글을 적는 칸마다 바꿔 줌 (회사 이름은 두고) */
const eachText = (doc, change) => ({
  ...doc,
  about: change(doc.about),
  jobs: doc.jobs.map((j) => ({ ...j, work: change(j.work) })),
  others: doc.others.map((o) => ({ ...o, name: change(o.name), work: change(o.work) })),
  essays: doc.essays.map((e) => ({ ...e, ask: change(e.ask), text: change(e.text) })),
});
/** 블라인드로 뽑아도 글 속에 남는 학교 이름 */
export function leaks(doc) {
  const found = new Set();
  eachText(doc, (text) => { for (const n of [...namesIn(doc).filter((name) => text.includes(name)), ...(text.match(SCHOOL) ?? [])]) found.add(n); return text; });
  const all = [...found];
  return all.filter((n) => !all.some((other) => other !== n && other.includes(n)));
}
const cover = (doc) => (text) => namesIn(doc).reduce((t, n) => t.split(n).join(`○○${n.match(/(대학교|고등학교|대학원|대)$/)?.[0] ?? ''}`), text).replace(SCHOOL, (n) => `○○${n.match(/(대학교|대학원|고등학교)$/)[0]}`);
export function blind(doc, mask = true) {
  const bare = { ...doc, photo: '', birth: '', address: '', schools: doc.schools.map((s) => ({ ...s, name: '' })) };
  return mask ? eachText(bare, cover(doc)) : bare;
}

/** 종이에 넣을 것만 추림 */
export function toPaper(doc, { part = usualPart(doc), hide = false, mask = true } = {}) {
  const d = hide ? blind(doc, mask) : doc;
  const resume = part !== 'essay';
  const list = (key) => (resume ? sorted(d[key], d.order) : []);
  return {
    ...d, resume, hide,
    birth: d.birth && tidyBirth(d.birth), phone: tidyPhone(d.phone),
    schools: list('schools'), jobs: list('jobs'), papers: list('papers'), others: list('others'),
    essays: part === 'resume' ? [] : d.essays.filter((e) => e.text.trim()),
  };
}
