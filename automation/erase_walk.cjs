// 사진 지우개를 끝까지 눌러 봄: LC_ALL=C.UTF-8 node automation/erase_walk.cjs <주소> [화면 넣을 폴더] [HEIC 사진] [gpu]
// 사진 종류 × 칠하는 방법 × 지울 자리를 모두 해 보고, 저장한 파일에서 지운 것이 없어졌는지, 나머지 점이 그대로인지 봄. gpu 를 적으면 가짜 그래픽 칩으로도
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const [url, shots = fs.mkdtempSync(path.join(os.tmpdir(), 'erase-')), heic, gpu] = process.argv.slice(2);
const SCREENS = { pc: { viewport: { width: 1280, height: 850 } }, phone: devices['Galaxy S9+'] };
fs.mkdirSync(shots, { recursive: true });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erase-in-'));
const put = (name, bytes) => { const file = path.join(dir, name); fs.writeFileSync(file, bytes); return file; };
const LONG = 200000;

/** 찍은 방향(오른쪽으로 90도)을 적은 JPEG */
function sideways(jpeg) {
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), Buffer.from('49492a00080000000100120103000100000006000000000000000000', 'hex')]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), head, body, jpeg.subarray(2)]);
}
/** 지울 것 자리 (사진의 몫). mid 가운데, corner 구석, two 떨어진 둘, line 전깃줄, big 크게 */
const PLACES = { mid: [[0.45, 0.42, 0.1, 0.16]], corner: [[0, 0, 0.12, 0.14]], two: [[0.1, 0.2, 0.08, 0.1], [0.8, 0.7, 0.08, 0.1]], line: [[0, 0.3, 1, 0.012]], big: [[0.2, 0.15, 0.6, 0.7]] };

(async () => {
  const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } });
  let [bad, saves] = [0, 0];
  const check = (name, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', name, ok ? '' : more); };
  const maker = await browser.newPage();
  /** 밝은 모래밭 위에 까만 네모(지울 것). gray 흑백, clear 바탕이 비침 */
  const draw = async (w, h, type, place = 'mid', { gray = false, clear = false } = {}) => Buffer.from((await maker.evaluate(([a, b, t, boxes, g, c0]) => {
    const c = Object.assign(document.createElement('canvas'), { width: a, height: b });
    const x = c.getContext('2d');
    const paint = x.createLinearGradient(0, 0, a, b);
    paint.addColorStop(0, g ? '#ccc' : '#cfe3ee'); paint.addColorStop(1, g ? '#aaa' : '#d8bf92');
    x.fillStyle = paint;
    if (c0) { x.beginPath(); x.ellipse(a / 2, b / 2, a * 0.45, b * 0.45, 0, 0, 7); x.fill(); } else x.fillRect(0, 0, a, b);
    const step = Math.max(2, Math.round(Math.max(a, b) / 300));
    if (!c0) for (let y = 0; y < b; y += step) for (let i = 0; i < a; i += step) { const v = (i * 7919 + y * 104729 + ((i * y) % 97) * 31) % 100; x.fillStyle = `rgb(${v > 50 ? '255 255 255' : '60 60 60'}/${(v % 50) / 400})`; x.fillRect(i, y, step, step); }
    x.fillStyle = '#101010';
    for (const [l, u, p, q] of boxes) x.fillRect(l * a, u * b, Math.max(1, p * a), Math.max(1, q * b));
    return c.toDataURL(t, 0.95);
  }, [w, h, type, PLACES[place], gray, clear])).split(',')[1], 'base64');
  /** 두 그림을 견줌 → 크기, 지운 자리의 까만 점, 멀리 있는 점이 달라진 만큼, 비치는 점 */
  const compare = async (before, after, boxes, far) => maker.evaluate(async ([p, q, list, m]) => {
    const read = async (b) => { const i = await createImageBitmap(await (await fetch(`data:application/octet-stream;base64,${b}`)).blob()); const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }); const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0); return x.getImageData(0, 0, i.width, i.height); };
    const [a, b] = [await read(p), await read(q)];
    const out = { size: [b.width, b.height], was: [a.width, a.height], dark: 0, inside: 0, moved: 0, clear: 0 };
    if (a.width !== b.width || a.height !== b.height) return out;
    const near = (x, y, more) => list.some(([l, u, w, h]) => x >= l * a.width - more && x < (l + w) * a.width + more && y >= u * a.height - more && y < (u + h) * a.height + more);
    const jump = Math.max(1, Math.round(a.width * a.height / 4e6));
    for (let i = 0; i < a.width * a.height; i += jump) {
      const [x, y] = [i % a.width, Math.floor(i / a.width)];
      if (b.data[i * 4 + 3] < 128) out.clear += 1;
      if (near(x, y, 0)) { out.inside += 1; if (b.data[i * 4 + 3] > 128 && b.data[i * 4] + b.data[i * 4 + 1] + b.data[i * 4 + 2] < 150) out.dark += 1; } else if (!near(x, y, m * Math.max(a.width, a.height))) for (let c = 0; c < 4; c += 1) out.moved = Math.max(out.moved, Math.abs(a.data[i * 4 + c] - b.data[i * 4 + c]));
    }
    return out;
  }, [before.toString('base64'), after.toString('base64'), boxes, far]);

  const open = async (screen, engine = browser) => {
    const context = await engine.newContext({ ...SCREENS[screen], acceptDownloads: true });
    const page = await context.newPage();
    page.on('pageerror', (e) => check(`${screen} 오류 없음`, false, e.message));
    page.on('dialog', (d) => d.accept());
    await page.goto(url);
    await page.waitForSelector('.pt.is-ready');
    return page;
  };
  const load = async (page, file, size) => {
    await page.setInputFiles('#file', file);
    await page.waitForSelector('#work:not([hidden])');
    await page.waitForFunction(() => !document.querySelector('#busy').open);
    await page.waitForTimeout(250);
    page.size = size;
  };
  /** 사진 자리(몫) → 화면 자리. 전체 보기일 때만 맞음 */
  const mapper = async (page) => {
    const box = await page.locator('#view').boundingBox();
    const [w, h] = page.size;
    const s = Math.min((box.width - 28) / w, (box.height - 28) / h, Math.max(1, 320 / Math.max(w, h)));
    return { s, at: ([x, y]) => [box.x + (box.width - w * s) / 2 + x * w * s, box.y + (box.height - h * s) / 2 + y * h * s] };
  };
  const drag = async (page, points) => { await page.mouse.move(...points[0]); await page.mouse.down(); for (const p of points.slice(1)) await page.mouse.move(...p, { steps: 4 }); await page.mouse.up(); };
  /** 네모를 붓으로 빈틈없이, 또는 둘러싸서 */
  const cover = async (page, how, boxes) => {
    const { s, at } = await mapper(page);
    const [w, h] = page.size;
    await page.click(`[data-tool="${how}"]`);
    for (const [l, u, p, q] of boxes) {
      if (how === 'loop') { const m = [6 / (w * s), 6 / (h * s)]; await drag(page, [[l - m[0], u - m[1]], [l + p + m[0], u - m[1]], [l + p + m[0], u + q + m[1]], [l - m[0], u + q + m[1]], [l - m[0], u - m[1] / 2]].map(at)); continue; }
      const thick = Math.max(12, Math.min(60, Math.min(p * w, q * h) * s));
      await page.evaluate((v) => { const z = document.querySelector('#size'); z.value = v; z.dispatchEvent(new Event('input')); }, thick);
      const rows = Math.max(1, Math.ceil((q * h * s) / (thick * 0.7)));
      const line = [];
      for (let i = 0; i <= rows; i += 1) { const y = u + (q * i) / rows; line.push(...(i % 2 ? [[l + p, y], [l, y]] : [[l, y], [l + p, y]])); }
      await drag(page, line.map(at));
    }
  };
  const idle = (page) => page.waitForFunction(() => !document.querySelector('#busy').open, null, { timeout: LONG });
  const wipe = async (page) => { await page.click('#go'); await page.waitForTimeout(150); await idle(page); };
  const save = async (page) => { const [got] = await Promise.all([page.waitForEvent('download'), page.click('#save')]); saves += 1; const file = path.join(dir, `out-${saves}-${got.suggestedFilename()}`); await got.saveAs(file); await page.keyboard.press('Escape'); return { name: got.suggestedFilename(), bytes: fs.readFileSync(file) }; };
  const judge = async (name, before, got, boxes, { loose = false, far = 0.09 } = {}) => {
    const r = await compare(before, got.bytes, boxes, far);
    check(`${name}: 크기 그대로`, r.size.join() === r.was.join(), `${r.was} → ${r.size}`);
    check(`${name}: 지운 것이 없어짐`, r.dark <= r.inside * 0.02, `까만 점 ${r.dark}/${r.inside}`);
    check(`${name}: 나머지는 그대로`, r.moved <= (loose ? 40 : 1), `달라진 만큼 ${r.moved}`);
    return r;
  };

  /* ---------- 사진 종류 × 칠하는 방법 × 자리 ---------- */
  const page = await open('pc');
  const kinds = [
    ['보통.jpg', 900, 600, 'image/jpeg'], ['보통.png', 900, 600, 'image/png'], ['세로.jpg', 600, 1100, 'image/jpeg'], ['보통.webp', 700, 500, 'image/webp'],
    ['아주작은.png', 24, 18, 'image/png'], ['작은.png', 120, 90, 'image/png'], ['흑백.jpg', 800, 600, 'image/jpeg', { gray: true }],
    ['파노라마.png', 5000, 420, 'image/png'], ['긴캡처.png', 700, 6000, 'image/png'], ['휴대폰.jpg', 4000, 3000, 'image/jpeg'],
  ];
  for (const [name, w, h, type, look] of kinds) {
    for (const place of w < 200 || h > 5000 || w > 3000 ? ['mid', 'corner'] : Object.keys(PLACES)) {
      for (const how of ['brush', 'loop']) {
        if (place === 'line' && how === 'loop') continue;
        const before = await draw(w, h, type, place, look);
        const tag = `${name}~${place}~${how}`;
        try {
          await load(page, put(name, before), [w, h]);
          await cover(page, how, PLACES[place]);
          await wipe(page);
          const got = await save(page);
          const isPng = type === 'image/png';
          check(`${tag}: 이름과 형식`, got.name === `${name.replace(/\.\w+$/, '')}_지움.${isPng ? 'png' : 'jpg'}`, got.name);
          await judge(tag, before, got, PLACES[place], { loose: !isPng, far: w < 200 ? 0.4 : 0.09 });
        } catch (e) { check(`${tag}: 끝까지`, false, e.message.split('\n')[0]); await page.goto(url); await page.waitForSelector('.pt.is-ready'); }
      }
    }
  }
  /* ---------- 드문 파일 ---------- */
  const clear = await draw(800, 600, 'image/png', 'mid', { clear: true });
  await load(page, put('비침.png', clear), [800, 600]);
  await cover(page, 'brush', PLACES.mid);
  await wipe(page);
  const seeing = await judge('비침.png', clear, await save(page), PLACES.mid);
  check('비침.png: 비치는 바탕이 그대로', seeing.clear > 800 * 600 * 0.3, String(seeing.clear));
  const turned = sideways(await draw(900, 600, 'image/jpeg', 'mid'));
  await load(page, put('눕힌.jpg', turned), [600, 900]);
  const [[l, u, p, q]] = PLACES.mid;
  const stood = [[1 - u - q, l, q, p]];
  await cover(page, 'brush', stood);
  await wipe(page);
  const upright = await save(page);
  await judge('눕힌.jpg', turned, upright, stood, { loose: true });
  if (heic) {
    await page.setInputFiles('#file', heic);
    await page.waitForFunction(() => !document.querySelector('#work').hidden && !document.querySelector('#busy').open, null, { timeout: LONG });
    page.size = [100, 75];
    await page.waitForTimeout(300);
    await cover(page, 'brush', PLACES.mid);
    await wipe(page);
    check('HEIC 를 지우고 JPG 로 저장', (await save(page)).name.endsWith('_지움.jpg'));
  }
  for (const [name, bytes] of [['글.jpg', Buffer.from('사진 아님')], ['빈것.png', Buffer.alloc(0)], ['깨짐.jpg', (await draw(300, 200, 'image/jpeg')).subarray(0, 90)]]) {
    await page.setInputFiles('#file', put(name, bytes));
    await page.waitForSelector('#toast:not([hidden])');
    check(`${name}: 까닭을 우리말로 알림`, /[가-힣]/.test(await page.textContent('#toast')) && !/undefined|Error/.test(await page.textContent('#toast')), await page.textContent('#toast'));
    await page.waitForTimeout(100);
  }

  /* ---------- 단추 차례 ---------- */
  const plain = await draw(900, 600, 'image/png', 'two');
  const seen = () => page.evaluate(() => [...document.querySelectorAll('#bar button, #tools button')].filter((b) => !b.hidden && !b.disabled && b.offsetWidth).map((b) => b.id || b.dataset.tool).join());
  await load(page, put('차례.png', plain), [900, 600]);
  check('처음에는 지우기·저장 단추가 없음', !/go|save|before/.test(await seen()), await seen());
  const tall = () => page.evaluate(() => document.getElementById('say').offsetHeight);
  const tall0 = await tall();
  await cover(page, 'brush', [PLACES.two[0]]);
  check('첫 붓질에 사진이 안 밀림', tall0 === await tall(), `${tall0}→${await tall()}`);
  check('칠하면 지우기만 빨갛게', /go/.test(await seen()) && !/save/.test(await seen()), await seen());
  const places = () => page.evaluate(() => ['other', 'before', 'undo', 'redo'].map((id) => Math.round(document.getElementById(id).getBoundingClientRect().left)).join());
  const stood0 = await places();
  await page.click('#undo');
  check('단추 자리가 안 바뀜 (되돌린 뒤)', stood0 === await places(), await places());
  check('칠을 되돌리면 지우기 단추가 흐려짐', !/go/.test(await seen()), await seen());
  await page.click('#redo');
  await page.click('#rub');
  { const { at } = await mapper(page); await page.evaluate(() => { const z = document.querySelector('#size'); z.value = 140; z.dispatchEvent(new Event('input')); }); await drag(page, [[0.05, 0.25], [0.25, 0.25], [0.25, 0.35], [0.05, 0.15]].map(at)); }
  await page.click('#go');
  await page.waitForSelector('#toast:not([hidden])');
  check('다 문질러 뺐으면 칠한 곳이 없다고 알림', (await page.textContent('#toast')).includes('칠한 곳이 없어요'), await page.textContent('#toast'));
  await page.click('#none');
  check('모두 빼면 처음처럼', !/go|rub|none/.test(await seen()), await seen());
  await load(page, put('차례.png', plain), [900, 600]);
  await cover(page, 'brush', [PLACES.two[0]]);
  await wipe(page);
  await cover(page, 'loop', [PLACES.two[1]]);
  await wipe(page);
  check('단추 자리가 안 바뀜 (지운 뒤)', stood0 === await places(), await places());
  await judge('두 번에 나눠 지우기', plain, await save(page), PLACES.two);
  await page.click('#before');
  await page.screenshot({ path: path.join(shots, 'before.png') });
  check('원래 사진 보기 단추가 바뀜', (await page.textContent('#before')) === '지운 사진 보기');
  await page.click('#before');
  for (let i = 0; i < 4; i += 1) await page.click('#undo');
  await cover(page, 'brush', [PLACES.mid[0]]);
  await page.click('#undo');
  for (let i = 0; i < 4; i += 1) if (await page.isEnabled('#redo')) await page.click('#redo');
  await load(page, put('차례.png', plain), [900, 600]);
  await cover(page, 'brush', PLACES.two);
  await wipe(page);
  await page.click('#undo');
  check('되돌리면 칠이 돌아옴', /go/.test(await seen()), await seen());
  await page.click('#redo');
  await judge('되돌렸다 다시 하기', plain, await save(page), PLACES.two);
  await page.click('#undo');
  await page.click('#go');
  await page.waitForTimeout(700);
  await page.click('#busyStop');
  await idle(page);
  check('그만두면 칠이 남아 다시 지울 수 있음', /go/.test(await seen()), await seen());
  await wipe(page);
  await judge('그만둔 뒤 다시 지우기', plain, await save(page), PLACES.two);
  /* 크게 보고 칠하기 */
  const zoomed = await draw(1600, 1200, 'image/png', 'mid');
  await load(page, put('크게.png', zoomed), [1600, 1200]);
  await page.click('#closer');
  check('크게 보면 전체 보기·옮기기가 나옴', /whole/.test(await seen()) && /move/.test(await seen()), await seen());
  await page.click('[data-tool="move"]');
  { const b = await page.locator('#view').boundingBox(); await drag(page, [[b.x + 300, b.y + 200], [b.x + 330, b.y + 220]]); }
  await page.click('#whole');
  check('전체 보기로 돌아오면 칠하기로', (await page.getAttribute('[data-tool="brush"]', 'aria-pressed')) === 'true');
  await page.click('#closer');
  { const b = await page.locator('#view').boundingBox(); const s = 2 * Math.min((b.width - 28) / 1600, (b.height - 28) / 1200); const at = (x, y) => [b.x + b.width / 2 + (x - 0.5) * 1600 * s, b.y + b.height / 2 + (y - 0.5) * 1200 * s]; await page.evaluate(() => { const z = document.querySelector('#size'); z.value = 100; z.dispatchEvent(new Event('input')); }); await drag(page, [[0.45, 0.42], [0.55, 0.42], [0.55, 0.5], [0.45, 0.5], [0.45, 0.58], [0.55, 0.58]].map((v) => at(...v))); }
  await wipe(page);
  await judge('크게 보고 지우기', zoomed, await save(page), PLACES.mid);
  /* 여러 조각으로 나눠 지우기: 옆의 안 칠한 줄은 그대로여야 함 */
  await load(page, put('큼.png', await draw(2400, 1800, 'image/png', 'line')), [2400, 1800]);
  await cover(page, 'brush', PLACES.line);
  await page.click('#go');
  await page.waitForFunction(() => /남았어요/.test(document.querySelector('#busyText').textContent), null, { timeout: LONG });
  check('남은 시간을 보여 줌', true);
  await idle(page);
  await page.click('#other');
  check('저장 안 하고 다른 사진을 누르면 물어봄', await page.isVisible('#ask'));
  await page.keyboard.press('Escape');
  await page.context().close();

  /* ---------- 휴대폰: 손가락 ---------- */
  const phone = await open('phone');
  await phone.click('#sample');
  await phone.waitForSelector('#work:not([hidden])');
  phone.size = [1200, 800];
  await phone.waitForTimeout(400);
  await phone.screenshot({ path: path.join(shots, 'phone-1.png') });
  const client = await phone.context().newCDPSession(phone);
  const touch = (type, points) => client.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const box = await phone.locator('#view').boundingBox();
  const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
  await touch('touchStart', [[cx, cy]]);
  await touch('touchMove', [[cx + 10, cy]]);
  await touch('touchStart', [[cx + 10, cy], [cx - 40, cy]]);
  for (let i = 1; i <= 8; i += 1) await touch('touchMove', [[cx + 10 + i * 8, cy], [cx - 40 - i * 8, cy]]);
  await touch('touchEnd', []);
  await phone.waitForTimeout(200);
  check('휴대폰: 두 손가락으로 벌리면 커지고 칠은 안 남음', await phone.isVisible('#whole') && !(await phone.isEnabled('#go')));
  await phone.click('#whole');
  const { at } = await mapper(phone);
  const line = [[0.59, 0.55], [0.76, 0.55], [0.76, 0.62], [0.59, 0.62], [0.67, 0.68], [0.67, 0.89], [0.82, 0.89]].map(at);
  await touch('touchStart', [line[0]]);
  for (const point of line.slice(1)) await touch('touchMove', [point]);
  await touch('touchEnd', []);
  await phone.waitForTimeout(200);
  const scrolled = await phone.evaluate(() => scrollY);
  await phone.screenshot({ path: path.join(shots, 'phone-2.png') });
  check('휴대폰: 손가락으로 칠해지고 화면이 안 밀림', await phone.isEnabled('#go') && Math.abs(scrolled - await phone.evaluate(() => scrollY)) < 2);
  await wipe(phone);
  await phone.screenshot({ path: path.join(shots, 'phone-3.png') });
  const { name: named } = await save(phone);
  check('휴대폰: 저장 이름', named === '예시_바닷가_지움.jpg', named);
  check('휴대폰: 옆으로 안 넘침', await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await phone.context().close();

  /* ---------- 가짜 그래픽 칩 ---------- */
  if (gpu) {
    const other = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader'], env: { ...process.env, LC_ALL: 'C.UTF-8' } });
    const chip = await open('pc', other);
    chip.on('console', (m) => m.type() === 'warning' && console.log('알림', m.text().slice(0, 160)));
    const photo = await draw(900, 600, 'image/png', 'mid');
    await load(chip, put('칩.png', photo), [900, 600]);
    await cover(chip, 'brush', PLACES.mid);
    await wipe(chip);
    await judge('그래픽 칩', photo, await save(chip), PLACES.mid);
    await other.close();
  }
  console.log(bad ? `나쁨 ${bad}개` : '모두 좋음', `저장 ${saves}번`);
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
