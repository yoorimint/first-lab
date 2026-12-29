// 노래 전체를 막대로: 어디서 부르는지 한눈에
const BARS = 300;

/** 막대마다 [목소리 크기, 반주 크기] 0~1 */
export function loudness({ left: song }, { left: voice }, bars = BARS) {
  const step = Math.max(1, Math.floor(song.length / bars));
  const out = Array.from({ length: bars }, (_, b) => {
    let [v, m] = [0, 0];
    for (let i = b * step; i < Math.min(song.length, (b + 1) * step); i += 8) { v += voice[i] ** 2; m += (song[i] - voice[i]) ** 2; }
    return [Math.sqrt((v * 8) / step), Math.sqrt((m * 8) / step)];
  });
  const top = Math.max(1e-6, ...out.map(([v, m]) => Math.hypot(v, m)));
  return out.map((pair) => pair.map((n) => n / top));
}

/** 목소리는 위, 반주는 아래. 안 들리는 쪽은 옅게 */
export function drawWave(canvas, bars, { voice, music }) {
  const { width, height } = canvas;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);
  const wide = width / bars.length;
  const middle = height / 2;
  bars.forEach(([v, m], i) => {
    ctx.globalAlpha = 0.2 + 0.8 * Math.min(1, voice);
    ctx.fillStyle = '#1746b8';
    ctx.fillRect(i * wide, middle - v * middle, wide - 1, v * middle);
    ctx.globalAlpha = 0.25 + 0.75 * music;
    ctx.fillStyle = '#8d99b0';
    ctx.fillRect(i * wide, middle, wide - 1, m * middle);
  });
  ctx.globalAlpha = 1;
}
