// 악보 그림에서 코드 글자만 지우고 그 자리에 새 코드를 적음
import { blobs, inkOf, toGray } from '../../photo/js/image.js';

export const FONT = 'Arial, Helvetica, "Liberation Sans", sans-serif';
const CAP = 0.716; // Arial 큰 글자의 높이 (글자 크기의 몇 배)
const NARROW = 0.72; // 옆 코드에 닿을 때 이만큼까지 홀쭉하게
export const COLORS = { ink: '원래처럼', '#c8102e': '빨강', '#1746b8': '파랑' };
export const SIZES = [[1, '원래 크기'], [1.25, '크게'], [1.5, '아주 크게']];

const penOf = (canvas) => canvas.getContext('2d', { willReadFrequently: true });
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

/** 코드마다 새 글자를 적을 수 있는 자리: 오른쪽은 다음 코드 앞까지 */
function roomOf(chord, all, canvas) {
  const { x, y, w, h, tall } = chord;
  const same = all.filter((o) => o !== chord && Math.abs(o.mid - chord.mid) < tall * 1.2);
  const next = Math.min(canvas.width, ...same.filter((o) => o.x > x + 1).map((o) => o.x - tall * 0.3));
  const before = Math.max(0, ...same.filter((o) => o.x < x - 1).map((o) => o.x + o.w));
  const left = Math.round(Math.max(before, x - tall * 0.25));
  const right = Math.round(Math.max(x + w, Math.min(next, x + Math.max(w, tall * 7))));
  const top = Math.max(0, Math.round(Math.min(y, chord.mid - tall * 1.1) - tall * 0.25));
  const bottom = Math.min(canvas.height, Math.round(Math.max(y + h, chord.mid + tall * 0.8) + tall * 0.15));
  return { left, top, width: Math.max(1, Math.min(canvas.width, right + Math.round(tall * 0.25)) - left), height: Math.max(1, bottom - top) };
}

/** 그 자리의 원래 그림(was)과 코드 글자를 지운 그림(clean), 글자 색과 굵기 */
export function lift(canvas, chord, all) {
  const room = roomOf(chord, all, canvas);
  const { left, top, width, height } = room;
  const pen = penOf(canvas);
  const was = pen.getImageData(left, top, width, height);
  if (chord.isBlank) return { ...room, was, clean: was, color: '#111', weight: 0 }; // 코드가 없던 자리: 밑의 그림을 안 지움
  const { tall } = chord;
  // 잉크는 둘레까지 넓게 보고 가림 (그늘진 사진)
  const m = Math.round(tall);
  const [ox, oy] = [Math.max(0, left - m), Math.max(0, top - m)];
  const wide = pen.getImageData(ox, oy, Math.min(canvas.width, left + width + m) - ox, Math.min(canvas.height, top + height + m) - oy);
  const ink = inkOf(toGray(wide), Math.max(6, Math.round(tall * 1.1)));
  const box = { left: chord.x - ox - tall * 0.12, right: chord.x + chord.w - ox + tall * 0.12, top: chord.y - oy - tall * 0.12, bottom: chord.y + chord.h - oy + tall * 0.12 };
  const gone = new Uint8Array(wide.width * wide.height);
  let [sum, count, weight] = [[0, 0, 0], 0, 0]; // 색은 진한 점일수록 크게 침 (흐린 테두리 때문에 회색이 되지 않게)
  for (const b of blobs(ink, 2)) {
    const inside = b.left >= box.left - tall * 0.1 && b.right <= box.right + tall * 0.1 && b.top >= box.top - tall * 0.1 && b.bottom <= box.bottom + tall * 0.1;
    if (!inside) continue; // 음표 기둥이나 이음줄처럼 밖에서 들어온 것은 둠
    for (const i of b.pixels) { gone[i] = 1; if (wide.data[i * 4] + wide.data[i * 4 + 1] + wide.data[i * 4 + 2] < 600) { const w = (765 - wide.data[i * 4] - wide.data[i * 4 + 1] - wide.data[i * 4 + 2]) ** 4; for (let c = 0; c < 3; c += 1) sum[c] += wide.data[i * 4 + c] * w; count += 1; weight += w; } }
  }
  const clean = filled(wide, grown(gone, wide.width, wide.height, Math.max(2, Math.round(tall * 0.07))), ink.data, Math.max(3, Math.round(tall * 0.35)), { x: left - ox, y: top - oy, width, height });
  const color = count ? `rgb(${sum.map((v) => Math.round((v / weight) * 0.7)).join(',')})` : '#111';
  return { ...room, was, clean, color, weight: count / Math.max(1, chord.w * chord.h) };
}

/** 지울 점을 둘레로 조금 넓힘 (글자 가장자리의 흐린 테) */
function grown(mask, width, height, by) {
  let now = mask;
  for (let n = 0; n < by; n += 1) {
    const next = new Uint8Array(now);
    for (let y = 1; y < height - 1; y += 1) for (let x = 1, i = y * width + 1; x < width - 1; x += 1, i += 1) if (now[i - 1] || now[i + 1] || now[i - width] || now[i + width]) next[i] = 1;
    now = next;
  }
  return now;
}
/** 지울 점마다 가까운 바탕 점들의 평균으로 채움. part 만 돌려줌 */
function filled({ data, width, height }, gone, ink, reach, part) {
  const out = new ImageData(part.width, part.height);
  for (let y = 0; y < part.height; y += 1) for (let x = 0; x < part.width; x += 1) {
    const [px, py] = [x + part.x, y + part.y];
    const [i, o] = [py * width + px, (y * part.width + x) * 4];
    if (!gone[i]) { for (let c = 0; c < 4; c += 1) out.data[o + c] = data[i * 4 + c]; continue; }
    let [r, g, b, n] = [0, 0, 0, 0];
    for (let far = reach; !n && far < reach * 6; far *= 2) {
      const step = Math.max(1, Math.floor(far / 5));
      for (let v = Math.max(0, py - far); v <= Math.min(height - 1, py + far); v += step) for (let u = Math.max(0, px - far); u <= Math.min(width - 1, px + far); u += step) {
        const k = v * width + u;
        if (gone[k] || ink[k]) continue;
        r += data[k * 4]; g += data[k * 4 + 1]; b += data[k * 4 + 2]; n += 1;
      }
    }
    const spot = n ? [r / n, g / n, b / n] : [255, 255, 255];
    for (let c = 0; c < 3; c += 1) out.data[o + c] = spot[c];
    out.data[o + 3] = 255;
  }
  return out;
}

export const putBack = (canvas, { was, left, top }) => penOf(canvas).putImageData(was, left, top);
const TIGHT = 0.88; // 키운 글씨가 옆 코드에 닿으면, 이보다 홀쭉해지기 전에 그 줄 전체의 크기를 줄임
/** 코드들을 지우고 새로 적음. items: [{ chord, lifted, text }], look: { size, color } */
export function writeAll(canvas, items, look, isBold) {
  const pen = penOf(canvas);
  for (const { lifted } of items) pen.putImageData(lifted.clean, lifted.left, lifted.top); // 모두 지운 뒤에 적어야 옆 코드의 끝이 안 잘림
  const rows = [];
  for (const { chord, lifted, text } of items) {
    pen.font = `${isBold ? 700 : 400} ${(chord.tall / CAP) * look.size}px ${FONT}`;
    const one = { chord, lifted, text, font: pen.font, fit: (lifted.left + lifted.width - chord.x - chord.tall * 0.3) / pen.measureText(text).width };
    const row = rows.find(([first]) => Math.abs(first.chord.mid - chord.mid) < chord.tall * 1.2);
    if (row) row.push(one); else rows.push([one]);
  }
  for (const row of rows) {
    const scale = clamp(Math.min(...row.map(({ fit }) => fit)) / TIGHT, Math.min(1, 1 / look.size), 1);
    for (const { chord, lifted, text, font, fit } of row) {
      const squeeze = clamp(fit / scale, NARROW, 1);
      const smaller = Math.min(1, fit / scale / squeeze); // 홀쭉해도 넘치면 크기도 줄임
      pen.save();
      pen.font = font;
      pen.fillStyle = look.color === 'ink' ? lifted.color : look.color;
      pen.textBaseline = 'alphabetic';
      pen.translate(chord.x, chord.mid + chord.tall / 2); // 밑줄은 그대로 두고 위로 커짐
      pen.scale(scale * smaller * squeeze, scale * smaller);
      pen.fillText(text, 0, 0);
      pen.restore();
    }
  }
}
/** 원래 코드가 굵은 글씨였는지: 글자 자리에 찬 잉크로 짐작 */
export const looksBold = (lifted) => { const all = lifted.map((l) => l.weight).sort((a, b) => a - b); return (all[all.length >> 1] ?? 0) > 0.3; };
