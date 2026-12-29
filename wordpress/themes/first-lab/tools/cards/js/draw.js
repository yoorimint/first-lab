// 한 장 그리기. 모양(LOOKS)마다 배경과 글 놓는 법만 다르고, 글 맞추기·사진·이름표는 같이 씀
import { fit, plain } from './text.js';

const FALLBACK = '"IBM Plex Sans KR", "Noto Sans KR", sans-serif';
export const FACES = {
  heavy: ['Black Han Sans', 400], gothic: ['Noto Sans KR', 900], text: ['IBM Plex Sans KR', 600], round: ['Jua', 400], poster: ['Do Hyeon', 400],
  serif: ['Nanum Myeongjo', 800], hand: ['Gaegu', 700],
};
const css = (face, size) => { const [family, weight] = FACES[face]; return `${weight} ${size}px "${family}", ${FALLBACK}`; };
/** 쓸 글꼴을 미리 받음 (못 받으면 기본 글씨로) */
export const readyFaces = (look, text) => Promise.all(Object.values(LOOKS[look].faces).map((face) => document.fonts.load(css(face, 40), text).catch(() => {})));

const widths = new Map(); // 글꼴마다 100px 일 때의 너비
const pen = globalThis.document ? document.createElement('canvas').getContext('2d') : null;
export const forgetWidths = () => widths.clear(); // 글꼴이 새로 왔을 때
function measurer(face) {
  return (text, size) => {
    const key = `${face} ${text}`;
    if (!widths.has(key)) { pen.font = css(face, 100); widths.set(key, pen.measureText(text).width); }
    return (widths.get(key) * size) / 100;
  };
}

/** 맞춘 글을 그림. top 은 글 덩이의 위. how: { align, ink, strong, edge, band, marker, shadow } */
function write(ctx, face, block, { x, top, width }, { align = 'left', ink, strong = ink, edge, band, strongBand, marker, shadow, leading = 1.25 }) {
  const measure = measurer(face);
  const { size, lines } = block;
  const step = size * leading;
  const space = measure(' ', size);
  const rows = lines.map((line, i) => {
    const long = line.reduce((n, w, k) => n + w.bits.reduce((m, b) => m + measure(b.text, size), 0) + (k ? space : 0), 0);
    let at = align === 'center' ? x + (width - long) / 2 : x;
    const from = at;
    const bits = line.flatMap((word, k) => { if (k) at += space; return word.bits.map((bit) => { const one = { ...bit, x: at, long: measure(bit.text, size) }; at += one.long; return one; }); });
    return { bits, from, long, y: top + step * (i + 0.5) };
  });
  ctx.save();
  Object.assign(ctx, { font: css(face, size), textAlign: 'left', textBaseline: 'middle', lineJoin: 'round' });
  if (band) for (const { from, long, y } of rows) if (long) { ctx.fillStyle = band; ctx.fillRect(from - size * 0.18, y - step * 0.5, long + size * 0.36, step + 1); }
  const groups = rows.flatMap(({ bits, y }) => bits.reduce((out, bit) => { const last = out.at(-1); if (last && last.strong === bit.strong) last.to = bit.x + bit.long; else out.push({ strong: bit.strong, x: bit.x, to: bit.x + bit.long, y }); return out; }, [])).filter((g) => g.strong);
  for (const g of groups) {
    if (strongBand) { ctx.fillStyle = strongBand; ctx.fillRect(g.x - size * 0.12, g.y - step * 0.5, g.to - g.x + size * 0.24, step + 1); }
    if (marker) { ctx.fillStyle = marker; ctx.fillRect(g.x - size * 0.08, g.y + size * 0.02, g.to - g.x + size * 0.16, size * 0.46); }
  }
  if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = size * 0.2; for (const { bits, y } of rows) for (const b of bits) ctx.strokeText(b.text, b.x, y); }
  if (shadow) Object.assign(ctx, { shadowColor: shadow, shadowBlur: size * 0.25, shadowOffsetY: size * 0.04 });
  for (const { bits, y } of rows) for (const b of bits) { ctx.fillStyle = b.strong ? strong : ink; ctx.fillText(b.text, b.x, y); }
  ctx.restore();
}

const MIDDLE = { x: 0.5, y: 0.5, zoom: 1 };
/** 상자를 꽉 채워 사진을 놓음. page.view: { x, y (0~1, 볼 가운데), zoom }. page.room 에 끌어 옮길 수 있는 폭을 적어 둠 */
function placePhoto(ctx, page, { x, y, width, height }) {
  const { photo, view = MIDDLE } = page;
  const scale = Math.max(width / photo.width, height / photo.height) * view.zoom;
  const [w, h] = [width / scale, height / scale];
  page.room = { x: width - photo.width * scale, y: height - photo.height * scale };
  ctx.drawImage(photo, (photo.width - w) * view.x, (photo.height - h) * view.y, w, h, x, y, width, height);
}
/** 오려 낸 사람을 상자 아래에 붙여 놓음. edge: 스티커처럼 두르는 테두리 색 */
function placePerson(ctx, page, { x, y, width, height }, { edge, size } = {}) {
  const { person, view = MIDDLE } = page;
  const scale = Math.min(width / person.width, height / person.height) * view.zoom;
  const [w, h] = [person.width * scale, person.height * scale];
  const [left, top] = [x + (width - w) / 2 + (view.x - 0.5) * width, y + height - h + (view.y - 0.5) * height];
  page.room = { x: width, y: height };
  if (edge) {
    const shape = Object.assign(document.createElement('canvas'), { width: Math.ceil(w), height: Math.ceil(h) });
    const s = shape.getContext('2d');
    s.drawImage(person, 0, 0, w, h);
    s.globalCompositeOperation = 'source-in';
    s.fillStyle = edge;
    s.fillRect(0, 0, w, h);
    const { cutOff = {} } = person; // 사진 끝에서 잘린 쪽에는 테두리를 두르지 않음 (반듯한 흰 줄이 생김)
    const beyond = (side) => (cutOff[side] ? 0 : size * 2);
    ctx.save();
    ctx.beginPath();
    ctx.rect(left - beyond('left'), top - beyond('top'), w + beyond('left') + beyond('right'), h + beyond('top') + beyond('bottom'));
    ctx.clip();
    for (let i = 0; i < 24; i += 1) ctx.drawImage(shape, left + Math.cos((i / 12) * Math.PI) * size, top + Math.sin((i / 12) * Math.PI) * size);
    ctx.restore();
  }
  ctx.drawImage(person, left, top, w, h);
}
/** 사진이든 오린 사람이든 상자에 */
const placeEither = (ctx, page, box) => (page.photo ? placePhoto : placePerson)(ctx, page, box);

const fill = ({ ctx, W, H }, color) => { ctx.fillStyle = color; ctx.fillRect(0, 0, W, H); };
/** 글이 놓이는 쪽을 어둡게 */
function shade({ ctx, W, H }, rgb, side) {
  const dark = { bottom: [[0.25, 0], [0.7, 0.72], [1, 0.92]], top: [[0, 0.92], [0.3, 0.72], [0.75, 0]], middle: [[0, 0.35], [0.3, 0.7], [0.7, 0.7], [1, 0.35]] }[side];
  const g = ctx.createLinearGradient(0, 0, 0, H);
  dark.forEach(([at, much]) => g.addColorStop(at, `rgba(${rgb},${much})`));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}
function roundBox(ctx, { x, y, width, height }, radius, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x, y, width, height, radius); ctx.fill(); }

/** 큰 글과 작은 글을 상자 안에 쌓음. sit: 'top'·'middle'·'bottom'. 쓴 자리를 돌려줌 */
function stack(p, box, { sit = 'top', title, body, gap = 0.5 }) {
  const { ctx, page, look, scale } = p;
  const [big, small] = [look.faces.title, look.faces.body];
  const lead = title.leading ?? 1.22;
  const share = page.body ? Math.min(0.75, Math.max(0.36, 0.62 - plain(page.body).length / 400) * Math.max(1, scale)) : 1; // 작은 글이 길면 큰 글이 자리를 내줌
  const head = page.title ? fit(page.title, { width: box.width, height: box.height * share, most: title.most * scale, least: p.u * 3, leading: lead }, measurer(big)) : { size: 0, lines: [], height: 0 };
  const space = page.body ? Math.max(head.size * gap, p.u * 2.4) : 0;
  const rest = page.body ? fit(page.body, { width: box.width, height: Math.max(p.u * 6, box.height - head.height - space), most: Math.min(body.most * scale, head.size * 0.72 || Infinity), least: p.u * 2.2, leading: 1.5 }, measurer(small)) : null;
  const all = head.height + (rest ? space + rest.height : 0);
  const top = box.y + { top: 0, middle: (box.height - all) / 2, bottom: box.height - all }[sit];
  write(ctx, big, head, { ...box, top }, { leading: lead, ...title });
  if (rest) write(ctx, small, rest, { ...box, top: top + head.height + space }, { leading: 1.5, ...body });
  return { top, height: all, head };
}

/** 글 자리와 사진 자리. 넓은 그림은 왼쪽·오른쪽, 긴 그림은 위·아래 */
function halves({ W, H, M, wide }, share = 0.52) {
  const foot = M * 0.6;
  return wide
    ? { text: { x: M, y: M, width: W * share - M * 1.5, height: H - M * 2 }, photo: { x: W * share, y: 0, width: W * (1 - share), height: H } }
    : { text: { x: M, y: M * 1.2, width: W - M * 2, height: H * share - M * 1.8 }, photo: { x: 0, y: H * share, width: W, height: H * (1 - share) }, foot };
}
const inside = ({ W, H, M }) => ({ x: M, y: M * 1.2, width: W - M * 2, height: H - M * 3.2 });
/** 사진 위에 얹는 글의 자리. style.place 로 위·가운데도 고름 */
function over({ W, H, M, wide, page, place, scale }) {
  const height = H * (!page.photo && (wide || !page.person) ? 0.94 : (wide ? 0.66 : 0.56) * Math.max(1, scale)) - M * 1.8; // 가릴 사진이 없으면 넓게
  const y = { top: M * 1.2, middle: (H - height) / 2, bottom: H - M * 1.8 - height }[place];
  return { x: M, y, width: (wide && page.person ? W * 0.6 : W) - M * 2, height, sit: place };
}

/** 사진이 있으면 꽉 채우고, 없으면 색. 사람만 오린 것은 오른쪽(넓은 그림)이나 아래에 */
function backdrop(p, color) {
  fill(p, color);
  const { ctx, W, H, page, wide, u } = p;
  if (page.photo) placePhoto(ctx, page, { x: 0, y: 0, width: W, height: H });
  if (page.person) placePerson(ctx, page, wide ? { x: W * 0.5, y: H * 0.04, width: W * 0.5, height: H * 0.96 } : { x: 0, y: H * 0.1, width: W, height: H * 0.9 }, { edge: '#fff', size: u * 0.9 });
}

/** 장 번호 (고른 사람만, 표지에는 없음) */
const number = ({ index, count }) => (count && index ? String(index) : '');

export const LOOKS = {
  bold: {
    name: '굵은 글씨', faces: { title: 'heavy', body: 'text' },
    colors: [{ back: '#1746b8', ink: '#fff', strong: '#ffe14d' }, { back: '#ffd84d', ink: '#17181c', strong: '#d02b1f' }, { back: '#17181c', ink: '#fff', strong: '#ff7a59' }, { back: '#0f6b4f', ink: '#fff', strong: '#ffe08a' }, { back: '#e4392b', ink: '#fff', strong: '#ffe14d' }],
    paint(p) {
      const { ctx, page, color, H, W, u, wide } = p;
      fill(p, color.back);
      const media = page.photo || page.person;
      const part = media ? halves(p) : { text: inside(p) };
      const n = number(p);
      if (n) { write(ctx, 'heavy', { size: u * 13, lines: [[{ bits: [{ text: n }] }]] }, { x: part.text.x, top: part.text.y, width: 0 }, { ink: color.strong, leading: 1 }); part.text.y += u * 15; part.text.height -= u * 15; }
      if (page.photo) placePhoto(ctx, page, part.photo);
      if (page.person) placePerson(ctx, page, wide ? { x: W * 0.5, y: H * 0.05, width: W * 0.5, height: H * 0.95 } : { ...part.photo, y: part.photo.y - H * 0.04, height: part.photo.height + H * 0.04 }, { edge: '#fff', size: u * 0.9 });
      stack(p, part.text, { sit: wide || !media ? 'middle' : 'top', title: { most: u * (p.index ? 13 : 19), ink: color.ink, strong: color.strong, leading: 1.18 }, body: { most: u * 7.4, ink: color.ink, strong: color.strong } });
    },
  },
  edge: {
    name: '테두리 글씨', over: true, faces: { title: 'heavy', body: 'gothic' },
    colors: [{ back: '#3a4a66', ink: '#fff', strong: '#ffe600', edge: '#000' }, { back: '#7a1f1a', ink: '#fff', strong: '#7dff6a', edge: '#000' }, { back: '#fff3c4', ink: '#e02020', strong: '#1746b8', edge: '#fff' }, { back: '#17181c', ink: '#ffe600', strong: '#ff5a4d', edge: '#000' }],
    paint(p) {
      const { u, color } = p;
      backdrop(p, color.back);
      const box = over(p);
      stack(p, box, { sit: box.sit, title: { most: u * 22, ink: color.ink, strong: color.strong, edge: color.edge, leading: 1.12 }, body: { most: u * 8, ink: color.ink, strong: color.strong, edge: color.edge }, gap: 0.2 });
    },
  },
  band: {
    name: '띠 글씨', over: true, faces: { title: 'gothic', body: 'gothic' },
    colors: [{ back: '#5b6b7f', ink: '#fff', band: '#111', strong: '#111', strongBand: '#ffe14d' }, { back: '#c9b79c', ink: '#111', band: '#fff', strong: '#fff', strongBand: '#e4392b' }, { back: '#4d7a68', ink: '#fff', band: '#0d4f3b', strong: '#0d4f3b', strongBand: '#fff' }, { back: '#8a97c9', ink: '#fff', band: '#1746b8', strong: '#1746b8', strongBand: '#ffe14d' }],
    paint(p) {
      const { u, color } = p;
      backdrop(p, color.back);
      const box = over(p);
      box.x += u * 2; box.width -= u * 4;
      stack(p, box, { sit: box.sit, title: { most: u * 14, leading: 1.36, ...color }, body: { most: u * 6.6, ...color }, gap: 0.4 });
    },
  },
  photo: {
    name: '사진 위 글', over: true, faces: { title: 'gothic', body: 'text' },
    colors: [{ back: '#40516b', shade: '10,14,22', ink: '#fff', strong: '#ffd84d' }, { back: '#5a3a32', shade: '30,12,8', ink: '#fff', strong: '#ffb199' }, { back: '#2f5d50', shade: '4,28,22', ink: '#fff', strong: '#b8f2d0' }],
    paint(p) {
      const { u, color } = p;
      backdrop(p, color.back);
      const box = over(p);
      shade(p, color.shade, box.sit);
      stack(p, box, { sit: box.sit, title: { most: u * 13, ink: color.ink, strong: color.strong }, body: { most: u * 6.6, ink: color.ink, strong: color.strong } });
    },
  },
  paper: {
    name: '종이', faces: { title: 'serif', body: 'serif' },
    colors: [{ back: '#f3ecdf', ink: '#2b2622', strong: '#a3341f', line: '#2b2622' }, { back: '#e9eee6', ink: '#1f3328', strong: '#0f6b4f', line: '#1f3328' }, { back: '#faf9f6', ink: '#17181c', strong: '#1746b8', line: '#17181c' }],
    paint(p) {
      const { ctx, page, color, u, W, H, M, wide } = p;
      fill(p, color.back);
      ctx.strokeStyle = color.line;
      ctx.lineWidth = Math.max(1, u * 0.25);
      ctx.strokeRect(M * 0.5, M * 0.5, W - M, H - M);
      const media = page.photo || page.person;
      const part = media ? halves(p, 0.5) : { text: { ...inside(p), y: M * 1.6, height: H - M * 4 } };
      if (media) {
        const frame = wide ? { x: W * 0.52, y: M, width: W * 0.48 - M, height: H - M * 2 } : { x: M, y: H * 0.5, width: W - M * 2, height: H * 0.5 - M * 2 };
        placeEither(ctx, page, frame);
        part.text.y += M * 0.3;
      }
      stack(p, part.text, { sit: 'middle', gap: 0.7, title: { most: u * (p.index ? 9.5 : 12), ink: color.ink, strong: color.strong, align: wide && media ? 'left' : 'center', leading: 1.4 }, body: { most: u * 6, ink: color.ink, strong: color.strong, align: wide && media ? 'left' : 'center' } });
    },
  },
  marker: {
    name: '형광펜', faces: { title: 'gothic', body: 'text' },
    colors: [{ back: '#fff', ink: '#17181c', marker: '#ffe14d' }, { back: '#fff', ink: '#17181c', marker: '#a8e6c1' }, { back: '#f4f6fb', ink: '#17181c', marker: '#ffb8c6' }, { back: '#17181c', ink: '#fff', marker: '#1f5fff' }],
    paint(p) {
      const { ctx, page, color, u, W, H, M, wide } = p;
      fill(p, color.back);
      const media = page.photo || page.person;
      const part = media ? halves(p) : { text: inside(p) };
      const n = number(p);
      if (n) { write(ctx, 'gothic', { size: u * 6, lines: [[{ bits: [{ text: n.padStart(2, '0') }] }]] }, { x: part.text.x, top: part.text.y, width: 0 }, { ink: color.ink, leading: 1 }); ctx.fillStyle = color.ink; ctx.fillRect(part.text.x, part.text.y + u * 7.5, u * 9, u * 0.6); part.text.y += u * 12; part.text.height -= u * 12; }
      if (media) { const frame = wide ? part.photo : { x: M, y: part.photo.y, width: W - M * 2, height: part.photo.height - M * 1.9 }; placeEither(ctx, page, frame); }
      stack(p, part.text, { sit: media && !wide ? 'top' : 'middle', title: { most: u * (p.index ? 9.5 : 13), ink: color.ink, marker: color.marker, leading: 1.32 }, body: { most: u * 6.8, ink: color.ink, marker: color.marker } });
    },
  },
  memo: {
    name: '메모지', faces: { title: 'hand', body: 'hand' },
    colors: [{ back: '#7fb7a3', paper: '#fffdf3', ink: '#2c2a26', strong: '#d6402b' }, { back: '#f2b8a0', paper: '#fff', ink: '#2c2a26', strong: '#1746b8' }, { back: '#b9c7e8', paper: '#fff8c9', ink: '#2c2a26', strong: '#c22f6f' }],
    paint(p) {
      const { ctx, page, color, u, W, H, M, wide, index } = p;
      fill(p, color.back);
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.rotate(((index % 2 ? 1 : -1) * Math.PI) / 220);
      ctx.translate(-W / 2, -H / 2);
      const note = { x: M * 0.8, y: M * 0.9, width: W - M * 1.6, height: H - M * 2.1 };
      ctx.fillStyle = 'rgb(0 0 0 / .14)';
      ctx.fillRect(note.x + u, note.y + u * 1.4, note.width, note.height);
      ctx.fillStyle = color.paper;
      ctx.fillRect(note.x, note.y, note.width, note.height);
      const media = page.photo || page.person;
      const text = { x: note.x + M * 0.8, y: note.y + M * 0.9, width: note.width - M * 1.6, height: note.height - M * 1.7 };
      if (media) {
        const frame = wide ? { x: note.x + note.width * 0.54, y: note.y + M * 0.6, width: note.width * 0.46 - M * 0.6, height: note.height - M * 1.2 } : { x: note.x + M * 0.6, y: note.y + note.height * 0.5, width: note.width - M * 1.2, height: note.height * 0.5 - M * 0.6 };
        placeEither(ctx, page, frame);
        if (wide) text.width = note.width * 0.54 - M * 1.4; else text.height = note.height * 0.5 - M * 1.4;
      }
      stack(p, text, { sit: 'middle', title: { most: u * (index ? 12 : 16), ink: color.ink, strong: color.strong, leading: 1.2 }, body: { most: u * 9, ink: color.ink, strong: color.strong } });
      ctx.fillStyle = 'rgb(255 255 255 / .55)';
      ctx.fillRect(W / 2 - u * 9, note.y - u * 2.4, u * 18, u * 5);
      ctx.restore();
    },
  },
  bubble: {
    name: '말풍선', faces: { title: 'round', body: 'round' },
    colors: [{ back: '#ffe9c7', paper: '#fff', ink: '#3a2f25', strong: '#e8590c' }, { back: '#d9ecff', paper: '#fff', ink: '#1c3350', strong: '#1f5fff' }, { back: '#e6dcfa', paper: '#fff', ink: '#33274d', strong: '#c22f6f' }],
    paint(p) {
      const { ctx, page, color, u, W, H, M, wide } = p;
      fill(p, color.back);
      const media = page.photo || page.person;
      const part = media ? halves(p, wide ? 0.58 : 0.54) : { text: inside(p) };
      const box = media ? { x: part.text.x, y: part.text.y, width: part.text.width, height: part.text.height } : { x: M, y: M * 1.2, width: W - M * 2, height: H - M * 4 };
      if (page.photo) { const f = wide ? { x: W * 0.62, y: M, width: W * 0.38 - M, height: H - M * 2 } : { x: M, y: H * 0.6, width: W - M * 2, height: H * 0.4 - M * 1.7 }; ctx.save(); ctx.beginPath(); ctx.roundRect(f.x, f.y, f.width, f.height, u * 4); ctx.clip(); placePhoto(ctx, page, f); ctx.restore(); }
      if (page.person) placePerson(ctx, page, wide ? { x: W * 0.55, y: H * 0.05, width: W * 0.45, height: H * 0.95 } : part.photo, { edge: '#fff', size: u * 0.9 });
      roundBox(ctx, box, u * 5, color.paper);
      ctx.beginPath();
      if (wide && media) { ctx.moveTo(box.x + box.width - 1, box.y + box.height * 0.55); ctx.lineTo(box.x + box.width + u * 6, box.y + box.height * 0.62); ctx.lineTo(box.x + box.width - 1, box.y + box.height * 0.7); } else { ctx.moveTo(box.x + box.width * 0.62, box.y + box.height - 1); ctx.lineTo(box.x + box.width * 0.7, box.y + box.height + u * 6); ctx.lineTo(box.x + box.width * 0.78, box.y + box.height - 1); }
      ctx.fill();
      stack(p, { x: box.x + M * 0.8, y: box.y + M * 0.7, width: box.width - M * 1.6, height: box.height - M * 1.4 }, { sit: 'middle', title: { most: u * (p.index ? 9.5 : 13), ink: color.ink, strong: color.strong, align: 'center', leading: 1.28 }, body: { most: u * 7, ink: color.ink, strong: color.strong, align: 'center' } });
    },
  },
};

/** page: { title, body, photo, person, view }. style: { look, color(번째), mark(이름표), size(글씨 배율), place, count(번호 넣기) }. at: { index } */
export function drawPage(canvas, page, { look: name, color: n = 0, mark = '', size = 1, place = 'bottom', count = false }, { index = 0 } = {}) {
  const look = LOOKS[name];
  const color = look.colors[n % look.colors.length];
  const { width: W, height: H } = canvas;
  const ctx = canvas.getContext('2d');
  const wide = W > H * 1.2;
  const u = Math.sqrt(W * H) / 100;
  const p = { ctx, W, H, u, M: Math.min(W, H) * 0.08, wide, page, look, color, index, count, place, scale: size };
  ctx.save();
  look.paint(p);
  ctx.restore();
  if (mark) {
    ctx.save();
    Object.assign(ctx, { font: css('text', u * 2.6), textBaseline: 'bottom', textAlign: 'right', fillStyle: look.markInk?.(color) ?? color.ink, globalAlpha: 0.85 });
    if (look.over) Object.assign(ctx, { shadowColor: 'rgba(0,0,0,.6)', shadowBlur: u, fillStyle: '#fff' });
    ctx.fillText(mark, W - p.M, H - p.M * 0.72);
    ctx.restore();
  }
}
