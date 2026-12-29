// 내 글씨로 쓴 글을 사진 한 장으로
const WIDE = 1080;
const PAD = 90;
const LINE = 1.5; // 줄 간격

export const PAPERS = {
  white: ['흰 종이', '#ffffff', '#1b1b1d'],
  note: ['줄 있는 공책', '#fffdf6', '#22356b'],
  navy: ['남색 종이에 흰 글씨', '#1d2f5f', '#ffffff'],
  clear: ['배경 없음, 검은 글씨', null, '#1b1b1d'],
  clearWhite: ['배경 없음, 흰 글씨', null, '#ffffff'],
};
const LONGEST = 12000; // 사진 한 장의 높이
export const SHAPES = { fit: ['글 길이에 맞게', 0], square: ['정사각형', 1080], story: ['스토리용 세로', 1920] };

/** 칸 너비에 맞춰 줄 나누기: 띄어쓰기에서, 한 낱말이 길면 글자에서 */
export function wrap(text, room, measure) {
  const out = [];
  for (const raw of text.split('\n')) {
    let line = '';
    for (const word of raw.match(/\S+\s*|\s+/g) ?? []) {
      if (line && measure((line + word).trimEnd()) > room) { out.push(line.trimEnd()); line = ''; }
      for (const ch of word) { if (line && measure(line + ch) > room && ch !== ' ') { out.push(line); line = ''; } line += ch; }
    }
    out.push(line.trimEnd());
  }
  return out;
}

/** 칸에 들어가는 가장 큰 글씨. 낱말이 잘리거나 넘치면 줄임. measure(글, 크기) → 너비. over: 가장 작게 해도 넘침 */
export function fit(text, wide, high, measure, [big, small] = [260, 44]) {
  for (let size = big; ; size -= 4) {
    const width = (t) => measure(t, size);
    const lines = wrap(text, wide, width);
    const whole = text.split(/\s+/).every((word) => width(word) <= wide);
    const over = lines.length * size * LINE > high;
    if (size <= small || (whole && !over)) return { size, lines, over };
  }
}

export function drawCard(text, family, paper, shape = 'fit') {
  const [, back, ink] = PAPERS[paper];
  const high = SHAPES[shape][1];
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = (size) => `${size}px "${family}", "IBM Plex Sans KR", sans-serif`;
  const measure = (t, size) => { ctx.font = font(size); return ctx.measureText(t).width; };
  const rows = text.trim().split('\n').length;
  const room = high ? high - PAD * 2 - (shape === 'story' ? 300 : 0) : Math.max(rows * 180, 900) * LINE; // 스토리는 위아래가 단추에 가림
  const { size, lines, over } = fit(text.trim(), WIDE - PAD * 2, room, measure, high ? [260, 32] : [text.length > 60 ? 84 : 180, 44]);
  const step = Math.round(size * LINE);
  if (high && over) throw new Error(`글이 길어서 ${SHAPES[shape][0]}에는 다 안 들어가요. 모양을 '${SHAPES.fit[0]}'로 고르거나 글을 줄여 주세요`);
  if (!high && lines.length * step + PAD * 2 > LONGEST) throw new Error('글이 너무 길어 사진 한 장에 안 들어가요. 나눠서 저장해 주세요');
  const block = Math.max(...lines.map((t) => measure(t, size)));
  const tight = !high && !back; // 얹어 쓸 글씨는 빈 곳을 잘라 냄
  canvas.width = tight ? Math.ceil(block + PAD) : WIDE;
  canvas.height = high || lines.length * step + (tight ? PAD : PAD * 2);
  if (back) { ctx.fillStyle = back; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  const top = (canvas.height - lines.length * step) / 2;
  lines.forEach((line, i) => {
    const y = top + step * i + step * 0.72;
    if (paper === 'note') { ctx.fillStyle = '#c9d6ea'; ctx.fillRect(PAD * 0.6, y + size * 0.24, WIDE - PAD * 1.2, 2); }
    const x = (canvas.width - (high ? measure(line, size) : block)) / 2;
    Object.assign(ctx, { font: font(size), fillStyle: ink, textBaseline: 'alphabetic' });
    ctx.fillText(line, x, y);
  });
  return new Promise((ok, no) => { canvas.toBlob((blob) => (blob ? ok(blob) : no(new Error('사진을 만들지 못했어요. 글을 줄여서 해 보세요'))), 'image/png'); });
}
