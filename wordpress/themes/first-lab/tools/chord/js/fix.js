// 코드 하나를 적거나 단추로 고르는 창. 악보에 적힌 이름(원래 키)으로 고침
import { toast } from '../../pdf/js/ui.js';
import { nowOf } from './song.js';
import { nameOf, parse, plain } from './theory.js';

const $ = (id) => document.getElementById(id);
const make = (textContent, onclick, isOn) => { const b = Object.assign(document.createElement('button'), { type: 'button', textContent, onclick }); b.setAttribute('aria-pressed', isOn); return b; };
const ROOTS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const TAILS = ['', 'm', '7', 'm7', 'maj7', 'sus4', '7sus4', '2', 'add9', '6', '9', 'dim', 'm7b5', 'aug'];
const SIGNS = [['', '없음'], ['#', '# 올림'], ['b', 'b 내림']];

export function fixerOn() {
  let [chord, song, done] = [null, null, () => {}];
  const read = () => parse($('fixText').value);
  const set = (text) => { $('fixText').value = text; draw(); };
  /** 지금 적힌 것에서 한 부분만 바꿈 */
  function change({ root, sign, tail, low }) {
    const now = read() ?? { root: { letter: 'C', sharp: 0 }, tail: '', bass: null };
    const name = nameOf(now.root);
    const bass = low === undefined ? (now.bass ? nameOf(now.bass) : '') : low;
    set(`${root ?? name[0]}${sign ?? (root ? '' : name.slice(1))}${tail ?? now.tail}${bass ? `/${bass}` : ''}`);
  }
  function draw() {
    const now = read();
    const name = now ? nameOf(now.root) : '';
    const bass = now?.bass ? nameOf(now.bass) : '';
    $('fixRoots').replaceChildren(...ROOTS.map((r) => make(r, () => change({ root: r }), name[0] === r)));
    $('fixSigns').replaceChildren(...SIGNS.map(([s, text]) => make(text, () => change({ sign: s }), Boolean(now) && name.slice(1) === s)));
    $('fixTails').replaceChildren(...TAILS.map((t) => make(t || '장조', () => change({ tail: t }), now?.tail === t)));
    const lows = now ? ['', ...ROOTS.flatMap((r) => [r, ...('CDFGA'.includes(r) ? [`${r}#`] : []), ...('DEGAB'.includes(r) ? [`${r}b`] : [])])] : [''];
    $('fixLows').replaceChildren(...lows.map((l) => make(l ? `/${l}` : '낮은음 없음', () => change({ low: l }), bass === l)));
    const shown = now && song ? nowOf(song, { ...chord, text: $('fixText').value.trim() }) : '';
    $('fixNow').textContent = !$('fixText').value.trim() ? '직접 적거나 아래에서 골라 주세요' : !now ? '코드로 읽을 수 없어요. F#m7, C/E 처럼 적어 주세요' : shown !== plain($('fixText').value) ? `바꾼 악보에는 ${shown} 로 적혀요` : '';
  }
  const go = () => { if (!read()) { toast('F#m7, C/E 처럼 적어 주세요'); $('fixText').focus(); return; } $('fix').close(); done(plain($('fixText').value)); };
  $('fixText').addEventListener('input', draw);
  $('fixText').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(); } });
  $('fixGo').addEventListener('click', go);
  $('fixCancel').addEventListener('click', () => $('fix').close());
  $('fixDrop').addEventListener('click', () => set(''));
  return {
    open(task, run) {
      ({ chord, song } = task);
      done = run;
      $('fixTitle').textContent = task.title;
      $('fixText').value = chord.text;
      $('fixWas').hidden = song.kind !== 'sheet';
      if (song.kind === 'sheet') task.show($('fixWas'));
      draw();
      $('fix').showModal();
      $('fixLows').scrollLeft = $('fixTails').scrollLeft = 0;
      if (!matchMedia('(pointer:coarse)').matches) $('fixText').select();
    },
  };
}
