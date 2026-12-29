// 내 글씨로 쓴 글을 사진 한 장으로
const WIDE = 1080;
const PAD = 90;

export const PAPERS = { white: ['흰 종이', '#ffffff', '#1b1b1d'], note: ['줄 있는 공책', '#fffdf6', '#22356b'], navy: ['남색 종이에 흰 글씨', '#1d2f5f', '#ffffff'], clear: ['배경 없음 (다른 사진 위에 얹기)', null, '#1b1b1d'] };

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

export function drawCard(text, family, paper) {
  const [, back, ink] = PAPERS[paper];
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const size = text.length > 160 ? 52 : text.length > 60 ? 66 : 84;
  const font = `${size}px "${family}", "IBM Plex Sans KR", sans-serif`;
  const step = Math.round(size * 1.5);
  ctx.font = font;
  const lines = wrap(text.trimEnd(), WIDE - PAD * 2, (t) => ctx.measureText(t).width);
  [canvas.width, canvas.height] = [WIDE, Math.min(12000, lines.length * step + PAD * 2)];
  if (back) { ctx.fillStyle = back; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  lines.forEach((line, i) => {
    const y = PAD + step * i + step * 0.72;
    if (paper === 'note') { ctx.fillStyle = '#c9d6ea'; ctx.fillRect(PAD * 0.6, y + size * 0.24, WIDE - PAD * 1.2, 2); }
    Object.assign(ctx, { font, fillStyle: ink, textBaseline: 'alphabetic' });
    ctx.fillText(line, PAD, y);
  });
  return new Promise((ok, no) => { canvas.toBlob((blob) => (blob ? ok(blob) : no(new Error('사진을 만들지 못했어요. 글을 줄여서 해 보세요'))), 'image/png'); });
}
