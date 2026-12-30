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

const fontsFor = (text) => Promise.race([document.fonts?.load(`bold 100px ${SERIF}`, text).catch(() => {}), new Promise((ok) => { setTimeout(ok, 3000); })]);
/** 자리에 들어가는 가장 큰 글씨 */
function fit(ctx, text, room, { most, tall, rows }) {
  let size = most + 10;
  let lines;
  do { size -= 10; ctx.font = `bold ${size}px ${SERIF}`; lines = wrap(ctx, text, room); } while (size > 60 && (lines.length * size * 1.3 > tall || lines.length > rows || (lines.length > 1 && lines.at(-1).length === 1)));
  return { size, lines };
}
/** 한 줄. 길면 글씨를 줄여 다 넣음 */
function oneLine(ctx, text, most, x, y, room) {
  let size = most;
  do { ctx.font = `${size}px ${SERIF}`; size -= 4; } while (size > 24 && ctx.measureText(text).width > room);
  ctx.fillText(text, x, y, room);
}
/** 사진 표지. 사진은 자르지 않고, 남는 자리는 같은 사진을 크게 흐려 채움. words 가 있으면 아래에 제목·이름 자리를 둠 */
function onPhoto(ctx, photo, words) {
  const floor = words ? H * 0.72 : H; // 사진이 놓이는 높이
  const put = (part, top) => ctx.drawImage(photo, (W - photo.width * part) / 2, (top - photo.height * part) / 2, photo.width * part, photo.height * part);
  const ratio = photo.width / photo.height;
  ctx.fillStyle = '#f6f3ec';
  ctx.fillRect(0, 0, W, H);
  ctx.imageSmoothingQuality = 'high';
  const whole = Math.min(W / photo.width, floor / photo.height);
  if (Math.abs(ratio - W / floor) > 0.02) {
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, floor); ctx.clip();
    if ('filter' in ctx) ctx.filter = `blur(${60 * ctx.getTransform().a}px) brightness(0.8)`; else ctx.globalAlpha = 0.35;
    put(Math.max(W / photo.width, floor / photo.height) * 1.15, floor);
    ctx.restore();
  }
  put(whole, floor);
  if (!words) return;
  ctx.fillStyle = '#1d1d1b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const { size, lines } = fit(ctx, words.title || '제목 없음', W - 240, { most: 150, tall: 380, rows: 3 });
  lines.forEach((line, i) => ctx.fillText(line, W / 2, floor + 70 + i * size * 1.3));
  if (words.author) oneLine(ctx, words.author, 72, W / 2, H - (words.publisher ? 210 : 160), W - 240);
  if (words.publisher) oneLine(ctx, words.publisher, 50, W / 2, H - 100, W - 240);
}

export async function drawCover({ title, author, publisher = '', look = 0, photo = null, words: written = true }, width = W) {
  const { paper, ink, mark, kind } = LOOKS[look] ?? LOOKS[0];
  const canvas = Object.assign(document.createElement('canvas'), { width, height: Math.round((width * H) / W) });
  const ctx = canvas.getContext('2d');
  ctx.scale(width / W, width / W);
  if (photo) {
    await fontsFor(title + author + publisher);
    onPhoto(ctx, photo, written ? { title, author, publisher } : null);
    return canvas;
  }
  const words = title || '제목 없음';
  await fontsFor(words + author);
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
  const { size, lines } = fit(ctx, words, room, { most: 200, tall: 1000, rows: 5 });
  ctx.fillStyle = ink;
  lines.forEach((line, i) => ctx.fillText(line, left, 460 + i * size * 1.3));
  if (author) oneLine(ctx, author, NAME, left, nameY(kind), room);
  if (publisher) oneLine(ctx, publisher, HOUSE.size, left, HOUSE.y, room);
  return canvas;
}
