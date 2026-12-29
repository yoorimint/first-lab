// 엑셀·구글 시트에 붙이면 칸이 나뉘는 꼴로 복사
import { asNumber } from '../../pdf/js/text.js';
import { esc } from '../../pdf/js/office.js';

/** 칸은 탭, 줄은 줄바꿈으로 */
export const asTabs = (rows) => rows.map((r) => r.map((t) => (/[\t\n"]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t)).join('\t')).join('\n');

/** 표 꼴. 전화번호·날짜처럼 숫자로 시작하는 글은 엑셀이 바꾸지 못하게 '글자'로 표시 */
export const asTable = (rows) => {
  const cell = (t) => `<td${/^\d/.test(t) && asNumber(t) === null ? " style='mso-number-format:\"\\@\"'" : ''}>${esc(t).replaceAll('\n', '<br>')}</td>`;
  return `<meta charset="utf-8"><table>${rows.map((r) => `<tr>${r.map(cell).join('')}</tr>`).join('')}</table>`;
};

/** 복사했으면 true. 권한이 필요 없는 옛 방법을 먼저 쓰고, 안 되면 새 방법으로 */
export async function copyCells(rows) {
  const [text, table] = [asTabs(rows), asTable(rows)];
  let done = false;
  const fill = (e) => { e.preventDefault(); e.clipboardData.setData('text/plain', text); e.clipboardData.setData('text/html', table); done = true; };
  const box = Object.assign(document.createElement('textarea'), { value: text, readOnly: true }); // 고른 글이 있어야 복사가 되는 브라우저(아이폰)
  Object.assign(box.style, { position: 'fixed', top: '0', opacity: '0' });
  document.body.append(box);
  box.select();
  document.addEventListener('copy', fill, { once: true });
  try { document.execCommand('copy'); } catch { /* 아래 방법으로 */ }
  document.removeEventListener('copy', fill);
  box.remove();
  return done || !!(await navigator.clipboard?.writeText(text).then(() => true, () => false));
}
