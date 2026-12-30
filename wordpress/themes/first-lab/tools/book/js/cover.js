// 표지 그리기. 서점이 바라는 크기(짧은 쪽 1600)로
const [W, H] = [1600, 2560];
export const LOOKS = [
  { name: '흰 종이', paper: '#f6f3ec', ink: '#1d1d1b', mark: '#a33327', kind: 'line' },
  { name: '남색', paper: '#17294d', ink: '#f4efe2', mark: '#d9b66a', kind: 'frame' },
  { name: '먹색', paper: '#232323', ink: '#f1f1ee', mark: '#8c8c86', kind: 'band' },
  { name: '풀색', paper: '#dfe7d5', ink: '#22371f', mark: '#6f8f5c', kind: 'moon' },
  { name: '벽돌색', paper: '#b5482f', ink: '#fff4e6', mark: '#f0c79a', kind: 'band' },
];
/** 아래쪽 글: 이름이 먼저, 펴낸곳은 늘 그 밑 (겹치지 않게 자리를 한 곳에서 정함) */
export const NAME = 84;
export const HOUSE = { size: 60, y: H - 270 };
export const nameY = (kind) => (kind === 'band' ? H * 0.7 + 90 : H - 430);
const SERIF = '"Nanum Myeongjo","Noto Serif KR","Batang","AppleMyungjo",serif';

/** 폭에 맞게 줄을 나눔: 낱말째, 너무 긴 낱말은 글자째 */
function wrap(ctx, text, width) {
  const out = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= width) { line = next; continue; }
    if (line) out.push(line);
    line = word;
    while (ctx.measureText(line).width > width) { let n = line.length - 1; while (n > 1 && ctx.measureText(line.slice(0, n)).width > width) n -= 1; out.push(line.slice(0, n)); line = line.slice(n); }
  }
  return line ? [...out, line] : out;
}

export async function drawCover({ title, author, publisher = '', look = 0, photo = null }, width = W) {
  const { paper, ink, mark, kind } = LOOKS[look] ?? LOOKS[0];
  const canvas = Object.assign(document.createElement('canvas'), { width, height: Math.round((width * H) / W) });
  const ctx = canvas.getContext('2d');
  ctx.scale(width / W, width / W);
  if (photo) {
    const part = Math.max(W / photo.width, H / photo.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(photo, (W - photo.width * part) / 2, (H - photo.height * part) / 2, photo.width * part, photo.height * part);
    return canvas;
  }
  const words = title || '제목 없음';
  await Promise.race([document.fonts?.load(`bold 100px ${SERIF}`, words + author).catch(() => {}), new Promise((ok) => { setTimeout(ok, 3000); })]);
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = ctx.strokeStyle = mark;
  if (kind === 'frame') { ctx.lineWidth = 6; ctx.strokeRect(90, 90, W - 180, H - 180); ctx.lineWidth = 2; ctx.strokeRect(116, 116, W - 232, H - 232); }
  if (kind === 'band') ctx.fillRect(0, H * 0.7, W, 18);
  if (kind === 'moon') { ctx.beginPath(); ctx.arc(W * 0.7, H * 0.68, 330, 0, 7); ctx.fill(); }
  if (kind === 'line') ctx.fillRect(200, 470, 14, 420);
  const left = kind === 'frame' ? W / 2 : kind === 'line' ? 270 : 180;
  const room = kind === 'frame' ? W - 420 : W - left - 180;
  ctx.textAlign = kind === 'frame' ? 'center' : 'left';
  ctx.textBaseline = 'top';
  let size = 210;
  let lines;
  do { size -= 10; ctx.font = `bold ${size}px ${SERIF}`; lines = wrap(ctx, words, room); } while (size > 70 && (lines.length * size * 1.3 > 1000 || lines.length > 5 || (lines.length > 1 && lines.at(-1).length === 1)));
  ctx.fillStyle = ink;
  lines.forEach((line, i) => ctx.fillText(line, left, 460 + i * size * 1.3));
  const oneLine = (text, most, y) => { let px = most; do { ctx.font = `${px}px ${SERIF}`; px -= 4; } while (px > 24 && ctx.measureText(text).width > room); ctx.fillText(text, left, y, room); };
  if (author) oneLine(author, NAME, nameY(kind));
  if (publisher) oneLine(publisher, HOUSE.size, HOUSE.y);
  return canvas;
}
