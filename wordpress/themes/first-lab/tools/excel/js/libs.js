// 엑셀 읽는 부품은 파일을 넣을 때 불러옴. 판을 올리면 여기 주소만 바꿈
import { cellOf } from './cells.js';
import { findHead } from './table.js';

const at = (path) => new URL(`../${path}`, import.meta.url).href;
const url = (path) => { const file = at(path); return import.meta.resolve?.(file) ?? file; };
let worker;
let queue = Promise.resolve();

function ask(message) {
  worker ??= new Worker(url('js/worker.js'), { type: 'module' });
  return new Promise((ok, no) => {
    const fail = (e) => { worker.terminate(); worker = null; console.warn(e); no(new Error('파일을 읽지 못했어요. 엑셀에서 열리는 파일인지 보고 다시 넣어 주세요')); };
    worker.onmessage = ({ data }) => (data.failed ? fail(data.failed) : ok(data.book));
    worker.onerror = (e) => fail(e.message);
    worker.postMessage(message);
  });
}

/** 파일 하나. askPassword(이름, 틀렸을 때 할 말) 을 주면 암호 걸린 파일도 열고, null 을 돌려주면 그 파일은 뺌(null)
 * → { name, kind, bytes, sheets: [{ name, hidden, grid, merges, empty, head }] } */
export async function openFile(file, askPassword) {
  const name = file.name.normalize('NFC'); // 맥에서 만든 파일은 한글이 풀려 있음
  const bytes = new Uint8Array(await file.arrayBuffer());
  const read = (password) => {
    const turn = queue.then(() => ask({ reader: at('vendor/sheetjs-0.20.3/xlsx.js'), opener: url('js/open.js'), unlocker: url('js/unlock.js'), bytes, name, password }));
    queue = turn.catch(() => {});
    return turn;
  };
  let book = await read();
  while (book.locked && book.can && !book.strange && askPassword) {
    const password = await askPassword(name, book.wrong ? '암호가 맞지 않아요' : '');
    if (password === null) return null;
    book = await read(password);
  }
  if (book.locked) throw new Error(`'${name}' 파일은 옛 방식의 암호라 여기서 풀지 못해요. 엑셀에서 암호를 지우고 저장한 뒤 넣어 주세요 (파일 > 정보 > 통합 문서 보호)`);
  if (book.damaged) throw new Error(`'${name}' 파일이 깨져서 열지 못했어요. 다시 받거나 엑셀에서 열어 저장한 뒤 넣어 주세요`);
  if (book.broken) throw new Error(`'${name}' 파일은 엑셀이나 CSV가 아니라서 뺐어요`);
  for (const sheet of book.sheets) {
    if (book.kind === 'csv' || book.kind === 'html') sheet.grid = sheet.grid.map((row) => row.map((c) => (c && typeof c === 'object' && 'text' in c ? cellOf(c.text) : c)));
    sheet.head = findHead(sheet);
  }
  const sheets = book.sheets.filter((s) => s.grid.length);
  if (!sheets.length) throw new Error(`'${name}' 파일에는 적힌 내용이 없어서 뺐어요`);
  return { name, kind: book.kind, bytes: book.bytes ?? bytes, sheets };
}
