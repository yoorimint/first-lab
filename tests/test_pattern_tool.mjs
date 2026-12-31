// 사진 도안 도구의 셈: 색 번호표, 사진 → 칸, 색 줄이기, 줄 읽기, 모양 바꾸기, 인쇄 자리
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

const HOME = new URL('../wordpress/themes/first-lab/tools/pattern/js/', import.meta.url);
const [colors, grid, plans, charts, crop, board, { PALETTES }] = await Promise.all(['color', 'grid', 'plan', 'chart', 'crop', 'board', 'palettes'].map((name) => import(new URL(`${name}.js`, HOME))));
const { EMPTY } = grid;
const labsOf = (set) => PALETTES[set].colors.map(({ hex }) => colors.toLab(colors.fromHex(hex)));
const atOf = (set, code) => PALETTES[set].colors.findIndex((one) => one.code === code);
const planOf = (rows, more = {}) => { // 'RRW.' 처럼 적은 그림
  const at = { R: atOf('hama', 'H05'), W: atOf('hama', 'H01'), K: atOf('hama', 'H18'), '.': EMPTY };
  return { title: '', craft: 'bead', set: 'hama', cols: rows[0].length, rows: rows.length, cells: [...rows.join('')].map((c) => at[c]), gauge: { mm: 5 }, ...more };
};
const drawn = ({ cells, cols }) => { const word = { [atOf('hama', 'H05')]: 'R', [atOf('hama', 'H01')]: 'W', [atOf('hama', 'H18')]: 'K', [EMPTY]: '.' }; const all = cells.map((one) => word[one]).join(''); return all.match(new RegExp(`.{${cols}}`, 'g')); };
const measure = (text, size) => [...text].reduce((n, c) => n + (c > '\u00ff' ? 1 : 0.55), 0) * size;

test('색 번호표: 번호가 겹치지 않고 색이 제대로 적힘', () => {
  const sizes = { hama: 60, perler: 90, artkal: 150, mard: 280, nabbi: 28, dmc: 440, yarn: 30 };
  for (const [set, least] of Object.entries(sizes)) {
    const list = PALETTES[set].colors;
    assert.ok(list.length >= least, set);
    assert.equal(new Set(list.map(({ code }) => code)).size, list.length, set);
    assert.ok(list.every(({ code, hex }) => code && /^#[0-9a-f]{6}$/.test(hex)), set);
    assert.ok(new Set(list.map(({ hex }) => hex)).size > list.length * 0.9, `${set}: 모두 검정인 표를 걸러 냄`);
  }
  assert.equal(PALETTES.dmc.colors[atOf('dmc', '310')].hex, '#000000');
  assert.equal(colors.nameOf(PALETTES.hama.colors[atOf('hama', 'H01')].hex), '흰색');
  assert.equal(colors.nameOf(PALETTES.dmc.colors[atOf('dmc', '321')].hex), '빨강');
});

test('사진을 칸으로: 또렷한 선은 번지지 않고, 비치는 데는 빈칸', () => {
  const [width, height] = [40, 40];
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data.set(x < 10 ? [0, 0, 0, 0] : x < 26 ? [200, 0, 20, 255] : [255, 255, 255, 255], (y * width + x) * 4);
  const out = grid.sample({ data, width, height }, 4, 4);
  assert.equal(out[0], null);
  assert.deepEqual(out[1], [200, 0, 20]);
  assert.deepEqual(out[2], [200, 0, 20], '6할이 빨강인 칸은 분홍이 아니라 빨강');
  assert.deepEqual(out[3], [255, 255, 255]);
  assert.equal(grid.sample({ data, width, height }, 200, 200).length, 40000, '사진보다 칸이 많아도');
});

test('색 줄이기: 정한 수 안에서, 가진 색만으로', () => {
  const many = Array.from({ length: 900 }, (_, i) => [(i * 37) % 256, (i * 91) % 256, (i * 53) % 256]);
  for (const set of ['hama', 'dmc', 'mard']) for (const most of [2, 7, 30]) {
    const cells = grid.reduce(many, labsOf(set), most);
    const n = new Set(cells).size;
    assert.ok(n <= most && n >= Math.min(most, 2), `${set} ${most} → ${n}`);
  }
  const own = ['H01', 'H18', 'H05'].map((code) => atOf('hama', code));
  assert.ok(grid.reduce(many, labsOf('hama'), 20, own).every((one) => own.includes(one)));
  assert.deepEqual(grid.reduce([null, null], labsOf('hama'), 5), [EMPTY, EMPTY]);
});

test('바탕 비우기: 가장자리에서 이어진 바탕만, 안쪽 흰색은 그대로', () => {
  const plan = planOf(['WWWWWW', 'WKKKKW', 'WKWWKW', 'WKKKKW', 'WWWWWW']);
  assert.deepEqual(drawn({ ...plan, cells: grid.clearBack(plan.cells, plan.cols, plan.rows, labsOf('hama')) }), ['......', '.KKKK.', '.KWWK.', '.KKKK.', '......']);
});

test('채우기는 위아래·양옆으로만 이어짐. 줄 끝에서 다음 줄로 새지 않음', () => {
  const plan = planOf(['RRW', 'WRW', 'RWW']);
  assert.deepEqual([...grid.patch(plan.cells, 3, 3, 0)].sort(), [0, 1, 4]);
  assert.deepEqual([...grid.patch(plan.cells, 3, 3, 6)], [6]);
  assert.deepEqual([...grid.patch(plan.cells, 3, 3, 3)], [3]);
});

test('줄 읽기: 비즈는 위에서 왼쪽부터, 뜨개는 아래에서 번갈아, 원통뜨기는 늘 오른쪽부터', () => {
  const rows = ['RRW.', 'KWWR'];
  const name = (at) => PALETTES.hama.colors[at].code;
  assert.equal(plans.wordsOf(planOf(rows), 1, name), 'H05 2, H01 1');
  const knit = planOf(rows, { craft: 'knit', gauge: { stitches: 20, lines: 28, isRound: false } });
  assert.equal(plans.wordsOf(knit, 1, name), 'H05 1, H01 2, H18 1');
  assert.equal(plans.wordsOf(knit, 2, name), 'H05 2, H01 1, 바탕 1');
  assert.equal(plans.wordsOf({ ...knit, gauge: { ...knit.gauge, isRound: true } }, 2, name), '바탕 1, H01 1, H05 2');
});

test('모양 바꾸기', () => {
  const plan = planOf(['RW..', 'KW..', '....']);
  assert.deepEqual(drawn(plans.flip(plan)), ['..WR', '..WK', '....']);
  assert.deepEqual(drawn(plans.turn(plan)), ['.KR', '.WW', '...', '...']);
  assert.deepEqual(drawn(plans.trim(plan)), ['RW', 'KW']);
  assert.deepEqual(drawn(plans.grow(plan, { left: 1, right: -2, bottom: -1 })), ['.RW', '.KW']);
  assert.deepEqual(drawn(plans.repeat(plans.trim(plan), 2, 2)), ['RWRW', 'KWKW', 'RWRW', 'KWKW']);
});

test('번호는 고치는 동안 바뀌지 않음', () => {
  const was = planOf(['RRRWWK'], { set: 'dmc' });
  was.order = plans.orderOf(was.cells);
  const before = new Map(plans.legendOf(was).map(({ at, no }) => [at, no]));
  const now = { ...was, cells: was.cells.map((one, i) => (i < 3 ? was.cells[5] : one)) }; // 빨강을 모두 검정으로
  now.order = plans.orderOf(now.cells, was.order);
  for (const { at, no } of plans.legendOf(now)) assert.equal(no, before.get(at));
});

test('완성 크기와 타래 수', () => {
  assert.deepEqual(plans.sizeOf({ craft: 'bead', cols: 58, rows: 29, gauge: { mm: 5 } }), [29, 14.5]);
  assert.equal(Math.round(plans.sizeOf({ craft: 'stitch', cols: 140, rows: 70, gauge: { count: 14 } })[0] * 10), 254);
  assert.deepEqual(plans.sizeOf({ craft: 'knit', cols: 44, rows: 60, gauge: { stitches: 22, lines: 30 } }), [20, 20]);
  assert.equal(plans.skeins(10, { count: 14 }), 1);
  assert.ok(plans.skeins(3000, { count: 14 }) >= 1 && plans.skeins(6000, { count: 14 }) <= 5);
});

test('인쇄: 조각들이 모든 칸을 한 번씩 덮고, 종이 밖으로 안 나감', () => {
  for (const craft of ['bead', 'stitch', 'knit']) for (const [cols, rows] of [[1, 1], [29, 29], [58, 39], [200, 200], [200, 3], [4, 200]]) for (const cells of [...Object.keys(charts.CELLS), 'real']) {
    if (cells === 'real' && craft !== 'bead') continue;
    const plan = { ...planOf(['R']), craft, cols, rows, gauge: plans.CRAFTS[craft].gauge, cells: Array.from({ length: cols * rows }, (_, i) => (i % 7 ? atOf('hama', 'H05') : atOf('hama', 'H18'))) };
    const legend = plans.legendOf(plan);
    const { page, pages, sheets } = charts.drawBook(plan, legend, { cells, measure });
    const tag = `${craft} ${cols}x${rows} ${cells}`;
    const nos = new Set(legend.map(({ no }) => no));
    const chart = pages.slice(-sheets);
    if (!(cells === 'one' && Math.max(cols, rows) > 150)) assert.equal(chart.flat().filter((o) => o.op === 'text' && nos.has(o.text)).length, cols * rows, tag);
    for (const ops of pages) for (const o of ops) {
      if (o.op === 'text') { assert.ok(o.x >= 0 && o.x + o.width <= page.width + 0.5 && o.y > 0 && o.y <= page.height, `${tag} 글자 '${o.text}'`); continue; }
      const xs = o.op === 'line' ? o.points.map(([x]) => x) : [o.x, o.x + o.w];
      const ys = o.op === 'line' ? o.points.map(([, y]) => y) : [o.y, o.y + o.h];
      assert.ok(Math.min(...xs) >= 0 && Math.max(...xs) <= page.width && Math.min(...ys) >= 0 && Math.max(...ys) <= page.height, tag);
    }
  }
});

test('색이 60가지여도 목록이 모두 실림', () => {
  const plan = { ...planOf(['R']), set: 'dmc', craft: 'stitch', gauge: { count: 14 }, cols: 60, rows: 60, cells: Array.from({ length: 3600 }, (_, i) => i % 60) };
  const legend = plans.legendOf(plan);
  const { pages, sheets } = charts.drawBook(plan, legend, { measure });
  const text = pages.slice(0, -sheets).flat().filter(({ op }) => op === 'text').map((o) => o.text);
  for (const { code, name } of legend) assert.ok(text.includes(`${code} ${name}`), code);
});

test('쓸 부분 고르기와 이어 긋기', () => {
  const near = (got, want) => Object.entries(want).forEach(([k, v]) => assert.ok(Math.abs(got[k] - v) < 1e-9, `${k} ${got[k]} ${v}`));
  near(crop.dragged({ x: 0, y: 0, w: 1, h: 1 }, 'nw', 0.2, 0.1), { x: 0.2, y: 0.1, w: 0.8, h: 0.9 });
  near(crop.dragged({ x: 0.2, y: 0.2, w: 0.5, h: 0.5 }, 'move', 0.9, -0.9), { x: 0.5, y: 0, w: 0.5, h: 0.5 });
  near(crop.dragged({ x: 0.2, y: 0.2, w: 0.5, h: 0.5 }, 'se', -5, 5), { x: 0.2, y: 0.2, w: 0.05, h: 0.8 });
  assert.equal(board.between([0, 0], [7, 3]).length, 8);
  assert.deepEqual(board.between([2, 2], [2, 2]), [[2, 2]]);
  assert.ok(readFileSync(new URL('app.js', HOME), 'utf8').includes("classList.add('is-ready')"));
});

/* ---------- 방문자가 찾은 것 ---------- */
const pictureOf = (width, height, colorAt) => { const data = new Uint8ClampedArray(width * height * 4); for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data.set([...colorAt(x, y), 255], (y * width + x) * 4); return { data, width, height }; };
const isHeart = (x, y) => (x * x + y * y - 1) ** 3 - x * x * y ** 3 < 0;

test('좌우가 같은 그림은 도안도 좌우가 같음', () => {
  const heart = pictureOf(910, 910, (x, y) => (isHeart((x - 454.5) / 350, (430 - y) / 350) ? [210, 30, 45] : [255, 255, 255]));
  for (const cols of [29, 40, 57, 80]) {
    const cells = grid.reduce(grid.sample(heart, cols, cols), labsOf('yarn'), 2);
    for (let r = 0; r < cols; r += 1) { const row = cells.slice(r * cols, (r + 1) * cols); assert.deepEqual(row, [...row].reverse(), `${cols}칸의 ${r + 1}째 줄`); }
  }
});

test('그림의 검은 테두리는 칸보다 가늘어도 안 끊김', () => {
  const face = pictureOf(580, 580, (x, y) => { const far = Math.hypot(x - 290, y - 290); return far > 200 ? [255, 255, 255] : far > 188 ? [20, 20, 20] : [255, 212, 59]; });
  const cols = 29;
  const cells = grid.reduce(grid.sample(face, cols, cols), labsOf('hama'), 8);
  const dark = cells.map((one) => (one !== EMPTY && colors.toLab(colors.fromHex(PALETTES.hama.colors[one].hex))[0] < 0.45 ? 1 : 0));
  assert.ok(dark.filter(Boolean).length >= 50, `테두리 ${dark.filter(Boolean).length}칸`);
});

test('빨강이 벽돌색으로, 하늘색이 보라로 가지 않음', () => {
  const pick = (hex) => colors.nameOf(PALETTES.hama.colors[colors.nearest(colors.toLab(colors.fromHex(hex)), labsOf('hama'))].hex);
  assert.equal(pick('#e03131'), '빨강');
  assert.equal(pick('#c92a2a'), '빨강');
  assert.doesNotMatch(pick('#a5d8ff'), /보라/);
});

test('한 도안 안에서 색 이름이 겹치지 않음', () => {
  for (const set of ['hama', 'perler', 'dmc', 'mard']) {
    const names = colors.namesOf(PALETTES[set].colors.map(({ hex }) => hex));
    assert.equal(new Set(names).size, names.length, set);
  }
  assert.deepEqual(colors.namesOf(['#d3222f', '#ffffff']), ['빨강', '흰색']);
});

test('되풀이 사이에 띄운 줄은 둘레의 바탕색', () => {
  const plan = planOf(['WWW', 'WRW', 'WWW']);
  assert.deepEqual(drawn(plans.repeat(plan, 1, 2, 1)), ['WWW', 'WRW', 'WWW', 'WWW', 'WWW', 'WRW', 'WWW']);
});

test('실물 크기: 한 칸이 정확히 5mm 이고 인쇄 안내와 자가 있음', () => {
  const plan = planOf(Array(29).fill('R'.repeat(29)));
  const { pages, cell } = charts.drawBook(plan, plans.legendOf(plan), { cells: 'real', measure });
  assert.ok(Math.abs((cell / 72) * 25.4 - 5) < 1e-6);
  const said = (ops) => ops.filter(({ op }) => op === 'text').map((o) => o.text).join(' ');
  assert.match(said(pages[0]), /실물 크기가 아니에요/);
  assert.match(said(pages[1]), /100%.*5cm/);
});

test('판 장수를 정하면 그 안에서 가장 크게', () => {
  for (const tall of [0.03, 0.5, 0.67, 1, 1.36, 2, 9]) for (const most of [1, 2, 4, 6, 9]) {
    const cols = plans.colsOnBoards(tall, most);
    assert.ok(plans.boardsOf({ cols, rows: Math.max(1, Math.round(cols * tall)) }) <= most, `${tall} ${most} ${cols}`);
  }
  assert.equal(plans.colsOnBoards(1, 4), 58);
  assert.equal(plans.colsOnBoards(2, 2), 29);
});

test('되풀이 무늬는 하나만 읽고, 뜨개 장은 뜨기 시작하는 쪽부터', () => {
  const knit = { ...planOf(['WRRW', 'WWWW'], { craft: 'knit', gauge: plans.CRAFTS.knit.gauge }) };
  const wide = { ...knit, ...plans.repeat(knit, 5, 1) };
  assert.equal(plans.unitOf(wide), 4);
  assert.equal(plans.unitOf(knit), 4);
  assert.equal(plans.wordsOf(wide, 2, (at) => PALETTES.hama.colors[at].code, 4), 'H01 1, H05 2, H01 1');
  const one = charts.drawBook(wide, plans.legendOf(wide), { cells: 'big', measure });
  assert.ok(one.pages[1].some((o) => /이 무늬 4코를 옆으로 5번/.test(o.text ?? '')), '되풀이 무늬는 하나만 찍고 몇 번인지 적음');
  const long = { ...knit, cols: 100, rows: 24, cells: Array(2400).fill(atOf('hama', 'H05')) };
  const { pages, sheets } = charts.drawBook(long, plans.legendOf(long), { cells: 'big', measure });
  assert.ok(sheets > 1);
  assert.ok(pages[1].some((o) => o.op === 'text' && /가로 1~/.test(o.text)), '첫 모눈 장이 1코부터');
});

test('가진 색이 몇 안 되어도 밝고 어두운 차이가 남음', () => {
  const own = ['H01', 'H18', 'H05', 'H06', 'H76', 'H12', 'H78', 'H04'].map((code) => atOf('hama', code));
  const fur = Array.from({ length: 900 }, (_, i) => { const v = 90 + (i % 30) * 4; return [v, v * 0.78, v * 0.6]; }); // 갈색 털의 밝고 어두움
  const count = grid.countColors(grid.reduce(fur, labsOf('hama'), 16, own));
  assert.ok(count.length >= 3, `${count.length}색`);
  assert.ok(count[0][1] < 900 * 0.55, `한 색이 ${count[0][1]}칸`);
});

test('흩어진 한두 알은 둘레 색으로, 뚜렷한 점과 작은 도안의 눈은 그대로', () => {
  const [brown, near, black] = ['H76', 'H111', 'H18'].map((code) => atOf('hama', code)); // 비슷한 두 갈색과 검정
  const board = (side, dots) => { const cells = Array(side * side).fill(brown); for (const [at, one] of dots) cells[at] = one; return grid.tidy(cells, side, side, labsOf('hama')); };
  const big = board(58, [[1000, near], [1001, near], [2000, black]]);
  assert.deepEqual([big[1000], big[1001], big[2000]], [brown, brown, black]);
  const small = board(29, [[300, near], [301, near], [500, black]]);
  assert.deepEqual([small[300], small[301], small[500]], [near, near, black]);
});
