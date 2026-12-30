// 칠한 곳을 묶음으로 나누고, 묶음마다 모델에 보여 줄 네모를 정함. 화면 없이 검사할 수 있는 것만
const GRID = 240; // 칠한 곳을 이만한 칸으로 줄여서 이어진 것을 찾음

/** 이어진 덩어리들 → { ids: 점마다 묶음 번호(1부터), boxes: [{ x, y, w, h }] }. least: 이 크기 안에 드는 작은 덩어리들은 한 묶음으로 */
function groupsOf(mask, width, height, least) {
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

const ROOM = 3.2; // 전깃줄처럼 긴 것: 굵기의 몇 배를 보여 줄지
const AROUND = 2; // 뭉친 것: 크기의 몇 배를 보여 줄지
const THIN = 8; // 굵기의 몇 배보다 길어야 긴 것으로 볼지. 뭉툭한 것을 나누면 가려진 데가 많아 회색 얼룩이 됨
/**
 * 지울 차례: 묶음마다 굵기에 맞는 네모를 정하고, 전깃줄처럼 긴 것은 그 네모에 맞게 잘라 나눔 (통째로 줄여 그리면 뭉개짐)
 * least: 가장 작은 네모, most: 많아야 몇 번 그릴지 → { ids: 점마다 차례(1부터), jobs: [{ x, y, w, h, side }] }
 */
export function jobsOf(mask, width, height, { least, most }) {
  const { ids, boxes } = groupsOf(mask, width, height, least * 0.55);
  const thick = thickness(ids, width, height, boxes.length);
  for (let wider = 1; ; wider *= 1.25) {
    const plans = boxes.map((box, i) => {
      const need = Math.max(box.w, box.h);
      if (need < thick[i] * THIN) return { ...box, side: Math.max(least, need * AROUND), cuts: [1, 1] };
      const side = Math.max(least, thick[i] * ROOM) * wider;
      const cuts = [box.w, box.h].map((v) => (v > side * 0.8 ? Math.ceil(v / (side * 0.6)) : 1));
      return { ...box, side, cuts };
    });
    if (wider < 100 && plans.reduce((n, { cuts: [p, q] }) => n + (p > 1 && q > 1 ? Math.max(p, q) : p * q), 0) > most) continue;
    const made = split(ids, width, height, plans);
    if (made.jobs.length <= Math.max(most, boxes.length) || wider > 100) return made;
  }
}
/** 묶음을 바둑판처럼 잘라 칠이 있는 칸만 남김 */
function split(ids, width, height, plans) {
  const numbers = new Map(); // 묶음·칸 → 차례
  const out = new Uint16Array(ids.length);
  const jobs = [];
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const id = ids[y * width + x];
    if (!id) continue;
    const { x: left, y: top, w, h, side, cuts: [across, down] } = plans[id - 1];
    const key = `${id},${Math.floor(((x - left) * across) / w)},${Math.floor(((y - top) * down) / h)}`;
    let n = numbers.get(key);
    if (!n) { jobs.push({ x0: x, y0: y, x1: x, y1: y, side }); n = jobs.length; numbers.set(key, n); }
    const job = jobs[n - 1];
    if (x < job.x0) job.x0 = x;
    if (x > job.x1) job.x1 = x;
    if (y > job.y1) job.y1 = y;
    out[y * width + x] = n;
  }
  return { ids: out, jobs: jobs.map(({ x0, y0, x1, y1, side }) => ({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, side })) };
}
/** 묶음마다 가장 굵은 데의 굵기 */
function thickness(ids, width, height, count) {
  const deep = new Uint16Array(ids.length);
  const most = new Float64Array(count);
  const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= height ? 60000 : deep[y * width + x]); // 사진 밖은 벽으로 안 봄
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) if (ids[y * width + x]) deep[y * width + x] = 1 + Math.min(at(x - 1, y), at(x, y - 1), at(x - 1, y - 1), at(x + 1, y - 1));
  for (let y = height - 1; y >= 0; y -= 1) for (let x = width - 1; x >= 0; x -= 1) {
    const i = y * width + x;
    if (!ids[i]) continue;
    deep[i] = Math.min(deep[i], 1 + Math.min(at(x + 1, y), at(x, y + 1), at(x + 1, y + 1), at(x - 1, y + 1)));
    if (deep[i] > most[ids[i] - 1]) most[ids[i] - 1] = deep[i];
  }
  return Array.from(most, (v) => Math.min(v * 2, Math.max(width, height)));
}

/** 지울 것을 가운데 두는 정사각형. 사진보다 크면 밖으로 나가고, 나간 데는 거울처럼 비춤 */
export function squareOf({ x, y, w, h, side: want }, width, height, least) {
  const need = Math.max(w, h);
  const side = Math.ceil(Math.max(Math.min(Math.max(want, need * 1.4, least), Math.max(width, height)), need * 1.15));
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

const ALIKE = 36; // 색이 이만큼까지 다르면 같은 물건
const LEFT = 0.35; // 한 물건에서 칠이 빠진 데가 이보다 많으면 빠뜨린 것이 아니라 원래 남길 것
/** 칠하다 빠뜨린 토막. 모델이 이것을 보면 지운 것을 다시 이어 그림. 같은 색으로 이어진 물건이 대부분 칠해졌을 때만. data: 판과 같은 크기의 사진 점 → 빠뜨린 칸 */
export function missed(mask, data, w, h) {
  const out = new Uint8Array(mask.length);
  const seen = new Uint8Array(mask.length); // 살펴본 안 칠한 칸
  const turn = new Uint32Array(mask.length);
  const nexts = (i) => { const x = i % w; return [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w < mask.length ? i + w : -1]; };
  const room = Math.max(40, mask.reduce((sum, v) => sum + v, 0) * LEFT);
  let found = [];
  let round = 0;
  for (let i = 0; i < mask.length; i += 1) {
    if (mask[i] || seen[i] || !nexts(i).some((k) => k >= 0 && mask[k])) continue;
    round += 1;
    const [bare, queue] = [[], [i]];
    let covered = 0;
    turn[i] = round;
    while (queue.length && bare.length <= room) {
      const at = queue.pop();
      if (mask[at]) covered += 1; else { bare.push(at); seen[at] = 1; }
      for (const k of nexts(at)) {
        if (k < 0 || turn[k] === round || Math.max(...[0, 1, 2].map((c) => Math.abs(data[k * 4 + c] - data[i * 4 + c]))) > ALIKE) continue;
        turn[k] = round;
        queue.push(k);
      }
    }
    if (bare.length <= room && bare.length < covered * LEFT) found = found.concat(bare);
  }
  // 물건 테두리의 흐린 점까지
  for (const i of found) for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) {
    const [x, y] = [(i % w) + dx, Math.floor(i / w) + dy];
    if (x >= 0 && y >= 0 && x < w && y < h && !mask[y * w + x]) out[y * w + x] = 1;
  }
  return out;
}
