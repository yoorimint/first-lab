// 예시 그림: 사진이 없어도 해 보게 여기서 그림 (딸기를 안은 고양이)
export function samplePicture() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 600, height: 600 });
  const ctx = canvas.getContext('2d');
  const round = (x, y, rx, ry, fill, turn = 0) => { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, turn, 0, 7); ctx.fillStyle = fill; ctx.fill(); };
  const shape = (fill, ...points) => { ctx.beginPath(); points.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y)); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); };
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 600, 600);
  const [dark, fur, cream, pink] = ['#3a2a26', '#f0a04b', '#fff1d6', '#f59aa8'];
  for (const s of [-1, 1]) { shape(dark, [300 + s * 205, 40], [300 + s * 215, 260], [300 + s * 60, 130]); shape(fur, [300 + s * 190, 75], [300 + s * 196, 235], [300 + s * 82, 138]); shape(pink, [300 + s * 175, 112], [300 + s * 178, 205], [300 + s * 112, 148]); }
  round(300, 270, 222, 180, dark);
  round(300, 270, 204, 162, fur);
  round(300, 330, 118, 92, cream);
  for (const x of [-60, 0, 60]) shape('#c9702a', [300 + x - 13, 112 + Math.abs(x) * 0.12], [300 + x + 13, 112 + Math.abs(x) * 0.12], [300 + x * 0.8, 186]);
  for (const s of [-1, 1]) { round(300 + s * 100, 262, 30, 38, dark); round(300 + s * 100 + 9, 248, 11, 13, '#ffffff'); round(300 + s * 150, 328, 26, 17, pink); }
  shape('#d9566b', [278, 302], [322, 302], [300, 326]);
  Object.assign(ctx, { strokeStyle: dark, lineWidth: 12, lineCap: 'round' });
  ctx.beginPath(); ctx.arc(278, 336, 22, 0.1, 2.9); ctx.stroke(); ctx.beginPath(); ctx.arc(322, 336, 22, 0.24, 3.04); ctx.stroke();
  shape('#a3172a', [185, 445], [300, 408], [415, 445], [385, 530], [300, 592], [215, 530]);
  shape('#e02b3c', [205, 452], [300, 424], [395, 452], [370, 522], [300, 572], [230, 522]);
  shape('#2f8f46', [205, 432], [255, 418], [300, 396], [345, 418], [395, 432], [345, 462], [300, 446], [255, 462]);
  for (const [x, y] of [[255, 490], [300, 480], [345, 490], [278, 525], [322, 525], [300, 556]]) round(x, y, 6, 9, '#ffe08a');
  for (const s of [-1, 1]) { round(300 + s * 128, 470, 46, 38, dark); round(300 + s * 128, 470, 32, 25, cream); }
  return canvas;
}
