// 화면: 입력 ↔ 문서(doc) ↔ 미리보기 연결
import { formatBizNo, isBlank, lineAmount, localDate, nextNumber, toNumber, totals, validBizNo, won } from './calc.js';
import { loadFonts, renderDoc } from './render.js';
import { canShareFiles, isInApp, pdfBlob, pngBlob, safeName, savedPlace, saveFile, shareFile } from './output.js';
import { store } from './store.js';

const $ = (id) => document.getElementById(id);
const PAGE_TYPE = document.querySelector('.dt').dataset.type; // 이 페이지의 기본 문서 (quote | statement)
const TYPE_NAME = { quote: '견적서', statement: '거래명세서' };
const EMPTY_SUPPLIER = { name: '', ceo: '', bizNo: '', tel: '', addr: '', bizType: '', bizItem: '', bank: '' };
const clone = (value) => JSON.parse(JSON.stringify(value));
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const newItem = (extra = {}) => ({ id: newId(), name: '', spec: '', qty: '1', unit: '', price: '', note: '', date: '', discount: false, ...extra });

function blankDoc(type = PAGE_TYPE) {
  const date = localDate();
  return {
    id: newId(), type, date, no: nextNumber(date, store.docs()), validDays: '14', vat: 'add',
    client: { name: '', person: '', tel: '', bizNo: '', addr: '' },
    supplier: { ...EMPTY_SUPPLIER, ...store.profile() },
    items: [newItem()], delivery: '', payment: '', memo: '', prevDue: '', paid: '', twoCopies: false,
  };
}

/** 처음 온 사람에게 미리보기로만 보여 주는 예시 (입력칸·저장에는 안 들어감) */
const sampleDoc = (type) => ({
  ...blankDoc(type), delivery: '발주 후 7일', payment: '납품 후 7일 안에 계좌이체', memo: '배송비는 견적 금액에 포함돼 있어요.',
  client: { name: '예시상사', person: '김담당 과장', tel: '02-555-0100', bizNo: '', addr: '' },
  supplier: { name: '우리가게', ceo: '홍길동', bizNo: '000-00-00000', tel: '02-555-0199', addr: '서울시 예시구 예시로 1', bizType: '제조', bizItem: '인쇄물', bank: '예시은행 000-000-000000 홍길동' },
  items: [
    newItem({ name: '명함 (양면, 코팅)', spec: '90×50', qty: '5', unit: '통', price: '18,000' }),
    newItem({ name: '현수막', spec: '5×0.9m', qty: '2', unit: '장', price: '45,000' }),
    newItem({ name: '첫 주문 할인', price: '10,000', discount: true }),
  ],
});

let doc = null;
let showSample = false; // 처음 왔고 아직 아무것도 안 적음
let stampImage = null;

/* ---------- 알림 ---------- */
let toastTimer = 0;
/** button: 알림 옆 단추 {label, run} */
function toast(message, button) {
  const box = $('toast');
  const [text, side] = box.children;
  text.textContent = message;
  side.hidden = !button;
  side.textContent = button?.label ?? '';
  side.onclick = () => { box.hidden = true; button.run(); };
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, button ? 8000 : 3500);
}
const undoWith = (run) => ({ label: '되돌리기', run });

/* ---------- 입력칸 ---------- */
const getPath = (path) => path.split('.').reduce((o, k) => o?.[k], doc);
function setPath(path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  keys.reduce((o, k) => o[k], doc)[last] = value;
}
const FORMAT = { biz: formatBizNo, money: (v) => (String(v).trim() ? toNumber(v).toLocaleString('ko-KR', { maximumFractionDigits: 2 }) : '') };

function checkBizNo(input) {
  const digits = input.value.replace(/\D/g, '').length;
  input.parentElement.querySelector('.dt-warn').hidden = digits === 0 || (digits < 10 && document.activeElement === input) || validBizNo(input.value);
}

const countDocs = () => { $('docCount').textContent = store.docs().length || ''; };

/** 접힌 칸: 적은 내용이 있으면 그것을, 없으면 무엇을 적는 칸인지 보여 줌 */
function drawFolds() {
  document.querySelectorAll('.dt-fold').forEach((fold) => {
    const hint = fold.querySelector('[data-hint]');
    const filled = [...fold.querySelectorAll('input:not([type=file]),textarea')].filter((el) => !el.closest('[hidden]') && el.id !== 'docNo' && el.value.trim());
    hint.textContent = filled.map((el) => (el.id === 'validDays' ? `${el.value}일 동안 유효` : el.value.trim())).join(', ') || hint.dataset.hint;
    fold.classList.toggle('is-filled', !!filled.length);
  });
}

function fillForm() {
  document.querySelectorAll('[data-bind]').forEach((el) => {
    const value = getPath(el.dataset.bind);
    if (el.type === 'checkbox') el.checked = !!value; else el.value = value ?? '';
    if (el.dataset.format === 'biz') checkBizNo(el);
  });
  document.querySelectorAll('[name=type]').forEach((el) => { el.checked = el.value === doc.type; });
  document.querySelectorAll('[name=vat]').forEach((el) => { el.checked = el.value === doc.vat; });
  document.querySelectorAll('[data-only]').forEach((el) => { el.hidden = el.dataset.only !== doc.type; });
  $('dateLabel').textContent = doc.type === 'quote' ? '견적일' : '거래일';
  $('toStatement').hidden = doc.type !== 'quote';
  $('stampClear').hidden = !stampImage;
  $('newDoc').hidden = showSample;
  countDocs();
  $('clientList').replaceChildren(...store.clients().map((c) => new Option(c.person || '', c.name)));
  drawItems();
}

/* ---------- 품목 ---------- */
const ITEM_FIELDS = [['name', '품목', 'dt-wide'], ['qty', '수량', '', 'decimal'], ['price', '단가', 'dt-rest', 'decimal']];
const ITEM_MORE = [['spec', '규격', ''], ['unit', '단위', ''], ['note', '비고', ''], ['date', '거래한 날 (비우면 거래일)', 'dt-wide']]; // 접어 두는 칸

function itemRow(item) {
  const row = document.createElement('div');
  row.className = `dt-item${item.discount ? ' dt-discount' : ''}`;
  const amount = document.createElement('output');
  const drawAmount = () => { amount.textContent = `${doc.vat === 'add' ? '부가세 더해 ' : ''}${won(lineAmount(item, doc.vat).total)}원`; };
  drawAmount();
  const isShown = ([key]) => !(item.discount && ['spec', 'qty', 'unit'].includes(key)) && !(key === 'date' && doc.type !== 'statement');
  const field = ([key, label, cls, mode]) => {
    const wrap = document.createElement('label');
    wrap.className = cls;
    wrap.textContent = item.discount ? { name: '할인 이름', price: '할인 금액' }[key] ?? label : label;
    const input = document.createElement('input');
    Object.assign(input, { id: `${key}-${item.id}`, type: key === 'date' ? 'date' : 'text', value: item[key] ?? '', autocomplete: 'off' });
    if (mode) input.inputMode = mode;
    input.addEventListener('input', () => { item[key] = input.value; drawAmount(); edited(); });
    if (mode) input.addEventListener('focus', () => input.select()); // 미리 든 1 뒤에 10 을 쳐서 110 이 되지 않게
    if (key === 'price') input.addEventListener('blur', () => { input.value = FORMAT.money(input.value); item.price = input.value; });
    wrap.append(input);
    return wrap;
  };
  const extra = ITEM_MORE.filter(isShown);
  const more = document.createElement('details');
  more.className = 'dt-fold dt-wide';
  more.innerHTML = '<summary><b>더 적기</b><span></span></summary><div class="dt-item-more"></div>';
  more.querySelector('span').dataset.hint = extra.map(([key, label]) => (key === 'date' ? '날짜' : label)).join(', ');
  more.lastElementChild.append(...extra.map(field));
  const remove = document.createElement('button');
  Object.assign(remove, { type: 'button', className: 'dt-remove', textContent: '지우기' });
  remove.setAttribute('aria-label', `${item.name || '빈 품목'} 지우기`);
  remove.addEventListener('click', () => removeItem(item));
  row.append(...ITEM_FIELDS.filter(isShown).map(field), more, amount, remove);
  return row;
}

function drawItems() { $('items').replaceChildren(...doc.items.map(itemRow)); }

function addItem(extra) {
  const item = newItem(extra);
  doc.items.push(item);
  drawItems();
  changed();
  $(`${extra?.discount ? 'price' : 'name'}-${item.id}`).focus();
}

function removeItem(item) {
  const at = doc.items.indexOf(item);
  const target = doc;
  doc.items.splice(at, 1);
  if (!doc.items.length) doc.items.push(newItem());
  drawItems();
  changed();
  toast('품목을 지웠어요', undoWith(() => {
    if (doc !== target) return;
    doc.items.splice(at, 0, item);
    drawItems();
    changed();
  }));
}

/* ---------- 합계·미리보기 ---------- */
let drawTimer = 0;
let drawRun = 0;
/** 사용자가 내용을 적음 → 예시를 걷고 내 문서를 보여 줌 */
function edited() {
  showSample = false;
  changed();
}

function changed() {
  const sum = totals(doc);
  $('sumSupply').textContent = `${won(sum.supply)}원`;
  $('sumTax').textContent = `${won(sum.tax)}원`;
  $('sumTotal').textContent = `${won(sum.total)}원`;
  $('barTotal').textContent = `${won(sum.total)}원`;
  $('dueBox').hidden = sum.due === null;
  $('sumDue').textContent = sum.due === null ? '' : `${won(sum.due)}원`;
  $('newDoc').hidden = showSample;
  drawFolds();
  if (!store.setDraft(PAGE_TYPE, doc)) $('storageNote').textContent = '이 브라우저에는 저장할 수 없어요. 창을 닫으면 내용이 사라지니 PDF로 저장해 두세요.';
  clearTimeout(drawTimer);
  drawTimer = setTimeout(draw, 150);
}

async function draw() {
  const run = ++drawRun;
  const shown = showSample ? sampleDoc(doc.type) : doc;
  await loadFonts(shown);
  if (run !== drawRun) return; // 그 사이 내용이 또 바뀜
  const canvases = renderDoc(shown, { scale: 2, stamp: stampImage });
  $('sampleNote').hidden = !showSample;
  canvases.forEach((c, i) => {
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', `${TYPE_NAME[doc.type]} ${i + 1}쪽, 합계 ${won(totals(shown).total)}원`);
  });
  $('pages').replaceChildren(...canvases);
}

/* ---------- 저장 ---------- */
function rememberDoc() {
  const saved = clone({ ...doc, savedAt: new Date().toISOString() });
  const ok = store.setDocs([saved, ...store.docs().filter((d) => d.id !== doc.id)]) && store.rememberClient({ ...doc.client });
  countDocs();
  return ok;
}

/** how: 'save'(기기에 저장) | 'share'(다른 앱으로 보내기) */
async function output(kind, how) {
  if (!doc.items.some((it) => !isBlank(it))) { toast('품목을 하나 이상 적어 주세요'); return; }
  const buttons = document.querySelectorAll('[data-save],[data-share]');
  buttons.forEach((b) => { b.disabled = true; });
  try {
    await loadFonts(doc);
    const pages = renderDoc(doc, { scale: 2.5, stamp: stampImage });
    const name = safeName(`${TYPE_NAME[doc.type]}_${doc.client.name || '거래처'}_${doc.no}`);
    const kept = rememberDoc();
    const file = [`${name}.${kind}`, await (kind === 'pdf' ? pdfBlob(pages) : pngBlob(pages))];
    if (how === 'share') {
      if (!await shareFile(...file)) return;
    } else saveFile(...file);
    const next = how === 'save' && canShareFiles() ? { label: '카톡으로 보내기', run: () => output(kind, 'share') } : undefined;
    if (kept) toast(`${how === 'share' ? '파일을 만들었어요' : `저장했어요. ${savedPlace()}`}${doc.supplier.name.trim() ? '' : '. 내 상호가 비어 있으니 확인해 주세요'}`, next); else toast('파일은 만들었지만 지난 문서에는 남기지 못했어요');
  } catch (e) { toast(e.message); } finally { buttons.forEach((b) => { b.disabled = false; }); }
}

/* ---------- 문서 바꾸기 ---------- */
function show(next) {
  doc = next;
  fillForm();
  changed();
}

function switchTo(next, message) {
  showSample = false;
  const before = doc;
  show(next);
  $('dt-form').scrollIntoView();
  toast(message, undoWith(() => show(before)));
}

/** 지난 문서로 새 문서: 날짜·번호·내 정보는 지금 것 */
function copyOf(source, type = source.type) {
  const fresh = blankDoc(type);
  const copy = clone(source);
  return { ...copy, id: fresh.id, type, date: fresh.date, no: fresh.no, supplier: store.profile() ? fresh.supplier : copy.supplier, items: copy.items.map((it) => ({ ...it, id: newId(), date: '' })) };
}

function drawDocs() {
  const words = $('docSearch').value.trim().toLowerCase();
  const found = store.docs().filter((d) => !words || [d.no, d.client.name, d.client.person, ...d.items.map((it) => it.name)].join(' ').toLowerCase().includes(words));
  const line = (cls, ...texts) => {
    const div = document.createElement('div');
    div.className = cls;
    div.append(...texts.map((t) => Object.assign(document.createElement('span'), { textContent: t })));
    return div;
  };
  const button = (text, onclick) => Object.assign(document.createElement('button'), { type: 'button', textContent: text, onclick });
  $('docList').replaceChildren(...found.slice(0, 100).map((d) => {
    const li = document.createElement('li');
    const buttons = document.createElement('div');
    buttons.className = 'dt-actions';
    const open = (next, message) => () => { $('docs').close(); switchTo(next(), message); };
    buttons.append(
      button('열기', open(() => clone(d), '지난 문서를 열었어요')),
      button('복사해서 쓰기', open(() => copyOf(d), '새 문서로 복사했어요')),
      button('지우기', () => {
        const before = store.docs();
        store.setDocs(before.filter((x) => x.id !== d.id));
        drawDocs();
        countDocs();
        $('docs').close();
        toast('지난 문서를 지웠어요', undoWith(() => { store.setDocs(before); countDocs(); }));
      }),
    );
    li.append(line('dt-line', d.client.name || '거래처 없음', `${won(totals(d).total)}원`), line('dt-note', `${TYPE_NAME[d.type] ?? ''} ${d.no} (${d.date})`), buttons);
    return li;
  }));
  if (!found.length) $('docList').append(Object.assign(document.createElement('li'), { className: 'dt-note', textContent: words ? '찾는 문서가 없어요' : 'PDF나 사진으로 저장한 문서가 여기에 쌓여요' }));
}

/* ---------- 도장 ---------- */
const loadImage = (src) => new Promise((ok, no) => {
  const img = new Image();
  img.onload = () => ok(img);
  img.onerror = () => no(new Error('사진을 열 수 없어요'));
  img.src = src;
});

/** 이 기기에 저장된 도장을 문서에 씀 */
async function loadStamp() {
  const stamp = store.stamp();
  if (stamp && !stampImage) stampImage = await loadImage(stamp).catch(() => null);
}

async function setStamp(file) {
  try {
    const url = URL.createObjectURL(file);
    const img = await loadImage(url).finally(() => URL.revokeObjectURL(url));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 240;
    const ratio = 240 / Math.max(img.width, img.height);
    const [w, h] = [img.width * ratio, img.height * ratio];
    canvas.getContext('2d').drawImage(img, (240 - w) / 2, (240 - h) / 2, w, h);
    const data = canvas.toDataURL('image/png');
    stampImage = await loadImage(data);
    if (!store.setStamp(data)) toast('도장은 이번에만 쓸 수 있어요 (저장 공간 없음)');
    $('stampClear').hidden = false;
    changed();
  } catch (e) { toast(e.message); }
}

/* ---------- 이벤트 ---------- */
document.querySelectorAll('[data-bind]').forEach((el) => {
  const path = el.dataset.bind;
  el.addEventListener('input', () => {
    setPath(path, el.type === 'checkbox' ? el.checked : el.value);
    if (path === 'date' && /^\d{8}-\d+$/.test(doc.no)) { doc.no = nextNumber(doc.date || localDate(), store.docs().filter((d) => d.id !== doc.id)); $('docNo').value = doc.no; }
    if (path === 'client.name') {
      const known = store.clients().find((c) => c.name === el.value);
      if (known) { doc.client = { ...doc.client, ...known }; fillForm(); }
    }
    if (path.startsWith('supplier.')) store.setProfile({ ...doc.supplier });
    if (el.dataset.format === 'biz') checkBizNo(el);
    edited();
  });
  if (el.dataset.format) {
    el.addEventListener('blur', () => {
      el.value = FORMAT[el.dataset.format](el.value);
      setPath(path, el.value);
      if (el.dataset.format === 'biz') checkBizNo(el);
      changed();
    });
  }
});
document.querySelectorAll('[name=type]').forEach((el) => el.addEventListener('change', () => { doc.type = el.value; fillForm(); changed(); }));
document.querySelectorAll('[name=vat]').forEach((el) => el.addEventListener('change', () => { doc.vat = el.value; drawItems(); changed(); }));
document.querySelectorAll('[data-save]').forEach((el) => el.addEventListener('click', () => output(el.dataset.save, 'save')));
document.querySelectorAll('[data-share]').forEach((el) => {
  el.hidden = !canShareFiles();
  el.addEventListener('click', () => output(el.dataset.share, 'share'));
});
$('addItem').addEventListener('click', () => addItem());
$('addDiscount').addEventListener('click', () => addItem({ name: '할인', discount: true }));
$('newDoc').addEventListener('click', () => switchTo(blankDoc(doc.type), '새 문서를 열었어요'));
$('toStatement').addEventListener('click', () => switchTo(copyOf(doc, 'statement'), '같은 내용으로 거래명세서를 만들었어요'));
let atPreview = false; // 휴대폰: 문서를 보는 중이면 같은 단추로 적던 곳에 돌아감
new IntersectionObserver(([e]) => { atPreview = e.isIntersecting; $('goPreview').textContent = atPreview ? '내용 고치기' : '문서 보기'; }, { rootMargin: '-50% 0px -50% 0px' }).observe($('dt-preview'));
$('goPreview').addEventListener('click', () => $(atPreview ? 'dt-form' : 'dt-preview').scrollIntoView());
$('stampFile').addEventListener('change', (e) => { if (e.target.files[0]) setStamp(e.target.files[0]); e.target.value = ''; });
$('stampClear').addEventListener('click', () => { stampImage = null; store.setStamp(null); $('stampClear').hidden = true; changed(); });
$('openDocs').addEventListener('click', () => { $('docSearch').value = ''; drawDocs(); $('docs').showModal(); });
$('closeDocs').addEventListener('click', () => $('docs').close());
$('docSearch').addEventListener('input', drawDocs);
$('backup').addEventListener('click', () => {
  try {
    saveFile(`견적서도구_백업_${localDate()}.json`, new Blob([JSON.stringify(store.backup())], { type: 'application/json' }));
    $('docs').close();
    toast('백업 파일을 저장했어요');
  } catch (e) { $('docs').close(); toast(e.message); }
});
$('restore').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let message;
  try { message = `문서 ${store.restore(JSON.parse(await file.text()))}개를 불러왔어요`; } catch (err) { message = err instanceof SyntaxError ? '백업 파일이 아니에요' : err.message; }
  $('docs').close();
  await loadStamp();
  if (!doc.supplier.name) doc.supplier = { ...doc.supplier, ...store.profile() }; // 새 기기에서 되돌리면 내 정보도 바로 채움
  fillForm();
  changed();
  toast(message);
});

/* ---------- 시작 ---------- */
async function start() {
  await loadStamp();
  const draft = store.draft(PAGE_TYPE);
  showSample = !store.docs().length && !store.profile() && (!draft || (!draft.client.name && draft.items.every(isBlank)));
  $('inAppNote').hidden = !isInApp();
  show(draft ?? blankDoc());
}
start();
