// 화면 조각 만들기: 단추, 고르는 칸, 켜고 끄는 칸 (무엇을 할지는 app.js)
import { same } from './table.js';

export const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
export const button = (text, onclick, className = '') => make('button', { type: 'button', textContent: text, onclick, className });

/** list: [[값, 보이는 말]] */
export function choice(label, list, value, onchange) {
  const select = make('select', { onchange: () => onchange(select.value) }, ...list.map(([v, text]) => make('option', { value: v, textContent: text })));
  select.value = String(value);
  return make('label', { className: 'pt-field' }, label, select);
}
export function tick(label, checked, onchange, note = '') {
  const input = make('input', { type: 'checkbox', checked, onchange: () => onchange(input.checked) });
  return make('label', { className: 'pt-choice' }, input, make('span', {}, label, ...(note ? [make('small', { textContent: note })] : [])));
}
export const radio = (name, label, list, value, onchange) => make('fieldset', {}, make('legend', { textContent: label }), ...list.map(([v, text]) => make('label', { className: 'pt-choice' }, make('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onchange(v) }), make('span', { textContent: text }))));
/** 열 이름을 눌러 여러 개 고르기 */
export const chips = (label, cols, on, onchange) => make('fieldset', { className: 'xl-chips' }, make('legend', { textContent: label }), make('div', {}, ...cols.map((c) => {
  const yes = on.some((x) => same(x) === same(c));
  const chip = button(c, () => onchange(yes ? on.filter((x) => same(x) !== same(c)) : [...on, c]));
  chip.setAttribute('aria-pressed', yes);
  return chip;
})));
export const head = (cols) => make('thead', {}, make('tr', {}, ...cols.map((c) => make('th', { textContent: c, scope: 'col' }))));
export const line = (cells) => make('tr', {}, ...cells.map((c) => make('td', c instanceof Node ? {} : { textContent: c }, ...(c instanceof Node ? [c] : []))));

const FOCUS = 'button,input,select,summary';
const called = (el) => [el.tagName, el.type, el.type === 'radio' ? el.value : '', el.getAttribute('aria-label') ?? (el.closest('label') ?? el).firstChild?.textContent ?? ''].join('|');
/** 다시 그려도 자판으로 있던 자리를 지킴. 그 자리가 없어졌으면 가까운 것 */
export function keepFocus(boxes, last, drawAll) {
  const el = document.activeElement;
  const box = boxes.find((b) => b.contains(el));
  const all = () => [...box.querySelectorAll(FOCUS)].filter((x) => !x.disabled);
  const [name, nth] = box ? [called(el), all().indexOf(el)] : [];
  drawAll();
  if (!box || el.isConnected) return;
  const now = all();
  (now.find((x) => called(x) === name) ?? now[Math.min(nth, now.length - 1)] ?? last).focus({ preventScroll: true });
}
