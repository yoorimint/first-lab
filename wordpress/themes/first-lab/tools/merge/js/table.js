// 명단 표: 칸마다 고쳐 쓰고, 엑셀에서 복사한 것을 아무 칸에나 붙여 넣음
import { cellsOf, fromText, MOST_PEOPLE } from './list.js';

const SHOWN = 200; // 이보다 많은 줄은 화면에 안 늘어놓음 (만들 때는 모두 씀)
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };

/** 열의 너비: 가장 긴 글이 잘리지 않게 */
const widthOf = (texts) => Math.min(260, Math.max(84, ...texts.map((text) => [...text].reduce((n, ch) => n + (ch > '\u0fff' ? 16.5 : 9.5), 26))));

/** 예시가 든 칸은 누르면 모두 골라져, 바로 새로 쓸 수 있음 */
export function overwrite(el, isExample) {
  el.addEventListener('focus', () => { if (isExample()) setTimeout(() => el.setSelectionRange(0, el.value.length)); });
  return el;
}

/** list: { cols, rows } 를 그 자리에서 고침. changed(왜): 'cell' 칸 하나, 'name' 열 이름(옛 이름, 새 이름), 'all' 통째 */
export function setupTable(table, changed) {
  let list = { cols: [], rows: [] };
  let isExample = false; // 아직 안 고친 예시
  const draw = () => {
    const widths = list.cols.map((name, c) => widthOf([name, ...list.rows.slice(0, SHOWN).map((row) => row[c] ?? '')]));
    table.replaceChildren(
      make('thead', {}, make('tr', {}, ...list.cols.map((name, c) => make('th', { scope: 'col' }, field(name, `${c + 1}번째 열 이름`, (text) => { const old = list.cols[c]; list.cols[c] = text; changed('name', old, text); }, -1, c, widths[c]))), make('th'))),
      make('tbody', {}, ...list.rows.slice(0, SHOWN).map((row, r) => make('tr', {},
        ...list.cols.map((name, c) => make('td', {}, field(row[c] ?? '', `${r + 1}번째 줄 ${name}`, (text) => { clearExample(); row[c] = text; changed('cell'); }, r, c, widths[c]))),
        make('td', {}, make('button', { type: 'button', textContent: '빼기', ariaLabel: `${r + 1}번째 줄 빼기`, onclick: () => { list.rows.splice(r, 1); draw(); changed('all'); } })))),
      ...(list.rows.length > SHOWN ? [make('tr', {}, make('td', { colSpan: list.cols.length + 1, textContent: `아래로 ${list.rows.length - SHOWN}줄이 더 있어요. 문서는 모두 만들어요.` }))] : [])),
    );
  };
  /** 한 칸이라도 내 것을 적으면 나머지 예시는 비움: 예시 사람이 섞여 나가지 않게 */
  function clearExample() {
    if (!isExample) return;
    isExample = false;
    list.rows.forEach((row) => row.fill(''));
    table.querySelectorAll('tbody input').forEach((el) => { if (el !== document.activeElement) el.value = ''; });
  }
  function field(value, label, write, r, c, width) {
    const el = make('input', { type: 'text', value, ariaLabel: label, autocomplete: 'off', placeholder: r < 0 ? '열 이름' : '비어 있음' });
    overwrite(el, () => isExample && r >= 0);
    el.style.width = `${width}px`;
    el.addEventListener('input', () => { write(el.value.trim()); });
    el.addEventListener('paste', (e) => {
      const text = e.clipboardData.getData('text/plain');
      if (!/[\t\n]/.test(text.replace(/[\r\n]+$/, ''))) return; // 글 하나는 그 칸에
      e.preventDefault();
      if (r < 0 || list.rows.every((row) => row.every((cell) => !cell))) { set(fromText(text)); changed('all'); return; }
      clearExample();
      cellsOf(text).forEach((cells, i) => { list.rows[r + i] ??= list.cols.map(() => ''); cells.forEach((cell, k) => { if (c + k < list.cols.length) list.rows[r + i][c + k] = cell; }); });
      draw();
      changed('all');
    });
    return el;
  }
  const set = (next, asExample = false) => { isExample = asExample; list = { cols: [...next.cols], rows: next.rows.slice(0, MOST_PEOPLE).map((row) => next.cols.map((_, c) => row[c] ?? '')) }; draw(); };
  return {
    set,
    isExample: () => isExample,
    get: () => ({ cols: list.cols, rows: list.rows.filter((row) => row.some(Boolean)) }),
    addRow() { list.rows.push(list.cols.map(() => '')); draw(); table.querySelector('tbody tr:last-child input')?.focus(); },
    addCol(name) { list.cols.push(name); list.rows.forEach((row) => row.push('')); draw(); changed('all'); },
  };
}
