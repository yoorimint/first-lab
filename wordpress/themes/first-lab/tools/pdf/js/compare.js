// 두 파일을 쪽끼리 겹쳐 달라진 곳을 빨갛게
import { now, sources } from './state.js';
import { renderPage } from './view.js';

const $ = (id) => document.getElementById(id);
const MOST_PIXELS = 16e6; // 아이폰이 그릴 수 있는 그림 크기
let at = 0;
let pair;

/** 두 그림에서 다른 점을 빨갛게 칠함. 글자 가장자리의 미세한 차이는 무시. 다른 곳 비율을 돌려줌 */
export function paintDiff(a, b, out) {
  let changed = 0;
  for (let i = 0; i < a.length; i += 4) {
    const [x, y] = [a[i] + a[i + 1] + a[i + 2], b[i] + b[i + 1] + b[i + 2]];
    const diff = Math.abs(x - y) > 150;
    const soft = 255 - (255 - Math.min(x, y) / 3) * 0.35;
    if (diff) changed++;
    out[i] = diff ? 220 : soft;
    out[i + 1] = out[i + 2] = diff ? 30 : soft;
    out[i + 3] = 255;
  }
  return changed / (a.length / 4);
}

async function pixels(page, w, h) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [w, h];
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  if (page) {
    const full = await renderPage(sources.get(page.src), page, { width: w, marks: page.marks });
    ctx.drawImage(full, 0, 0);
  }
  return ctx.getImageData(0, 0, w, h).data;
}

async function show(i) {
  at = i;
  const total = Math.max(pair[0].length, pair[1].length);
  const width = Math.min(1200, $('cmpView').parentElement.clientWidth * 2);
  const both = [];
  for (const { [i]: page } of pair) if (page) both.push(await renderPage(sources.get(page.src), page, { width }));
  const view = $('cmpView');
  const height = Math.max(...both.map((c) => c.height)); // 한쪽이 더 길어도 끝까지 보이게
  [view.width, view.height] = [both[0].width, Math.min(height, Math.floor(MOST_PIXELS / both[0].width))];
  const ctx = view.getContext('2d');
  const out = ctx.createImageData(view.width, view.height);
  const ratio = paintDiff(await pixels(pair[0][i], view.width, view.height), await pixels(pair[1][i], view.width, view.height), out.data);
  ctx.putImageData(out, 0, 0);
  $('cmpNo').textContent = `${i + 1} / ${total}`;
  $('cmpPrev').disabled = i === 0;
  $('cmpNext').disabled = i === total - 1;
  $('cmpSay').textContent = !pair[0][i] || !pair[1][i] ? '이 쪽은 한 파일에만 있어요' : ratio < 0.00002 ? '이 쪽은 똑같아요' : '빨간 곳이 서로 달라요';
}

export async function openCompare() {
  if (now.files.length !== 2) throw new Error('비교할 PDF 두 개를 넣어 주세요');
  pair = now.files.map((f) => now.pages.filter((p) => p.file === f.id));
  $('cmpNames').textContent = now.files.map((f) => f.name).join('  ↔  ');
  $('compare').showModal();
  await show(0);
}

export function setupCompare() {
  $('cmpPrev').addEventListener('click', () => show(at - 1));
  $('cmpNext').addEventListener('click', () => show(at + 1));
  $('cmpClose').addEventListener('click', () => $('compare').close());
}
