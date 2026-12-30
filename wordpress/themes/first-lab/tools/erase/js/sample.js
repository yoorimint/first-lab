// 예시 사진: 모래밭에 놓인 표지판과 갈매기. 그려서 만듦 (남의 사진을 안 씀)
const [W, H] = [1200, 800];
function dice(seed) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }

export function samplePhoto() {
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const band = (y0, y1, ...colors) => { const g = ctx.createLinearGradient(0, y0, 0, y1); colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c)); ctx.fillStyle = g; ctx.fillRect(0, y0, W, y1 - y0); };
  const random = dice(11);
  band(0, 330, '#5fa8dc', '#a9d3ee', '#e6f1f4');
  ctx.filter = 'blur(14px)';
  ctx.fillStyle = 'rgb(255 255 255/.55)';
  for (let i = 0; i < 26; i += 1) { ctx.beginPath(); ctx.ellipse(random() * W, 40 + random() * 170, 60 + random() * 130, 12 + random() * 22, 0, 0, 7); ctx.fill(); }
  ctx.filter = 'none';
  band(330, 480, '#2c7f9c', '#3f9cb0', '#8cc7c6');
  for (let i = 0; i < 420; i += 1) { const y = 334 + random() ** 1.5 * 140; ctx.fillStyle = `rgb(255 255 255/${0.08 + random() * 0.2})`; ctx.fillRect(random() * W, y, 20 + (y - 330) * random(), 1 + (y - 330) / 90); }
  band(470, H, '#d9c49c', '#cfb484', '#b99a68');
  ctx.fillStyle = 'rgb(255 255 255/.75)';
  ctx.beginPath();
  for (let x = 0; x <= W; x += 10) ctx.lineTo(x, 470 + Math.sin(x / 90) * 8 + Math.sin(x / 31) * 3);
  for (let x = W; x >= 0; x -= 10) ctx.lineTo(x, 482 + Math.sin(x / 70) * 9);
  ctx.fill();
  for (let i = 0; i < 700; i += 1) { const y = 500 + random() * 300; ctx.fillStyle = random() > 0.5 ? 'rgb(120 90 50/.13)' : 'rgb(255 240 205/.2)'; ctx.beginPath(); ctx.ellipse(random() * W, y, 8 + (y - 480) / 8, 2 + (y - 480) / 60, 0, 0, 7); ctx.fill(); }
  sign(ctx);
  gull(ctx, 250, 130, 34);
  gull(ctx, 350, 175, 22);
  const image = ctx.getImageData(0, 0, W, H); // 사진 같은 잔결
  for (let i = 0; i < image.data.length; i += 4) { const much = i > 480 * W * 4 ? 26 : 8; const v = (random() - 0.5) * much; for (let c = 0; c < 3; c += 1) image.data[i + c] += v; }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
function sign(ctx) {
  ctx.fillStyle = 'rgb(70 50 25/.35)';
  ctx.beginPath();
  ctx.ellipse(885, 716, 120, 13, -0.06, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#6d4a2b';
  ctx.fillRect(800, 440, 16, 272);
  ctx.fillStyle = '#c9302c';
  ctx.fillRect(710, 420, 200, 130);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 6;
  ctx.strokeRect(720, 430, 180, 110);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 40px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('출입', 810, 480);
  ctx.fillText('금지', 810, 526);
}
function gull(ctx, x, y, r) {
  Object.assign(ctx, { strokeStyle: '#39424c', lineWidth: r / 6, lineCap: 'round' });
  ctx.beginPath();
  ctx.moveTo(x - r, y - r / 3);
  ctx.quadraticCurveTo(x - r / 2, y - r / 1.4, x, y);
  ctx.quadraticCurveTo(x + r / 2, y - r / 1.4, x + r, y - r / 3);
  ctx.stroke();
}
