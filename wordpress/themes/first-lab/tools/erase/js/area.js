// 칠한 곳을 묶음으로 나누고, 묶음마다 모델에 보여 줄 네모를 정함. 화면 없이 검사할 수 있는 것만
const GRID = 240; // 칠한 곳을 이만한 칸으로 줄여서 이어진 것을 찾음

/** 이어진 덩어리들 → { ids: 점마다 묶음 번호(1부터), boxes: [{ x, y, w, h }] }. least: 이 크기 안에 드는 작은 덩어리들은 한 묶음으로 */
export function groupsOf(mask, width, height, least) {
  const step = Math.max(1, Math.ceil(Math.max(width, height) / GRID));
  const [w, h] = [Math.ceil(width / step), Math.ceil(height / step)];
  const cells = new Int32Array(w * h);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) if (mask[y * width + x]) cells[Math.floor(y / step) * w + Math.floor(x / step)] = -1;
  const lumps = [];
  for (let start = 0; start < cells.length; start += 1) {
    if (cells[start] !== -1) continue;
    const id = lumps.length + 1;
    const box = { x0: w, y0: h, x1: 0, y1: 0 };
    const stack = [start];
    cells[start] = id;
    while (stack.length) {
      const at = stack.pop();
      const [x, y] = [at % w, Math.floor(at / w)];
      Object.assign(box, { x0: Math.min(box.x0, x), y0: Math.min(box.y0, y), x1: Math.max(box.x1, x + 1), y1: Math.max(box.y1, y + 1) });
      for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j += 1) for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + 1); i += 1) if (cells[j * w + i] === -1) { cells[j * w + i] = id; stack.push(j * w + i); }
    }
    lumps.push({ ...box, ids: [id] });
  }
  const groups = join(lumps, least / step);
  const of = new Int32Array(lumps.length + 1);
  groups.forEach(({ ids }, i) => { for (const id of ids) of[id] = i + 1; });
  const ids = new Uint16Array(width * height);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) if (mask[y * width + x]) ids[y * width + x] = of[cells[Math.floor(y / step) * w + Math.floor(x / step)]];
  return { ids, boxes: groups.map(({ x0, y0, x1, y1 }) => ({ x: x0 * step, y: y0 * step, w: Math.min(width, x1 * step) - x0 * step, h: Math.min(height, y1 * step) - y0 * step })) };
}
const long = (b) => Math.max(b.x1 - b.x0, b.y1 - b.y0);
const both = (a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1), ids: [...a.ids, ...b.ids] });
/** 함께 지워도 네모가 별로 안 커지는 덩어리끼리 묶음 */
function join(lumps, least) {
  const list = [...lumps];
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      const one = both(list[i], list[j]);
      if (long(one) > Math.max(least, 1.4 * Math.max(long(list[i]), long(list[j])))) continue;
      list[i] = one;
      list.splice(j, 1);
      j = i; // 커졌으니 처음부터 다시 봄
    }
  }
  return list;
}

const AROUND = 2; // 지울 것의 몇 배를 보여 줄지
/** 묶음 하나를 가운데 두는 정사각형. 사진보다 크면 밖으로 나가고, 나간 데는 거울처럼 비춤 */
export function squareOf({ x, y, w, h }, width, height, least) {
  const need = Math.max(w, h);
  const side = Math.ceil(Math.max(Math.min(Math.max(need * AROUND, least), Math.max(width, height)), need * 1.15));
  const place = (from, size, all) => { const at = Math.round(from + size / 2 - side / 2); return side >= all ? Math.round((all - side) / 2) : Math.min(Math.max(at, 0), all - side); };
  return { x: place(x, w, width), y: place(y, h, height), side };
}

/** 점마다 둘레 r 안에 하나라도 있으면 1 */
export function grow(mask, side, r) {
  const pass = (from, stride, jump) => {
    const to = new Uint8Array(from.length);
    for (let line = 0; line < side; line += 1) {
      let last = -Infinity;
      for (let i = 0; i < side; i += 1) { if (from[line * jump + i * stride]) last = i; if (i - last <= r) to[line * jump + i * stride] = 1; }
      last = Infinity;
      for (let i = side - 1; i >= 0; i -= 1) { if (from[line * jump + i * stride]) last = i; if (last - i <= r) to[line * jump + i * stride] = 1; }
    }
    return to;
  };
  return pass(pass(mask, 1, side), side, 1);
}
