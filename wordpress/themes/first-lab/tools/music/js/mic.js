// 마이크 녹음 창 (피아노 녹음 악보와 노래 악보 도구가 같이 씀)
import { toast } from '../../pdf/js/ui.js';
import { canRecord, record } from './record.js';

const $ = (id) => document.getElementById(id);
const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

/** name: 녹음 이름, longest: 가장 길게(초), onDone(녹음 파일) */
export function setupMic({ name, longest, onDone }) {
  let recording = null;
  const finish = async () => {
    const { stop } = recording;
    recording = null;
    $('mic').close();
    onDone(await stop());
  };
  $('openMic').hidden = !canRecord();
  $('openMic').addEventListener('click', async () => {
    try { recording = await record({ name }); } catch (e) { toast(e.message, false, 9000); return; }
    const began = performance.now();
    $('mic').showModal();
    const tick = () => {
      if (!recording) return;
      const sec = (performance.now() - began) / 1000;
      $('micTime').textContent = clock(sec);
      $('micLevel').style.transform = `scaleX(${recording.level()})`;
      if (sec >= longest) finish(); else requestAnimationFrame(tick);
    };
    tick();
  });
  $('micDone').addEventListener('click', finish);
  $('micCancel').addEventListener('click', () => $('mic').close());
  $('mic').addEventListener('close', () => { recording?.cancel(); recording = null; });
}
