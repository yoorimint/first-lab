// 종이에 쓴 글씨(검은 점들) → 획(가운데 줄). 펜 굵기도 같이 잼

/** 가운데 한 줄만 남김 (Zhang–Suen). mask: 0/1, 가장자리 한 줄은 비어 있어야 함 */
export function skeleton(mask, w, h) {
  const on = Uint8Array.from(mask);
  const ring = [-w, -w + 1, 1, w + 1, w, w - 1, -1, -w - 1];
  let ink = [];
  for (let i = 0; i < on.length; i += 1) if (on[i]) ink.push(i);
  for (let changed = true; changed;) {
    changed = false;
    for (const odd of [false, true]) {
      const drop = ink.filter((i) => {
        const p = ring.map((d) => on[i + d]);
        const count = p.reduce((a, b) => a + b);
        if (count < 2 || count > 6) return false;
        if (p.reduce((n, v, k) => n + (!v && p[(k + 1) % 8] ? 1 : 0), 0) !== 1) return false;
        return odd ? !(p[0] && p[2] && p[6]) && !(p[0] && p[4] && p[6]) : !(p[0] && p[2] && p[4]) && !(p[2] && p[4] && p[6]);
      });
      if (!drop.length) continue;
      changed = true;
      for (const i of drop) on[i] = 0;
      ink = ink.filter((i) => on[i]);
    }
  }
  return on;
}

/** 검은 점들 → { strokes: [[[x, y]…]…], pen: 펜 굵기의 절반 } (단위: 점) */
export function strokesOf(mask, w, h) {
  const line = skeleton(mask, w, h);
  const ring = [-w, 1, w, -1, -w + 1, w + 1, w - 1, -w - 1];
  const inkCount = mask.reduce((a, b) => a + b, 0);
  const longCount = line.reduce((a, b) => a + b, 0);
  const pen = longCount ? inkCount / longCount / 2 : 0;
  // 대각선 지름길은 빼고 이웃을 셈
  const around = (i) => ring.filter((d, k) => line[i + d] && (k < 4 || !(line[i + ring[(k - 4)]] || line[i + ring[(k - 3) % 4]]))).map((d) => i + d);
  const at = (i) => [i % w, Math.floor(i / w)];
  const nodes = new Set();
  for (let i = 0; i < line.length; i += 1) if (line[i] && around(i).length !== 2) nodes.add(i);
  const used = new Set();
  const paths = [];
  const walk = (from, to) => {
    const path = [from, to];
    used.add(`${from},${to}`);
    let [prev, now] = [from, to];
    while (!nodes.has(now)) {
      const next = around(now).find((n) => n !== prev);
      if (next === undefined || next === from && path.length < 3) break;
      path.push(next);
      [prev, now] = [now, next];
      if (now === from) break;
    }
    used.add(`${now},${prev}`);
    for (const i of path) line[i] |= 2;
    paths.push(path);
  };
  for (const node of nodes) {
    const ways = around(node);
    if (!ways.length) { paths.push([node]); line[node] |= 2; }
    for (const to of ways) if (!used.has(`${node},${to}`)) walk(node, to);
  }
  for (let i = 0; i < line.length; i += 1) if (line[i] === 1) { const to = around(i)[0]; if (to !== undefined) walk(i, to); } // 마디 없는 동그라미
  // 굵은 획 끝에 생기는 잔가지는 버림
  const isEnd = (i) => nodes.has(i) && around(i).length === 1;
  const kept = paths.filter((p) => !(p.length < pen * 1.6 && paths.length > 1 && isEnd(p[0]) !== isEnd(p[p.length - 1])));
  return { strokes: kept.map((p) => p.map(at)), pen };
}
