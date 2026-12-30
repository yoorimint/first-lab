// 사진 화질 개선 도구를 끝까지 눌러 봄: LC_ALL=C.UTF-8 node automation/upscale_walk.cjs <주소> [화면 넣을 폴더] [HEIC 사진] [gpu]
// 사진 종류 × 크기 × 모델 × 형식을 해 보고, 저장한 파일을 다시 열어 크기·형식·그림·투명을 봄. gpu 를 적으면 가짜 그래픽 칩으로 한 장 더
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const [url, shots = fs.mkdtempSync(path.join(os.tmpdir(), 'upscale-')), heic, gpu] = process.argv.slice(2);
const SCREENS = { pc: { viewport: { width: 1280, height: 850 } }, phone: devices['Galaxy S9+'] };
const MOST = 16e6;
fs.mkdirSync(shots, { recursive: true });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'upscale-in-'));
const put = (name, bytes) => { const file = path.join(dir, name); fs.writeFileSync(file, bytes); return file; };

(async () => {
  const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } });
  let [bad, saves] = [0, 0];
  const check = (name, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', name, ok ? '' : more); };
  const maker = await browser.newPage();
  const draw = async (w, h, type, clear = false) => Buffer.from((await maker.evaluate(([a, b, t, holes]) => {
    const c = Object.assign(document.createElement('canvas'), { width: a, height: b });
    const x = c.getContext('2d');
    if (!holes) { const g = x.createLinearGradient(0, 0, a, b); g.addColorStop(0, '#3a7'); g.addColorStop(1, '#d96'); x.fillStyle = g; x.fillRect(0, 0, a, b); }
    x.fillStyle = '#25a'; for (let i = 0; i < 6; i += 1) { x.beginPath(); x.arc((a * (i + 0.5)) / 6, (b * ((i % 3) + 0.5)) / 3, Math.max(1, a / 16), 0, 7); x.fill(); }
    return c.toDataURL(t, 0.7);
  }, [w, h, type, clear])).split(',')[1], 'base64');
  const seen = (bytes) => maker.evaluate(async (b) => {
    const p = await createImageBitmap(await (await fetch(`data:application/octet-stream;base64,${b}`)).blob());
    const c = Object.assign(document.createElement('canvas'), { width: 24, height: 24 });
    const x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high';
    x.drawImage(p, 0, 0, 24, 24);
    const holes = x.getImageData(0, 0, 24, 24).data.some((v, i) => i % 4 === 3 && v < 100);
    x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, 24, 24);
    return { width: p.width, height: p.height, holes, dots: [...x.getImageData(0, 0, 24, 24).data] };
  }, bytes.toString('base64')).catch(() => null);
  const apart = (a, b) => a.dots.reduce((n, v, i) => n + Math.abs(v - b.dots[i]), 0) / a.dots.length;

  const FILES = { '사진.jpg': await draw(200, 140, 'image/jpeg'), '비친것.png': await draw(150, 150, 'image/png', true), '웹.webp': await draw(170, 170, 'image/webp'), '긴줄.png': await draw(500, 9, 'image/png'), '점.png': await draw(1, 1, 'image/png') };
  const paths = Object.fromEntries(Object.entries(FILES).map(([n, b]) => [n, put(n, b)]));
  const real = {};
  for (const [n, b] of Object.entries(FILES)) real[n] = await seen(b);
  const big = put('큰것.jpg', await draw(3000, 2000, 'image/jpeg'));
  const middle = put('가운데.jpg', await draw(1000, 800, 'image/jpeg'));
  const broken = put('깨진것.jpg', Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]));
  const text = put('글.txt', Buffer.from('hello'));

  for (const [screen, { defaultBrowserType, ...device }] of Object.entries(SCREENS)) {
    if (process.env.ONLY && process.env.ONLY !== screen) continue; // 한 화면만: ONLY=phone
    const context = await browser.newContext({ ...device, locale: 'ko-KR', acceptDownloads: true });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /Error/.test(m.text()))) errors.push(m.text().slice(0, 200)); });
    page.on('dialog', (d) => d.accept());
    const done = async () => { await page.waitForTimeout(150); await page.waitForFunction(() => /^다 됐어요|못했어요/.test(document.querySelector('#sum').textContent), null, { timeout: 400000 }); };
    const choose = async (button, file) => { const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click(button)]); await chooser.setFiles(file); };
    const open = async () => { await page.goto(url); await page.waitForSelector('.pt.is-ready'); };
    const begin = async (job, file) => { await open(); await choose(`[data-job=${job}]`, file); if (job !== 'part') { await page.waitForSelector('#work:not([hidden])', { timeout: 60000 }); await done(); } };
    const save = async () => {
      const [file] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
      const to = path.join(shots, `${saves += 1}-${file.suggestedFilename()}`);
      await file.saveAs(to);
      await page.keyboard.press('Escape');
      const bytes = fs.readFileSync(to);
      fs.rmSync(to);
      return { name: file.suggestedFilename(), bytes, see: await seen(bytes) };
    };
    const picture = () => page.evaluate(() => document.querySelector('#pairView').toDataURL());

    /* 1. 사진 × 모델 × 크기 × 형식 */
    for (const [n, file] of Object.entries(paths)) {
      const orig = real[n];
      await begin('photo', file);
      check(`${screen} ${n} 처음 형식`, await page.inputValue('#type') === (orig.holes ? 'png' : 'jpg'));
      if (n === '사진.jpg') await page.screenshot({ path: `${shots}/${screen}-work.png` });
      await page.click('#extra summary');
      for (const kind of ['photo', 'drawing', 'letters']) for (const times of [1, 2, 4]) {
        await page.selectOption('#kind', kind); await page.selectOption('#times', String(times)); await done();
        for (const type of ['jpg', 'png']) {
          await page.selectOption('#type', type);
          const { name, bytes, see } = await save();
          const wrong = [];
          if (!see) wrong.push('안 열림');
          else {
            if (see.width !== orig.width * times || see.height !== orig.height * times) wrong.push(`${see.width}×${see.height}`);
            if ((bytes[0] === 0xff) !== (type === 'jpg') || !name.endsWith(`.${type}`)) wrong.push(`형식 ${name}`);
            if (see.holes !== (type === 'png' && orig.holes)) wrong.push(`비치는 곳 ${see.holes}`);
            if (kind !== 'letters' && orig.width > 9 && orig.height > 9 && apart(orig, see) > 12) wrong.push(`그림이 다름 ${apart(orig, see).toFixed(1)}`);
          }
          check(`${screen} ${n} × ${kind} × ${times} × ${type}`, !wrong.length, wrong.join(' | '));
        }
      }
    }

    /* 비치는 그림: 원래 없던 밝은 테가 가장자리에 안 생김 */
    await begin('drawing', paths['비친것.png']);
    const halo = await maker.evaluate(async (b) => { const p = await createImageBitmap(await (await fetch(`data:image/png;base64,${b}`)).blob()); const c = Object.assign(document.createElement('canvas'), { width: p.width, height: p.height }); const x = c.getContext('2d'); x.drawImage(p, 0, 0); const { data } = x.getImageData(0, 0, c.width, c.height); let n = 0; for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 20 && Math.min(data[i], data[i + 1], data[i + 2]) > 110) n += 1; return n; }, (await save()).bytes.toString('base64'));
    check(`${screen} 비치는 그림에 흰 테 없음`, halo === 0, `${halo}점`);

    /* 2. 세기: 0 이면 원래 것, 바꿔도 다시 안 기다림 */
    await begin('drawing', paths['사진.jpg']);
    check(`${screen} 그림으로 시작`, await page.inputValue('#kind') === 'drawing');
    const full = await picture();
    await page.fill('#strong', '0');
    check(`${screen} 세기 0`, await picture() !== full && await page.isEnabled('#save'));
    await page.fill('#strong', '100');
    check(`${screen} 세기 100 으로 되돌림`, await picture() === full);

    /* 3. 견주기 */
    await page.fill('#slide', '10');
    await page.locator('#pair').scrollIntoViewIfNeeded();
    const box = await page.locator('#pair').boundingBox();
    check(`${screen} 막대로 견주기`, await picture() !== full);
    await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.5);
    check(`${screen} 누르면 커짐`, /전체 보기/.test(await page.innerText('#closer')));
    await page.click('#closer');
    check(`${screen} 다시 전체`, /크게 보기/.test(await page.innerText('#closer')));

    /* 4. 한 부분 고르기: 끌기, 전체, 닫기 */
    await begin('part', middle);
    await page.waitForSelector('#cut[open]');
    check(`${screen} 고르기 전에는 못 누름`, await page.isDisabled('#cutGo'));
    const cut = await page.locator('#cutView').boundingBox();
    const at = (x, y) => [cut.x + cut.width * x, cut.y + cut.height * y];
    await page.mouse.move(...at(0.2, 0.25)); await page.mouse.down(); await page.mouse.move(...at(0.4, 0.5), { steps: 5 }); await page.mouse.up();
    const after = await page.locator('#cutView').boundingBox();
    check(`${screen} 그리는 동안 사진이 안 밀림`, Math.abs(after.y - cut.y) < 1, `${cut.y} → ${after.y}`);
    await page.screenshot({ path: `${shots}/${screen}-cut.png` });
    await page.click('#cutGo'); await page.waitForSelector('#work:not([hidden])'); await done();
    const part = await save();
    check(`${screen} 한 부분`, Math.abs(part.see.width - 800) < 24 && Math.abs(part.see.height - 800) < 24, `${part.see.width}×${part.see.height}`);
    await page.click('#part'); await page.waitForSelector('#cut[open]'); await page.focus('#cutView'); await page.keyboard.press('ArrowRight');
    check(`${screen} 자판으로 고름`, await page.isEnabled('#cutGo'));
    await page.click('#cutSquare');
    check(`${screen} 가운데 정사각형`, /800×800/.test(await page.innerText('#cutSay')), await page.innerText('#cutSay'));
    await page.keyboard.press('Escape');
    check(`${screen} 고르기를 닫으면 그대로`, /다 됐어요/.test(await page.innerText('#sum')));

    await open(); await choose('[data-job=part]', middle); await page.waitForSelector('#cut[open]'); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    check(`${screen} 첫 화면에서 고르기를 닫으면 안 시작함`, await page.isVisible('#start') && await page.isHidden('#work'));

    /* 5. 큰 사진: 도는 중에 바꾸기, 꼼꼼히, 16백만 화소를 넘지 않음 */
    await open(); await choose('[data-job=photo]', big);
    await page.waitForFunction(() => /다듬는 중 \d/.test(document.querySelector('#sum').textContent), null, { timeout: 90000 });
    check(`${screen} 도는 동안 저장은 잠김`, await page.isDisabled('#save'));
    await page.selectOption('#kind', 'drawing'); await done();
    check(`${screen} 큰 사진 안내와 꼼꼼히`, /빠르게 다듬었어요/.test(await page.innerText('#note')) && /cm까지 또렷/.test(await page.innerText('#paper')) && await page.isVisible('#care'), await page.innerText('#note'));
    await page.selectOption('#times', '4'); await done();
    const huge = await save();
    check(`${screen} 너무 크지 않게`, huge.see.width * huge.see.height <= MOST && huge.see.width > 4000 && Math.abs(huge.see.width / huge.see.height - 1.5) < 0.01, `${huge.see.width}×${huge.see.height}`);
    if (screen === 'pc') { await page.click('#care'); await done(); check(`${screen} 꼼꼼히 다듬음`, await page.isHidden('#care')); }

    /* 6. HEIC, 틀린 파일, 다른 사진 */
    if (heic) { await choose('#other', heic); await page.waitForTimeout(500); await page.waitForFunction(() => !document.querySelector('#busy').open, null, { timeout: 60000 }); await page.selectOption('#kind', 'drawing'); await done(); check(`${screen} 아이폰 사진`, (await save()).name.endsWith('_또렷하게.jpg')); }
    for (const [file, sayWhat] of [[broken, '깨진 사진'], [text, '사진 파일이 아니에요']]) {
      await open(); await choose('[data-job=photo]', file);
      await page.waitForFunction((t) => document.querySelector('.pt').innerText.includes(t), sayWhat, { timeout: 20000 }).then(() => check(`${screen} ${path.basename(file)} 알림`, true), () => check(`${screen} ${path.basename(file)} 알림`, false));
    }
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(`${screen} 옆으로 안 넘침`, over <= 0, String(over));
    check(`${screen} 화면 오류 없음`, !errors.length, [...new Set(errors)].join(' / '));
    await context.close();
  }
  await browser.close();

  /* 7. 그래픽 칩: 진짜가 없으므로 소프트웨어로 흉내 냄 (느려서 한 조각만) */
  if (gpu) {
    const other = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' }, args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan'] });
    const page = await other.newPage();
    const asked = [];
    page.on('request', (r) => asked.push(r.url()));
    await page.route('**/upscale/js/worker.js*', async (route) => { const got = await route.fetch(); await route.fulfill({ response: got, body: (await got.text()).replace('adapter.info?.isFallbackAdapter', 'false') }); });
    await page.goto(url); await page.waitForSelector('.pt.is-ready');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-job=drawing]')]);
    await chooser.setFiles(paths['비친것.png']);
    await page.waitForFunction(() => /^다 됐어요|못했어요/.test(document.querySelector('#sum').textContent), null, { timeout: 600000 });
    check('그래픽 칩으로 다듬음', /^다 됐어요/.test(await page.innerText('#sum')) && asked.some((u) => /ort\.webgpu\.wasm/.test(u)) && !asked.some((u) => /ort\.wasm\.gz/.test(u)), await page.innerText('#sum'));
    await page.screenshot({ path: `${shots}/gpu.png` });
    await other.close();
  }
  console.log(bad ? `나쁨 ${bad}` : `모두 좋음 (저장 ${saves}번)`, shots);
  process.exit(bad ? 1 : 0);
})();
