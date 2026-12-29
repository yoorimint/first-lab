// 적는 칸들. 무엇을 어떤 차례로 묻는지는 여기만 고치면 됨
import { ESSAYS, ROWS, STATES, careerMonths, isBackward, isFilled, isOddRow, letters, spanText, tidyBirth, tidyMonth, tidyPhone } from './model.js';

const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids.filter(Boolean)); return el; };
const MONTH = { placeholder: '2019.03', inputMode: 'decimal', tidy: tidyMonth, short: true };

/** 묶음: [열쇠, 제목, 없을 때 하는 말, 한 줄에 묻는 칸] */
const GROUPS = [
  ['schools', '학력', '학력 더하기', [['from', '입학', MONTH], ['to', '졸업', MONTH], ['name', '학교', { placeholder: '한국대학교' }], ['major', '전공', { placeholder: '경영학과 (학점 3.8/4.5)' }], ['state', '구분', { options: STATES }]]],
  ['jobs', '경력', '경력 더하기', [['from', '들어간 달', MONTH], ['to', '나온 달', MONTH], ['now', '지금도 다녀요', { check: true }], ['name', '회사', { placeholder: '○○상사' }], ['role', '부서·직위', { placeholder: '영업팀 대리' }], ['work', '한 일', { long: true, placeholder: '거래처 30곳 관리, 매출 20% 늘림' }]]],
  ['papers', '자격증·어학', '자격증·어학 더하기', [['date', '취득한 달', MONTH], ['name', '이름', { placeholder: '컴퓨터활용능력 1급' }], ['by', '발급 기관·점수', { placeholder: '대한상공회의소' }]]],
  ['others', '교육·활동·수상', '교육·활동·수상 더하기', [['from', '시작', MONTH], ['to', '끝', MONTH], ['name', '이름', { placeholder: '○○ 봉사 활동' }], ['work', '내용', { long: true }]]],
];
const BASICS = [
  ['name', '이름', { placeholder: '홍길동', autocomplete: 'name' }], ['phone', '휴대폰', { placeholder: '010-1234-5678', inputMode: 'tel', tidy: tidyPhone, autocomplete: 'tel' }],
  ['email', '이메일', { placeholder: 'hong@example.com', inputMode: 'email', autocomplete: 'email' }], ['birth', '생년월일', { placeholder: '1995.03.02', inputMode: 'decimal', tidy: tidyBirth, autocomplete: 'bday' }],
  ['address', '주소', { placeholder: '서울 마포구', autocomplete: 'street-address' }], ['goal', '지원할 회사·분야', { placeholder: '○○전자 마케팅' }],
  ['army', '병역 (해당하면)', { placeholder: '육군 병장 만기 제대' }],
];

let nth = 0;
/** 칸 하나. 고칠 때마다 change() */
function field(row, key, label, { options, check, long, short, tidy, ...more } = {}, change) {
  const id = `rs-${nth++}`;
  if (check) return make('label', { className: 'pt-choice rs-check' }, make('input', { type: 'checkbox', name: key, checked: row[key], onchange: (e) => { row[key] = e.target.checked; change(); } }), make('span', { textContent: label }));
  const input = options ? make('select', {}, ...options.map((o) => make('option', { value: o, textContent: o, selected: o === row[key] }))) : make(long ? 'textarea' : 'input', { value: row[key], autocomplete: 'off', ...(long ? { rows: 3 } : { type: 'text' }), ...more });
  Object.assign(input, { id });
  input.dataset.key = key;
  input.addEventListener('input', () => { row[key] = input.value; change(); });
  if (tidy) input.addEventListener('change', () => { const nice = tidy(input.value); if (nice !== input.value) { input.value = row[key] = nice; change(); } });
  return make('label', { className: `pt-field${short ? ' is-short' : ''}${long ? ' is-long' : ''}`, htmlFor: id }, label, input);
}

/** open: 처음 펼칠 묶음, on: { change(), photo(), opened(펼친 묶음), gone(되돌리기) } */
export function drawForm(box, doc, open, on) {
  const parts = [];
  const blanks = {}; // 묶음마다 빈 줄 하나 놓기
  const first = (key) => { if (blanks[key] && !doc[key].length) blanks[key](); };
  /** 접히는 묶음. count() 가 제목 옆에 적을 말 */
  const part = (key, title, count, ...kids) => {
    const said = make('small');
    const next = make('button', { type: 'button', className: 'rs-next' });
    const el = make('details', { className: 'rs-part', open: key === open }, make('summary', {}, make('b', { textContent: title }), said), make('div', { className: 'rs-in' }, ...kids, next));
    el.dataset.part = key;
    el.addEventListener('toggle', () => { if (el.open) { on.opened(key); first(key); } });
    parts.push({ el, title, next, tell: () => { said.textContent = count(); } });
    return el;
  };
  const change = () => { for (const p of parts) p.tell(); on.change(); };

  /* 기본 */
  const face = make('button', { type: 'button', className: 'rs-face', onclick: () => on.photo() });
  const drop = make('button', { type: 'button', textContent: '사진 빼기', onclick: () => { doc.photo = ''; drawFace(); change(); face.focus(); } });
  function drawFace() { face.replaceChildren(doc.photo ? make('img', { src: doc.photo, alt: '넣은 증명사진' }) : make('span', { textContent: '증명사진 넣기' })); drop.hidden = !doc.photo; }
  drawFace();
  part('basic', '기본', () => (doc.name.trim() ? doc.name.trim() : ''), make('div', { className: 'rs-basic' }, make('div', { className: 'rs-photo' }, face, drop), make('div', { className: 'rs-fields' }, ...BASICS.map(([key, label, more]) => field(doc, key, label, more, change)))));

  /* 줄을 더해 가는 묶음 */
  for (const [key, title, add, cells] of GROUPS) {
    const list = make('div', { className: 'rs-list' });
    const turn = make('p', { className: 'pt-hint' });
    const addRow = (row, index) => {
      const warn = make('p', { className: 'rs-warn', role: 'status' });
      const check = () => {
        warn.textContent = isBackward(row) ? '끝난 달이 시작한 달보다 앞이에요' : isOddRow(row) ? '날짜를 다시 봐 주세요. 2019.03 처럼 적으면 돼요' : '';
        const to = card.querySelector('[data-key=to]');
        if (to && 'now' in row) { to.disabled = row.now; to.placeholder = row.now ? '현재' : MONTH.placeholder; if (row.now) to.value = row.to = ''; }
      };
      const card = make('fieldset', { className: 'rs-row' }, ...cells.map(([k, label, more]) => field(row, k, label, more, () => { check(); change(); })), warn, make('button', { type: 'button', className: 'rs-drop', textContent: '지우기', onclick: () => {
        const at = doc[key].indexOf(row);
        doc[key].splice(at, 1);
        card.remove();
        change();
        if (isFilled(row)) on.gone(() => { doc[key].splice(at, 0, row); addRow(row, at); change(); });
      } }));
      card.setAttribute('aria-label', title);
      check();
      if (index === undefined) list.append(card); else list.insertBefore(card, list.children[index] ?? null);
      return card;
    };
    doc[key].forEach((row) => addRow(row));
    blanks[key] = () => { const row = ROWS[key](); doc[key].push(row); return addRow(row); };
    const more = make('button', { type: 'button', className: 'rs-add', textContent: `+ ${add}`, onclick: () => { blanks[key]().querySelector('input').focus(); change(); } });
    part(key, title, () => { const n = doc[key].filter(isFilled).length; turn.textContent = n > 1 ? `종이에는 ${doc.order === 'new' ? '최근' : '옛'} 것부터 나와요. 맨 아래 '적는 차례'에서 바꿀 수 있어요.` : ''; const months = key === 'jobs' ? careerMonths(doc.jobs) : 0; return n ? `${n}개${months ? ` · 총 ${spanText(months)}` : ''}` : ''; }, list, turn, more);
  }

  part('about', '소개·기술', () => (doc.about.trim() ? '적음' : ''), field(doc, 'about', '한 줄 소개나 쓸 줄 아는 것 (안 적어도 돼요)', { long: true, placeholder: '운전면허 1종 보통, 엑셀·포토샵 가능' }, change));

  /* 자기소개서 */
  const essays = make('div', { className: 'rs-list' });
  const chips = make('div', { className: 'rs-chips' });
  const addEssay = (row, index) => {
    const count = make('p', { className: 'rs-count', role: 'status' });
    const tell = () => {
      const n = letters(row.text);
      const most = Number(row.limit);
      const over = most > 0 && n.all > most;
      count.classList.toggle('is-over', over);
      count.replaceChildren(make('b', { textContent: `공백 포함 ${n.all.toLocaleString()}자${most > 0 ? ` / ${most.toLocaleString()}자` : ''}` }), over ? `, ${(n.all - most).toLocaleString()}자 넘었어요` : '', ` · 공백 빼고 ${n.tight.toLocaleString()}자 · ${n.bytes.toLocaleString()}바이트`);
    };
    const grown = () => { tell(); change(); };
    const card = make('fieldset', { className: 'rs-row rs-essay' },
      field(row, 'ask', '문항', { placeholder: '지원 동기를 적어 주세요' }, change), field(row, 'limit', '글자 수 제한', { placeholder: '예: 1000', inputMode: 'numeric', short: true, tidy: (t) => t.replace(/\D/g, '') }, grown),
      field(row, 'text', '내용', { long: true }, grown), count,
      make('button', { type: 'button', className: 'rs-drop', textContent: '지우기', onclick: () => {
        const at = doc.essays.indexOf(row);
        doc.essays.splice(at, 1);
        card.remove(); drawChips(); change();
        if (row.text.trim()) on.gone(() => { doc.essays.splice(at, 0, row); addEssay(row, at); drawChips(); change(); });
      } }));
    card.setAttribute('aria-label', '자기소개서 문항');
    tell();
    if (index === undefined) essays.append(card); else essays.insertBefore(card, essays.children[index] ?? null);
    return card;
  };
  const more = (ask) => { const row = { ...ROWS.essays(), ask, limit: doc.essays.at(-1)?.limit ?? '' }; doc.essays.push(row); const card = addEssay(row); card.querySelector(ask ? 'textarea' : 'input').focus(); drawChips(); change(); };
  function drawChips() {
    const left = ESSAYS.filter((a) => !doc.essays.some((e) => e.ask === a));
    chips.replaceChildren(...left.map((a) => make('button', { type: 'button', textContent: `+ ${a}`, onclick: () => more(a) })), make('button', { type: 'button', textContent: '+ 문항 직접 적기', onclick: () => more('') }));
  }
  doc.essays.forEach((row) => addEssay(row));
  drawChips();
  part('essays', '자기소개서', () => { const n = doc.essays.filter((e) => e.text.trim()).length; return n ? `${n}문항` : ''; }, essays, make('p', { className: 'pt-hint', textContent: '쓸 문항을 고르세요. 문항 글은 회사에서 준 대로 고칠 수 있어요.' }), chips);

  const pick = (key, label, options) => make('fieldset', { className: 'rs-pick' }, make('legend', { textContent: label }), ...options.map(([value, text]) => make('button', { type: 'button', textContent: text, ariaPressed: String(doc[key] === value), onclick: (e) => { doc[key] = value; for (const b of e.target.parentElement.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === e.target)); change(); } })));
  part('rest', '적는 차례·서명', () => '',
    pick('order', '적는 차례', [['new', '최근 것부터'], ['old', '옛것부터']]),
    field(doc, 'sign', "맨 아래 '사실과 다름없음'과 오늘 날짜 넣기", { check: true }, change));

  /** 다음 묶음으로 */
  const show = (key) => { for (const p of parts) p.el.open = p.el.dataset.part === key; const el = parts.find((p) => p.el.dataset.part === key)?.el; el?.scrollIntoView({ block: 'start' }); el?.querySelector('summary').focus({ preventScroll: true }); };
  parts.forEach((p, i) => {
    const after = parts[i + 1];
    p.next.hidden = !after;
    if (after) Object.assign(p.next, { textContent: `다음: ${after.title}`, onclick: () => show(after.el.dataset.part) });
    p.tell();
  });
  box.replaceChildren(...parts.map((p) => p.el));
  return { drawFace, show };
}
