// 사진 용량 줄이기 도구를 끝까지 눌러 봄: LC_ALL=C.UTF-8 node automation/shrink_walk.cjs <주소> [화면 넣을 폴더] [HEIC 사진] [얼굴 사진]
// 사진 종류 × 할 일 × 모든 선택을 해 보고, 저장한 파일을 다시 열어 형식·크기·용량·그림이 맞는지 봄
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const [url, shots = fs.mkdtempSync(path.join(os.tmpdir(), 'shrink-')), heic, face] = process.argv.slice(2);
const SCREENS = { pc: { viewport: { width: 1280, height: 850 } }, phone: devices['Galaxy S9+'] };
fs.mkdirSync(shots, { recursive: true });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shrink-in-'));
const put = (name, bytes) => { const file = path.join(dir, name); fs.writeFileSync(file, bytes); return file; };
const MAGIC = { jpg: [0xff, 0xd8], png: [0x89, 0x50], webp: [0x52, 0x49], gif: [0x47, 0x49] };
const TYPES = ['keep', 'jpg', 'png', 'webp'];
const LIMITS = [['auto', 0], ['2000', 2e6], ['1000', 1e6], ['500', 5e5], ['200', 2e5], ['100', 1e5], ['own', 3e4]];
const BYS = { keep: (w, h) => [w, h], half: (w, h) => [w / 2, h / 2], width: (w, h, n) => [n, (h * n) / w], height: (w, h, n) => [(w * n) / h, n], long: (w, h, n) => (w > h ? [n, (h * n) / w] : [(w * n) / h, n]) };
const IDS = { p35: [413, 531], p34: [354, 472], p57: [591, 827], own: [300, 400] };

/** 찍은 방향(6 = 오른쪽으로 90도)과 카메라 이름을 적은 JPEG */
function sideways(jpeg) {
  const tiff = Buffer.concat([Buffer.from('49492a00080000000200', 'hex'), Buffer.from('0f010200080000002600000012010300010000000600000000000000', 'hex'), Buffer.from('CAMERA1\0', 'latin1')]);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), head, body, jpeg.subarray(2)]);
}
/** 저장한 것 → { 이름: 내용 } */
function opened(file) {
  if (!file.endsWith('.zip')) return { [path.basename(file)]: fs.readFileSync(file) };
  const to = fs.mkdtempSync(path.join(os.tmpdir(), 'shrink-out-'));
  execFileSync('python3', ['-I', '-m', 'zipfile', '-e', file, to]);
  const got = Object.fromEntries(fs.readdirSync(to).map((n) => [n, fs.readFileSync(path.join(to, n))]));
  fs.rmSync(to, { recursive: true });
  return got;
}

(async () => {
  const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } });
  let [bad, saves] = [0, 0];
  const check = (name, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', name, ok ? '' : more); };
  const maker = await browser.newPage();
  const draw = async (w, h, type, { clear = false, noise = false } = {}) => Buffer.from((await maker.evaluate(([a, b, t, c0, n]) => {
    const c = Object.assign(document.createElement('canvas'), { width: a, height: b });
    const x = c.getContext('2d');
    if (!c0) { const g = x.createLinearGradient(0, 0, a, b); g.addColorStop(0, '#3a7'); g.addColorStop(1, '#d96'); x.fillStyle = g; x.fillRect(0, 0, a, b); }
    x.fillStyle = '#25a'; for (let i = 0; i < 12; i += 1) x.fillRect((a * i) / 12, (b * (i % 5)) / 5, a / 24, b / 10);
    if (n) for (let y = 0; y < b; y += 4) for (let i = 0; i < a; i += 4) { x.fillStyle = `rgba(${(i * 37 + y * 91) % 255},${(i * 53 + y * 17) % 255},${(i * y) % 255},.35)`; x.fillRect(i, y, 4, 4); }
    return c.toDataURL(t, 0.95);
  }, [w, h, type, clear, noise])).split(',')[1], 'base64');
  /** 32×32 로 줄인 색과 크기. 흰 바탕에 놓고 봄 */
  const seen = async (bytes, rough = false) => maker.evaluate(async ([b, small]) => {
    const p = await createImageBitmap(await (await fetch(`data:application/octet-stream;base64,${b}`)).blob());
    const c = Object.assign(document.createElement('canvas'), { width: 32, height: 32 });
    const x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high';
    x.drawImage(p, 0, 0, 32, 32);
    const holes = x.getImageData(0, 0, 32, 32).data.some((v, i) => i % 4 === 3 && v < 100);
    x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, 32, 32);
    return { width: p.width, height: p.height, holes, dots: small ? [] : [...x.getImageData(0, 0, 32, 32).data] };
  }, [bytes.toString('base64'), rough]).catch(() => null);
  const apart = (a, b) => a.dots.reduce((n, v, i) => n + Math.abs(v - b.dots[i]), 0) / a.dots.length;

  /* 시험 사진 */
  const wide = await draw(1600, 1000, 'image/jpeg');
  const FILES = {
    '큰것.jpg': await draw(2400, 1800, 'image/jpeg', { noise: true }), '누운것.jpg': sideways(wide), '화면.png': await draw(1080, 2340, 'image/png'), '비친것.png': await draw(800, 600, 'image/png', { clear: true }),
    '웹.webp': await draw(900, 700, 'image/webp'), '작은.jpg': await draw(120, 90, 'image/jpeg'), '긴줄.png': await draw(5000, 40, 'image/png'), '점.png': await draw(1, 1, 'image/png'),
    ...(heic ? { 'IMG_0001.HEIC': fs.readFileSync(heic), '이름만.jpg': fs.readFileSync(heic) } : {}),
  };
  const paths = Object.fromEntries(Object.entries(FILES).map(([n, b]) => [n, put(n, b)]));
  const real = {}; // 바로 세운 원래 그림
  for (const [n, b] of Object.entries(FILES)) real[n] = await seen(b);
  paths['누운작은.jpg'] = put('누운작은.jpg', sideways(await maker.evaluate(() => { const c = Object.assign(document.createElement('canvas'), { width: 90, height: 60 }); const x = c.getContext('2d'); x.fillStyle = '#3a7'; x.fillRect(0, 0, 90, 60); return c.toDataURL('image/jpeg', 0.2); }).then((u) => Buffer.from(u.split(',')[1], 'base64'))));
  const broken = put('깨진것.jpg', Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]));
  const text = put('글.txt', Buffer.from('hello'));

  for (const [screen, { defaultBrowserType, ...device }] of Object.entries(SCREENS)) {
    const context = await browser.newContext({ ...device, locale: 'ko-KR', acceptDownloads: true });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /Error/.test(m.text()))) errors.push(m.text().slice(0, 200)); });
    page.on('dialog', (d) => d.accept());
    const ready = () => page.waitForFunction(() => !/바꾸는 중/.test(document.querySelector('#sum').textContent) && !document.querySelector('#busy').open, null, { timeout: 240000 });
    const begin = async (job, files) => {
      await page.goto(url);
      await page.waitForSelector('.pt.is-ready');
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click(`[data-job=${job}]`)]);
      await chooser.setFiles(files);
      await page.waitForSelector('#work:not([hidden])', { timeout: 240000 });
      await ready();
    };
    const pick = async (key, value) => {
      if (!(await page.isVisible(`[data-key=${key}]`))) await page.click('#extra summary');
      const field = page.locator(`[data-key=${key}]`);
      if (await field.evaluate((el) => el.tagName) === 'SELECT') await field.selectOption(String(value)); else { await field.fill(String(value)); await page.waitForTimeout(520); }
      await ready();
    };
    const save = async () => {
      const waiting = page.waitForEvent('download', { timeout: 60000 });
      waiting.catch(() => {});
      await page.click('#save');
      await page.waitForSelector('#result[open], dialog[open]');
      const direct = await Promise.race([waiting, page.waitForTimeout(1500).then(() => null)]);
      const file = direct ?? (await Promise.all([page.waitForEvent('download'), page.click('#doneSave')]))[0];
      const to = path.join(shots, `${saves += 1}-${file.suggestedFilename()}`);
      await file.saveAs(to);
      await page.keyboard.press('Escape');
      const got = opened(to);
      fs.rmSync(to);
      return got;
    };
    const rows = () => page.$$eval('#list li', (all) => all.map((li) => ({ name: li.querySelector('b').textContent, say: li.querySelector('.sk-got').innerText })));
    /** 저장한 파일마다: 형식·크기·용량·그림. want(이름, 너비, 높이) → [너비, 높이] */
    const verify = async (label, names, type, limit, want, sameLook = true) => {
      const list = await rows();
      const files = Object.entries(await save());
      const called = names.map((n) => n.replace(/\.[^.]+$/, ''));
      const wrong = [];
      if (list.length !== names.length || files.length !== names.length) wrong.push(`${names.length}장 가운데 ${files.length}장`);
      for (const [i, n] of names.entries()) {
        const file = names.length === 1 ? files[0] : files.find(([f]) => f.replace(/\.[^.]+$/, '') === called[i]);
        const row = file && list.find((r) => r.name === file[0]); // 목록에는 저장될 이름이 보임
        if (!file || !row) { wrong.push(`${n}: 없음`); continue; }
        const [fileName, bytes] = file;
        const kind = Object.keys(MAGIC).find((k) => MAGIC[k].every((v, j) => bytes[j] === v));
        const see = await seen(bytes);
        if (!see) { wrong.push(`${n}: 안 열림`); continue; }
        const expected = type === 'keep' ? (/png$/.test(n) ? 'png' : /webp$/.test(n) ? 'webp' : 'jpg') : type;
        if (kind !== expected || !fileName.endsWith(`.${kind}`)) wrong.push(`${n}: ${fileName} 속은 ${kind}, 바란 것 ${expected}`);
        const over = /더 줄일 수 없어요/.test(row.say);
        if (limit && bytes.length > limit && !over) wrong.push(`${n}: ${bytes.length} > ${limit}`);
        const orig = real[n] ?? { width: 0 };
        const size = want?.(orig.width, orig.height).map((v) => Math.max(1, Math.round(v)));
        if (size && orig.width && (see.width !== size[0] || see.height !== size[1])) wrong.push(`${n}: ${see.width}×${see.height}, 바란 것 ${size.join('×')}`);
        if (!row.say.includes(`${see.width}×${see.height}`)) wrong.push(`${n}: 화면에는 ${row.say.replace(/\n/g, ' ')}, 속은 ${see.width}×${see.height}`);
        if (sameLook && orig.dots && see.width > 3 && see.height > 3 && apart(orig, see) > 9) wrong.push(`${n}: 그림이 다름 ${apart(orig, see).toFixed(1)}`);
        if (sameLook && orig.holes && kind !== 'jpg' && !see.holes) wrong.push(`${n}: 비치던 곳이 막힘`);
      }
      check(`${screen} ${label}`, !wrong.length, wrong.join(' | '));
    };
    const pc = screen === 'pc';
    const all = Object.keys(FILES);
    const every = all.map((n) => paths[n]);

    /* 1. 용량 줄이기: 용량 × 형식, 그리고 크기 */
    await begin('light', every);
    await page.screenshot({ path: `${shots}/${screen}-light.png` });
    for (const type of pc ? TYPES : ['keep']) for (const [key, limit] of LIMITS) {
      if (type === 'jpg' && key === 'auto' && heic) for (const n of ['IMG_0001.HEIC', '이름만.jpg']) { await page.locator(`#list li:has(b[title="${n}"])`).getByRole('button', { name: '빼기' }).click(); all.splice(all.indexOf(n), 1); } // 풀기가 오래 걸려 한 바퀴만
      await pick('type', type);
      await pick('limit', key);
      if (key === 'own') await pick('ownLimit', '30');
      await verify(`용량 ${key} × ${type}`, all, type, limit);
    }
    await pick('limit', 'auto');
    await pick('type', 'keep');
    for (const by of Object.keys(BYS)) {
      await pick('by', by);
      if (!['keep', 'half'].includes(by)) await pick('to', 640);
      await verify(`크기 ${by}`, all, 'keep', 0, (w, h) => { const [a, b] = BYS[by](w, h, 640); return a > w ? [w, h] : [a, b]; });
    }

    all.splice(0, all.length, ...Object.keys(FILES));

    /* 2. 증명사진: 규격 × 용량 × 형식 */
    const few = ['큰것.jpg', '누운것.jpg', '비친것.png'];
    await begin('id', few.map((n) => paths[n]));
    await page.screenshot({ path: `${shots}/${screen}-id.png` });
    for (const type of pc ? TYPES : ['jpg']) for (const size of Object.keys(IDS)) for (const [key, limit] of [LIMITS[0], ...LIMITS.slice(3)]) {
      await pick('type', type);
      await pick('idSize', size);
      await pick('idLimit', key);
      if (key === 'own') await pick('ownLimit', '30');
      await verify(`증명사진 ${size} × ${key} × ${type}`, few, type, limit, () => IDS[size], false);
    }

    /* 3. HEIC·크기·형식: 형식 × 화질 × 크기 */
    for (const [job, names] of [['heic', heic ? ['IMG_0001.HEIC', '이름만.jpg', '작은.jpg'] : ['작은.jpg', '웹.webp']], ['size', all.filter((n) => n !== '이름만.jpg')], ['type', all.filter((n) => !/HEIC|이름만/.test(n))]]) {
      await begin(job, names.map((n) => paths[n]));
      if (job === 'size') await pick('by', 'keep');
      for (const type of pc ? TYPES : ['jpg']) for (const look of ['92', '80', '65']) { await pick('type', type); await pick('look', look); await verify(`${job} ${type} × 화질 ${look}`, names, type, 0, (w, h) => [w, h]); }
      if (job === 'size') for (const by of Object.keys(BYS)) for (const to of [1, 640, 99999]) {
        await pick('by', by);
        if (['keep', 'half'].includes(by)) { if (to !== 640) continue; } else await pick('to', to);
        await verify(`크기 ${by} ${to}`, names, pc ? 'webp' : 'jpg', 0, (w, h) => { const [a, b] = BYS[by](w, h, to); return a > w ? [w, h] : [a, b]; }, to !== 1);
      }
    }

    /* 4. 찍은 날·장소: 처음에는 빠지고, 고르면 남음. 눕혀 찍은 것은 바로 */
    await begin('light', [paths['누운것.jpg']]);
    let [bytes] = Object.values(await save());
    check(`${screen} 카메라 정보가 빠짐`, !bytes.includes('CAMERA1'));
    check(`${screen} 지웠다고 알림`, /장소 정보는 지웠어요/.test(await page.innerText('.sk-look')));
    await begin('light', [paths['누운작은.jpg']]);
    let [tiny] = Object.values(await save());
    let up = await seen(tiny);
    check(`${screen} 아주 작은 사진도 정보가 빠지고 바로 섬`, tiny.length <= fs.statSync(paths['누운작은.jpg']).size && !tiny.includes('CAMERA1') && up.width === 60 && up.height === 90, `${up?.width}×${up?.height} ${await page.innerText('#list')}`);
    await begin('light', [paths['누운것.jpg']]);
    await page.click('#extra summary');
    await page.check('#extra input[type=checkbox]');
    await ready();
    [bytes] = Object.values(await save());
    const stood = await seen(bytes);
    check(`${screen} 카메라 정보가 남고 바로 섬`, bytes.includes('CAMERA1') && stood.width === 1000 && stood.height === 1600, `${stood?.width}×${stood?.height}`);

    /* 5. 증명사진: 끌고 키우고, 여러 장 넘기고, 인화 크기 적힘 */
    await begin('id', face ? [face, paths['작은.jpg']] : [paths['큰것.jpg'], paths['작은.jpg']]);
    if (face) check(`${screen} 얼굴을 찾아 맞춤`, /얼굴을 가운데로 맞췄/.test(await page.innerText('#faceSay')));
    const look = () => page.evaluate(() => document.querySelector('#face').toDataURL());
    let before = await look();
    await page.fill('#zoom', '19');
    check(`${screen} 사진 크기 막대`, await look() !== before);
    before = await look();
    await page.locator('#face').scrollIntoViewIfNeeded();
    const box = await page.locator('#face').boundingBox();
    await page.mouse.move(box.x + 60, box.y + 60); await page.mouse.down(); await page.mouse.move(box.x + 90, box.y + 100, { steps: 4 }); await page.mouse.up();
    check(`${screen} 끌어서 옮김`, await look() !== before);
    before = await look();
    await page.focus('#face'); await page.keyboard.press('ArrowUp');
    check(`${screen} 화살표 자판으로 옮김`, await look() !== before);
    before = await look();
    await page.click('#next');
    check(`${screen} 다음 사진`, await look() !== before && await page.isDisabled('#next'));
    await page.waitForTimeout(520); await ready();
    check(`${screen} 작은 얼굴은 흐리다고 알림`, /얼굴이 작게 찍혀 흐려요/.test(await page.innerText('#list')));
    [bytes] = Object.values(await save());
    check(`${screen} 인화 크기 300dpi`, bytes.readUInt16BE(14) === 300 && bytes[13] === 1, bytes.subarray(0, 20).toString('hex'));

    /* 6. 견주기 */
    await begin('light', [paths['큰것.jpg'], paths['비친것.png']]);
    for (const n of [0, 1]) {
      await page.locator('#list button', { hasText: '화질 보기' }).nth(n).click();
      await page.waitForSelector('#compare[open]');
      const at = await page.evaluate(() => document.querySelector('#pairView').toDataURL());
      await page.fill('#slide', '10');
      const pic = await page.locator('#pair').boundingBox();
      const shown = () => page.evaluate(() => document.querySelector('#pairView').toDataURL());
      await page.mouse.click(pic.x + pic.width * 0.45, pic.y + pic.height * 0.3);
      const near = await shown();
      check(`${screen} 누른 곳이 커짐 ${n + 1}`, near !== at && /전체 보기/.test(await page.innerText('#closer')));
      await page.mouse.move(pic.x + 200, pic.y + 100); await page.mouse.down(); await page.mouse.move(pic.x + 80, pic.y + 60, { steps: 4 }); await page.mouse.up();
      check(`${screen} 크게 볼 때 끌어 옮김 ${n + 1}`, near !== await shown());
      check(`${screen} 견주기 ${n + 1}`, at !== await page.evaluate(() => document.querySelector('#pairView').toDataURL()));
      if (n === 0) await page.screenshot({ path: `${shots}/${screen}-compare.png` });
      await page.click('#pairClose');
    }

    /* 할 일을 바꿔도 사진은 그대로 */
    await begin('light', [paths['큰것.jpg'], paths['비친것.png']]);
    for (const job of ['id', 'heic', 'size', 'type', 'light']) {
      await page.selectOption('#jobPick', job); await page.waitForTimeout(300); await ready();
      check(`${screen} 할 일 바꾸기 ${job}`, (await rows()).length === 2 && await page.isEnabled('#save') && await page.isVisible('#faceBox') === (job === 'id'));
      if (job === 'type') check(`${screen} 비치던 곳이 흰색이 된다고 알림`, /흰색이 돼요/.test(await page.innerText('#list')));
    }
    /* 묶음을 하나씩 */
    const each = [];
    const catcher = (d) => each.push(d.suggestedFilename());
    page.on('download', catcher);
    await page.click('#save'); await page.waitForSelector('#done[open]');
    await page.waitForTimeout(1500); each.length = 0;
    await page.click('#doneEach'); await page.waitForTimeout(2500);
    page.off('download', catcher);
    check(`${screen} 저장한 뒤에는 닫기가 큰 단추`, await page.evaluate(() => document.querySelector('#done .pt-main').id === 'doneClose' && document.querySelectorAll('#done .pt-main').length === 1) && /큰것\.jpg/.test(await page.innerText('#doneName')));
    check(`${screen} 하나씩 저장`, each.length === 2 && each.includes('큰것.jpg'), each.join(', '));

    /* 7. 틀린 파일·이상한 숫자·빼기·처음으로 */
    await page.goto(url);
    await page.waitForSelector('.pt.is-ready');
    for (const [file, say] of [[broken, /깨진 사진/], [text, /사진 파일이 아니에요/]]) {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-job=light]')]);
      await chooser.setFiles(file);
      await page.waitForFunction((t) => new RegExp(t).test(document.querySelector('.pt').innerText), say.source, { timeout: 20000 }).then(() => check(`${screen} ${path.basename(file)} 알림`, true), () => check(`${screen} ${path.basename(file)} 알림`, false));
    }
    await begin('light', [paths['작은.jpg'], paths['웹.webp'], broken]);
    check(`${screen} 깨진 것만 빠지고 알림이 남음`, (await rows()).length === 2 && /깨진것\.jpg: 깨진 사진/.test(await page.innerText('#leftSay')));
    await pick('limit', 'own');
    for (const [typed, ok] of [['', false], ['가', false], ['0', false], ['-5', false], ['300', true], ['1.5MB', true], ['200 kb', true]]) {
      await pick('ownLimit', typed);
      check(`${screen} 용량 칸 '${typed}'`, await page.isDisabled('#save') !== ok && !/바꾸는 중/.test(await page.innerText('#list')), await page.innerText('#sum'));
    }
    await page.locator('#list button', { hasText: '빼기' }).first().click();
    check(`${screen} 한 장 빼기`, (await rows()).length === 1);
    await page.locator('#list button', { hasText: '빼기' }).first().click();
    check(`${screen} 다 빼면 처음 화면`, await page.isVisible('#start') && !(await page.isVisible('#bar')));
    const wide360 = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(`${screen} 옆으로 안 넘침`, wide360 <= 0, String(wide360));
    check(`${screen} 화면 오류 없음`, !errors.length, [...new Set(errors)].join(' / '));
    await context.close();
  }
  await browser.close();
  console.log(bad ? `나쁨 ${bad}` : `모두 좋음 (저장 ${saves}번)`, shots);
  process.exit(bad ? 1 : 0);
})();
