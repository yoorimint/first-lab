// 열린 문서에서 단어 찾기: 찾은 곳을 노랗게 칠하고 하나씩 넘겨 봄
import { findWord } from './model.js';

const $ = (id) => document.getElementById(id);
let hits = []; // [{ marks: [칠한 네모] }]
let at = -1;
let last = '';

export function clearFind() {
  for (const m of hits.flat()) m.remove();
  hits = [];
  at = -1;
  last = '';
  $('findNo').textContent = '';
}

function search(doc, word) {
  clearFind();
  last = word;
  for (const li of $('sheets').children) {
    const { width, height } = JSON.parse(doc.getPageInfo(li.page));
    for (const boxes of findWord(JSON.parse(doc.getPageTextLayout(li.page)).runs, word)) {
      hits.push(boxes.map((b) => {
        const mark = document.createElement('i');
        mark.className = 'hw-hit';
        Object.assign(mark.style, { left: `${(b.x / width) * 100}%`, top: `${(b.y / height) * 100}%`, width: `${(b.w / width) * 100}%`, height: `${(b.h / height) * 100}%` });
        li.firstChild.append(mark);
        return mark;
      }));
    }
  }
}

/** 같은 단어로 또 누르면 다음 곳으로 */
export function find(doc, word) {
  if (!word.trim()) { clearFind(); return; }
  if (word !== last) search(doc, word);
  if (!hits.length) { $('findNo').textContent = '이 문서에 없어요'; return; }
  hits[at]?.forEach((m) => m.classList.remove('is-now'));
  at = (at + 1) % hits.length;
  hits[at].forEach((m) => m.classList.add('is-now'));
  hits[at][0].scrollIntoView({ block: 'center' });
  $('findNo').textContent = `${hits.length}곳 중 ${at + 1}번째`;
  $('findGo').textContent = hits.length > 1 ? '다음' : '찾기';
}
