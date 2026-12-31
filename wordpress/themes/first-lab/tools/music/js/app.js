// 피아노 녹음 → 음 찾기 → 악보 화면(sheet.js)
import { busy, progress, toast } from '../../pdf/js/ui.js';
import { listener, sample } from './libs.js';
import { hear } from './listen.js';
import { setupMic } from './mic.js';
import { toNotes } from './notes.js';
import { canRecord } from './record.js';
import { openSheet, setupSheet } from './sheet.js';
import { LONGEST, readSound } from './sound.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');

async function take(file, name) {
  if (!file) return;
  let stopped = false;
  const heard = await busy('녹음을 읽는 중', async () => {
    const { sound, seconds } = await readSound(file);
    progress(0, '피아노 소리를 듣는 중\n(처음 한 번은 4MB를 받아요)');
    const run = await listener();
    const chances = await hear(sound, run, { progress: (r) => progress(r, `피아노 소리를 듣는 중 ${Math.round(r * 100)}%`), stopped: () => stopped });
    if (!chances) return null;
    const list = toNotes(chances).map((n, id) => ({ ...n, id }));
    if (list.length < 4) throw new Error('피아노 소리를 찾지 못했어요. 피아노 가까이에서 다시 녹음해 보세요');
    return { list, seconds };
  }, { stop: () => { stopped = true; $('busyText').textContent = '그만두는 중'; } });
  if (!heard) return;
  $('cut').hidden = heard.seconds <= LONGEST;
  $('cut').textContent = `전체 ${Math.floor(heard.seconds / 60)}분 ${Math.floor(heard.seconds % 60)}초 중 앞의 ${LONGEST / 60}분만 악보로 만들었어요. 뒤쪽은 곡마다 따로 녹음한 파일로 넣어 주세요.`;
  await openSheet({ list: heard.list, name, file });
}

/* ---------- 잇기 ---------- */
const nameOfFile = (file) => file.name.replace(/\.\w{1,5}$/, '');

setupSheet({ onOther: () => { if (canRecord()) { for (const id of ['work', 'bar']) $(id).hidden = true; $('start').hidden = false; root.scrollIntoView(); } else $('file').click(); } });
setupMic({ name: '내 연주', longest: LONGEST, onDone: (file) => take(file, '내 연주') });
$('pickFile').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async (e) => { const [file] = e.target.files; e.target.value = ''; if (file) await take(file, nameOfFile(file)); });
$('trySample').addEventListener('click', async () => { const file = await sample().catch((e) => { toast(e.message); return null; }); take(file, '엘리제를 위하여'); });
root.addEventListener('dragover', (e) => { e.preventDefault(); root.classList.add('is-over'); });
root.addEventListener('dragleave', () => root.classList.remove('is-over'));
root.addEventListener('drop', (e) => { e.preventDefault(); root.classList.remove('is-over'); const [file] = e.dataTransfer.files; if (file) take(file, nameOfFile(file)); });
root.classList.add('is-ready');
