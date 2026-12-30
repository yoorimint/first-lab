// 원래 소리와 내 목소리를 위아래로: 막대는 크기, 선은 높낮이. 두 줄의 가로 눈금(시간)은 같음
import { bars, melody, pitches } from './wave.js';

const ROW = 74; // 한 줄 높이
const LABEL = 20;
const ROWS = [{ name: '원래 소리 (막대는 크기, 선은 높낮이)', bar: '#b9c2d3', line: '#1b2c5a' }, { name: '내 목소리', bar: '#bfe0d4', line: '#0f7a5a' }];

export function draw(canvas, ...sounds) {
  const wide = canvas.clientWidth || 320;
  const high = (ROW + LABEL) * sounds.length;
  const scale = Math.min(3, window.devicePixelRatio || 1);
  Object.assign(canvas, { width: wide * scale, height: high * scale });
  canvas.style.height = `${high}px`;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  const longest = Math.max(...sounds.map(({ wave, rate }) => wave.length / rate));
  sounds.forEach(({ wave, rate }, row) => {
    const { name, bar, line } = ROWS[row];
    const top = row * (ROW + LABEL) + LABEL;
    const width = (wide * wave.length) / rate / longest;
    ctx.fillStyle = '#3d4657';
    ctx.font = '14px sans-serif';
    ctx.fillText(name, 2, top - 6);
    ctx.fillStyle = bar;
    const count = Math.max(4, Math.floor(width / 4));
    bars(wave, count).forEach((size, i) => { const tall = Math.max(2, size * (ROW - 4)); ctx.fillRect((i * width) / count, top + (ROW - tall) / 2, 2.6, tall); });
    ctx.strokeStyle = line;
    ctx.lineWidth = 2.6;
    ctx.lineJoin = ctx.lineCap = 'round';
    const tune = melody(pitches(wave, rate));
    ctx.beginPath();
    let on = false;
    tune.forEach((up, i) => {
      if (up === null) { on = false; return; }
      const [x, y] = [((i + 0.5) / tune.length) * width, top + ROW / 2 - (up / 8) * (ROW / 2 - 6)];
      if (on) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      on = true;
    });
    ctx.stroke();
  });
}
