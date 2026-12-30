// 사진 가리기 도구를 끝까지 눌러 봄: LC_ALL=C.UTF-8 node automation/mark_walk.cjs <주소> [화면 넣을 폴더] [얼굴 사진]
// 사진 종류 × 그리는 것 × 색 × 굵기 × 모양을 모두 해 보고, 저장한 파일의 점을 세어 가려졌는지·나머지는 그대로인지 견줌
const { download } = require('./download.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const [url, shots = fs.mkdtempSync(path.join(os.tmpdir(), 'mark-')), face] = process.argv.slice(2);
const SCREENS = { phone: devices['Galaxy S9+'], pc: { viewport: { width: 1280, height: 850 } } };
fs.mkdirSync(shots, { recursive: true });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mark-in-'));
const put = (name, bytes) => { const file = path.join(dir, name); fs.writeFileSync(file, bytes); return file; };

const TALK = (n) => `<style>body{margin:0;background:#b2c7da;font:16px "Noto Sans CJK KR",sans-serif;width:360px}div{margin:12px}span{background:#fff;padding:8px 10px;display:inline-block;max-width:240px}</style>${'<div>박지훈</div><div><span>안녕하세요 의자 있나요?</span></div><div><span>번호는 010-2345-6789 입니다</span></div>'.repeat(n)}`;
const LABEL = '<style>body{margin:0;background:#fff;font:20px "Noto Sans CJK KR",sans-serif;padding:24px;line-height:2}</style>송장번호 6123-4567-8901<br>받는분 이서연<br>휴대폰 010-9876-5432<br>경기도 성남시 분당구 정자일로 95 104동 502호<br>주민번호 900101-2345678<br>품명 생활용품';

/** 세워서 봐야 하는 사진: 찍은 방향(6 = 오른쪽으로 90도)을 적은 JPEG */
function sideways(jpeg) {
  const tiff = Buffer.from('49492a0008000000010012010300010000000600000000000000', 'hex');
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), head, body, jpeg.subarray(2)]);
}

(async () => {
  const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } });
  let bad = 0;
  let saves = 0; // 받은 파일이 서로 덮어쓰지 않게
  const check = (name, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', name, ok ? '' : more); };

  /* 시험 사진 */
  const maker = await browser.newPage({ deviceScaleFactor: 3 });
  const draw = async (w, h, type, clear = false) => Buffer.from((await maker.evaluate(([a, b, t, c0]) => { const c = Object.assign(document.createElement('canvas'), { width: a, height: b }); const x = c.getContext('2d'); if (!c0) { const g = x.createLinearGradient(0, 0, a, b); g.addColorStop(0, '#3a7'); g.addColorStop(1, '#d96'); x.fillStyle = g; x.fillRect(0, 0, a, b); } x.fillStyle = '#25a'; for (let i = 0; i < 12; i += 1) x.fillRect((a * i) / 12, (b * (i % 5)) / 5, a / 24, b / 10); return c.toDataURL(t, 0.92); }, [w, h, type, clear])).split(',')[1], 'base64');
  const snap = async (html, name, width) => { await maker.setViewportSize({ width, height: 420 }); await maker.setContent(html); return put(name, await maker.screenshot({ fullPage: true })); };
  const wide = await draw(1600, 1000, 'image/jpeg');
  const PHOTOS = {
    가로: [put('가로.jpg', wide), 1600, 1000], 세로: [put('세로 사진.png', await draw(1000, 1500, 'image/png')), 1000, 1500], 긴캡처: [put('긴캡처.png', await draw(1080, 9000, 'image/png')), 1080, 9000],
    넓은것: [put('넓은것.png', await draw(5000, 500, 'image/png')), 5000, 500], 큰것: [put('큰것.jpg', await draw(6000, 4000, 'image/jpeg')), 5004, 3336], 작은것: [put('작은것.webp', await draw(120, 90, 'image/webp')), 120, 90],
    비친것: [put('비친것.png', await draw(800, 600, 'image/png', true)), 800, 600], 누운것: [put('누운것.jpg', sideways(wide)), 1000, 1600], 점하나: [put('점.png', await draw(1, 1, 'image/png')), 1, 1],
  };
  const talk = await snap(TALK(2), '대화.png', 360);
  const long = await snap(TALK(12), '긴대화.png', 360);
  const label = await snap(LABEL, '송장.png', 560);
  const broken = put('깨진것.jpg', Buffer.from('not a picture'));

  for (const [screen, { defaultBrowserType, ...device }] of Object.entries(SCREENS)) {
    const context = await browser.newContext({ ...device, locale: 'ko-KR', acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
    const errors = [];
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept());
    const load = async (files, job = 'hide') => {
      await page.goto(url);
      await page.waitForSelector('.is-ready');
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click(`[data-job=${job}]`)]);
      await chooser.setFiles(files);
      await page.waitForSelector('#work:not([hidden])', { timeout: 60000 });
      await idle();
    };
    const idle = async () => { await page.waitForTimeout(250); await page.waitForFunction(() => !document.querySelector('#busy').open, null, { timeout: 180000 }); await page.waitForTimeout(120); };
    const tool = (name) => page.click(`[data-tool=${name}]`);
    /** 사진의 0~1 자리 → 화면 자리 */
    const at = async (x, y) => { const r = await page.locator('#view').boundingBox(); return [r.x + r.width * x, r.y + r.height * y]; };
    const seen = async () => { // 긴 사진은 화면에 보이는 곳만 누를 수 있음
      return page.evaluate(() => { const v = document.querySelector('#view').getBoundingClientRect(); const s = document.querySelector('#stage').getBoundingClientRect(); const tools = document.querySelector('.mk-tools').getBoundingClientRect().bottom; const bar = document.querySelector('#bar').getBoundingClientRect().top; const top = Math.max(v.top, s.top, tools, 0); const low = Math.min(v.bottom, s.bottom, bar, innerHeight); return { y0: (top - v.top) / v.height, y1: (low - v.top) / v.height }; });
    };
    const drag = async (x0, y0, x1, y1) => {
      const { y0: a, y1: b } = await seen();
      const map = (y) => a + (b - a) * y;
      const [p, q] = [await at(x0, map(y0)), await at(x1, map(y1))];
      await page.mouse.move(...p); await page.mouse.down(); await page.mouse.move((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, { steps: 4 }); await page.mouse.move(...q, { steps: 4 }); await page.mouse.up();
      await page.waitForTimeout(60);
      return { x0, y0: map(y0), x1, y1: map(y1) };
    };
    const tap = async (x, y) => { const { y0, y1 } = await seen(); const [px, py] = await at(x, y0 + (y1 - y0) * y); await page.mouse.click(px, py); await page.waitForTimeout(80); return y0 + (y1 - y0) * y; };
    const save = async () => {
      const d = await download(page, () => page.click('#save'));
      saves += 1;
      const file = path.join(dir, `받은-${saves}-${d.suggestedFilename()}`);
      await d.saveAs(file);
      await page.waitForSelector('#done[open]');
      await page.click('#doneClose');
      return { file, name: d.suggestedFilename() };
    };
    /** 두 그림을 견줌: 네모 안에서 바뀐 점의 비율, 네모 밖(조금 띄움)에서 바뀐 점의 비율, 네모 안 색의 가짓수 */
    const compare = (a, b, box) => maker.evaluate(async ([one, two, r]) => {
      const open = async (src) => { const i = new Image(); i.src = src; await i.decode(); const c = Object.assign(document.createElement('canvas'), { width: i.naturalWidth, height: i.naturalHeight }); const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, c.width, c.height); };
      const [p, q] = [await open(one), await open(two)];
      if (p.width !== q.width || p.height !== q.height) return { size: [q.width, q.height], was: [p.width, p.height] };
      const [w, h] = [p.width, p.height];
      const edge = Math.max(w, h) * 0.012 + 3;
      let [inN, inC, outN, outC] = [0, 0, 0, 0];
      const colors = new Set();
      const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 400000)));
      for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
        const k = (y * w + x) * 4;
        const off = Math.abs(p.data[k] - q.data[k]) + Math.abs(p.data[k + 1] - q.data[k + 1]) + Math.abs(p.data[k + 2] - q.data[k + 2]) + Math.abs(p.data[k + 3] - q.data[k + 3]) > 60;
        if (r && x > r.x0 * w + edge && x < r.x1 * w - edge && y > r.y0 * h + edge && y < r.y1 * h - edge) { inN += 1; inC += off; colors.add((q.data[k] >> 4) * 256 + (q.data[k + 1] >> 4) * 16 + (q.data[k + 2] >> 4)); } else if (!r || x < r.x0 * w - edge || x > r.x1 * w + edge || y < r.y0 * h - edge || y > r.y1 * h + edge) { outN += 1; outC += off; }
      }
      return { size: [w, h], inside: inN ? inC / inN : 0, outside: outN ? outC / outN : 0, colors: colors.size };
    }, [`data:image/png;base64,${fs.readFileSync(a).toString('base64')}`, `data:image/png;base64,${fs.readFileSync(b).toString('base64')}`, box]);

    /* 1. 사진 종류마다: 크기·형식, 세 가지로 가리기, 그리기, 되돌리기 */
    for (const [kind, [file, w, h]] of Object.entries(PHOTOS)) {
      await load(file);
      const plain = await save();
      const same = await compare(plain.file, plain.file, null);
      check(`${screen} ${kind}: 크기 그대로`, Math.abs(same.size[0] - w) <= 6 && Math.abs(same.size[1] - h) <= 6, JSON.stringify(same));
      check(`${screen} ${kind}: 형식`, /\.jpg$/.test(plain.name) === /\.jpg$/.test(file) && /_편집\./.test(plain.name.normalize('NFC')), plain.name);
      if (kind === '점하나') continue;
      if (kind !== '큰것') { const first = await compare(file, plain.file, null); check(`${screen} ${kind}: 손대지 않은 사진은 그대로`, first.outside < 0.002, JSON.stringify(first)); }
      for (const look of ['mosaic', 'solid', 'smile']) {
        await tool('hide');
        await page.click(`[data-look=${look}]`);
        const box = await drag(0.2, 0.2, 0.7, 0.8);
        const out = await compare(plain.file, (await save()).file, box);
        check(`${screen} ${kind}: ${look} 로 가림`, (look === 'solid' ? out.colors === 1 && out.inside > (kind === '비친것' ? 0.9 : 0.95) : look === 'smile' ? out.inside > 0.5 : out.inside > 0.02) && out.outside < 0.01 + (look === 'smile' ? 0.3 : 0), JSON.stringify(out));
        await page.click('#erase');
        const back = await compare(plain.file, (await save()).file, null);
        check(`${screen} ${kind}: ${look} 지우면 원래대로`, back.outside < 0.002, JSON.stringify(back));
      }
      for (const name of ['arrow', 'box', 'pen']) {
        await tool(name);
        const box = await drag(0.25, 0.25, 0.7, 0.75);
        const out = await compare(plain.file, (await save()).file, null);
        check(`${screen} ${kind}: ${name} 그려짐`, out.outside > 0.0005 && out.outside < 0.6, JSON.stringify([out, box]));
        await page.click('#undo');
      }
      await tool('number');
      await tap(0.3, 0.4); await tap(0.6, 0.6);
      check(`${screen} ${kind}: 번호`, (await compare(plain.file, (await save()).file, null)).outside > 0.0003);
      await page.click('#undo'); await page.click('#undo');
      await tool('text');
      await tap(0.4, 0.5);
      await page.fill('#words', '여기를 누르세요\n둘째 줄');
      await page.click('#write .pt-main');
      check(`${screen} ${kind}: 글씨`, (await compare(plain.file, (await save()).file, null)).outside > 0.0005);
      await page.click('#undo');
      check(`${screen} ${kind}: 다 되돌리면 원래대로`, (await compare(plain.file, (await save()).file, null)).outside < 0.002);
    }

    /* 2. 색 × 굵기 × 그리는 것 */
    await load(PHOTOS.가로[0], 'arrow');
    const plain = await save();
    for (const name of ['arrow', 'box', 'pen', 'number', 'text']) {
      const amounts = {};
      for (const color of ['red', 'yellow', 'blue', 'black', 'white']) for (let size = 0; size < 3; size += 1) {
        await tool(name);
        await page.click(`[data-color=${color}]`);
        if (name === 'number') await tap(0.5, 0.5);
        else if (name === 'text') { await tap(0.5, 0.5); await page.fill('#words', '글씨 😀 abc'); await page.click('#write .pt-main'); } else await drag(0.25, 0.25, 0.7, 0.75);
        const size1 = await page.innerText('#size');
        const { outside } = await compare(plain.file, (await save()).file, null);
        (amounts[size1] ??= []).push(outside);
        await page.click('#undo');
        await tool(name);
        await page.click('#size');
      }
      const mean = Object.entries(amounts).map(([k, v]) => [k, v.reduce((a, b) => a + b) / v.length]);
      const of = (word) => mean.find(([k]) => k.endsWith(word))?.[1] ?? 0;
      check(`${screen} ${name}: 색 5 × 굵기 3, 굵을수록 큼`, mean.length === 3 && Math.min(...Object.values(amounts).flat()) > 0.0004 && Math.max(of('가늘게'), of('작게')) < of('보통') && of('보통') < Math.max(of('굵게'), of('크게')), JSON.stringify(mean));
    }

    /* 3. 옮기기·크기 바꾸기·자르기·돌리기 */
    await load(PHOTOS.가로[0]);
    await page.click('[data-look=solid]');
    await drag(0.2, 0.2, 0.4, 0.4);
    await drag(0.3, 0.3, 0.6, 0.6); // 고른 것을 끌면 옮겨짐
    const movedTo = await compare(plain.file, (await save()).file, { x0: 0.5, y0: 0.5, x1: 0.7, y1: 0.7 });
    check(`${screen} 끌어서 옮기기`, movedTo.colors === 1 && movedTo.outside < 0.01, JSON.stringify(movedTo));
    await drag(0.7, 0.7, 0.9, 0.9);
    const bigger = await compare(plain.file, (await save()).file, { x0: 0.5, y0: 0.5, x1: 0.9, y1: 0.9 });
    check(`${screen} 모서리로 키우기`, bigger.colors === 1 && bigger.outside < 0.01, JSON.stringify(bigger));
    await page.focus('#frame'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Delete');
    check(`${screen} 자판으로 지우기`, await page.locator('#erase').isHidden());
    await tool('hide');
    await drag(0.1, 0.1, 0.3, 0.3);
    await tool('crop');
    await page.waitForTimeout(150);
    await drag(0.08, 0.08, 0.5, 0.5);
    await page.click('#cropGo');
    const cropped = (await compare(plain.file, (await save()).file, null)).size;
    check(`${screen} 자르기`, Math.abs(cropped[0] - 1600 * 0.42) < 25 && Math.abs(cropped[1] - 420) < 25, String(cropped));
    await page.click('#undo');
    check(`${screen} 자르기 되돌리기`, String((await compare(plain.file, (await save()).file, null)).size) === '1600,1000');
    await tool('crop');
    for (let i = 1; i <= 4; i += 1) { await tool('crop'); await page.click('#turn'); await page.click('#cropNo'); const { size } = await compare(plain.file, (await save()).file, null); check(`${screen} ${i}번 돌리기`, String(size) === (i % 2 ? '1000,1600' : '1600,1000'), String(size)); }
    const round = await compare(plain.file, (await save()).file, { x0: 0.1, y0: 0.1, x1: 0.3, y1: 0.3 });
    check(`${screen} 한 바퀴 돌리면 가린 곳도 제자리`, round.colors === 1 && round.outside < 0.01, JSON.stringify(round));

    /* 방문자 10명이 막혔던 곳 (12/30) */
    await load(PHOTOS.가로[0]);
    const same = async (name, was) => check(`${screen} ${name}`, (await compare(was.file, (await save()).file, null)).outside < 0.002);
    await page.click('[data-look=smile]'); await drag(0.1, 0.1, 0.3, 0.4);
    const smiling = await save();
    await tool('hide'); await page.click('[data-look=mosaic]');
    await same('다음에 그릴 모양을 바꿔도 이미 가린 곳은 그대로', smiling);
    await page.click('#undo'); await page.keyboard.press('Control+Shift+z');
    await same('Ctrl+Shift+Z 는 다시 하기', smiling);
    await page.click('#undo'); await page.click('#redo');
    await same('다시 하기 단추', smiling);
    await tool('number'); await tap(0.5, 0.5);
    await tool('pick'); await drag(0.5, 0.5, 0.8, 0.8);
    const dragged = await compare(smiling.file, (await save()).file, { x0: 0.7, y0: 0.7, x1: 0.9, y1: 0.9 });
    check(`${screen} 번호를 고르지 않고 바로 끌어 옮김`, dragged.inside > 0.01 && dragged.outside < 0.001, JSON.stringify(dragged));
    await tool('text'); await tap(0.9, 0.5);
    check(`${screen} 글씨 창에 바로 칠 수 있음`, await page.evaluate(() => document.activeElement.id === 'words'));
    await page.keyboard.type('아주 긴 글씨를 적어도 사진 밖으로 나가지 않아야 합니다 그래야 잘리지 않고 다 읽힙니다');
    await page.click('#write .pt-main');
    const inFrame = () => page.evaluate(() => { const [a, b] = ['#frame', '#view'].map((s) => document.querySelector(s).getBoundingClientRect()); return a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1; });
    check(`${screen} 긴 글씨가 사진 안에`, await inFrame());
    await tool('crop'); await page.click('#square'); await page.click('#cropGo');
    const [sw, sh] = (await compare((await save()).file, (await save()).file, null)).size;
    check(`${screen} 정사각형으로 자르기`, Math.abs(sw - sh) < 3, `${sw}×${sh}`);
    const [more] = await Promise.all([page.waitForEvent('filechooser'), page.click('#more')]);
    await more.setFiles(PHOTOS.작은것[0]); await idle();
    await page.click('#undo');
    check(`${screen} 사진을 더 넣은 뒤 되돌려도 사진은 남음`, /\/ 2$/.test(await page.innerText('#count')));
    // 여러 장: 되돌리면 바뀐 사진을 보여 주고, 새 사진을 넣으면 옛 '다시 하기'는 사라짐
    await load([PHOTOS.가로[0], PHOTOS.작은것[0]]);
    const where = () => page.innerText('#count');
    await tool('hide'); await drag(0.2, 0.2, 0.5, 0.5);
    await page.click('#next'); await tool('hide'); await drag(0.2, 0.2, 0.5, 0.5);
    await page.click('#prev'); await page.click('#undo');
    check(`${screen} 되돌리면 바뀐 사진이 보임`, /2 \/ 2$/.test(await where()), await where());
    await page.click('#prev'); await page.click('#redo');
    check(`${screen} 다시 해도 바뀐 사진이 보임`, /2 \/ 2$/.test(await where()), await where());
    await page.click('#undo');
    const [again] = await Promise.all([page.waitForEvent('filechooser'), page.click('#more')]);
    await again.setFiles(PHOTOS.작은것[0]); await idle();
    check(`${screen} 새 사진을 넣으면 다시 하기가 사라짐`, await page.isHidden('#redo'));
    // 화살표를 잇달아 눌러도 되돌리기 한 번
    await load(PHOTOS.가로[0]);
    await tool('hide'); await drag(0.2, 0.2, 0.5, 0.5);
    const still = await save();
    await tool('pick'); await tap(0.3, 0.3);
    for (let i = 0; i < 4; i += 1) await page.keyboard.press('ArrowRight');
    check(`${screen} 화살표로 옮겨짐`, (await compare(still.file, (await save()).file, null)).outside > 0.001);
    await page.click('#undo');
    await same('화살표 여러 번은 한 번에 되돌아감', still);
    await tool('crop');
    check(`${screen} 자를 때 빨간 단추는 하나`, await page.locator('.mk .pt-main:visible').count() === 1);
    await page.click('#square');
    check(`${screen} 자를 때 사진이 다 보임`, await page.evaluate(() => { const v = document.querySelector('#view').getBoundingClientRect(); const s = document.querySelector('#stage').getBoundingClientRect(); return v.bottom <= s.bottom + 1 && s.bottom <= innerHeight; }));

    await load(PHOTOS.긴캡처[0]);
    const topOf = () => page.evaluate(() => document.querySelector('#stage').scrollTop);
    await page.click('#flip [data-to="1"]'); await page.waitForTimeout(600);
    check(`${screen} 긴 사진 아래로`, await topOf() > 50);
    check(`${screen} '아래로'가 저장 막대에 안 가림`, await page.evaluate(() => document.querySelector('#flip').getBoundingClientRect().bottom <= document.querySelector('#bar').getBoundingClientRect().top));
    for (let i = 0; i < 60 && await page.isEnabled('#flip [data-to="1"]'); i += 1) { await page.click('#flip [data-to="1"]'); await page.waitForTimeout(350); }
    check(`${screen} 단추로 맨 아래까지`, await page.isDisabled('#flip [data-to="1"]') && await topOf() > 1000, String(await topOf()));

    /* 4. 여러 장·못 여는 파일·붙여넣기·복사 */
    await load([PHOTOS.가로[0], broken, PHOTOS.세로[0], PHOTOS.작은것[0], PHOTOS.가로[0]]);
    check(`${screen} 못 여는 파일은 빼고 넣음`, /사진 1 \/ 4/.test(await page.innerText('#count')) && /깨진것/.test((await page.innerText('#toast')).normalize('NFC')));
    for (let i = 0; i < 3; i += 1) { await drag(0.2, 0.2, 0.6, 0.6); await page.click('#next'); }
    const zip = await save();
    check(`${screen} 여러 장은 묶음으로`, /4장\.zip$/.test(zip.name.normalize('NFC')) && fs.statSync(zip.file).size > 20000, zip.name);
    await page.click('#more', { noWaitAfter: true }).catch(() => {});
    if (await page.locator('#copy').isVisible()) {
      await page.click('#copy');
      await page.waitForTimeout(600);
      const kinds = await page.evaluate(async () => (await navigator.clipboard.read()).flatMap((i) => i.types));
      check(`${screen} 복사`, kinds.includes('image/png'), String(kinds));
    }
    await page.goto(url); await page.waitForSelector('.is-ready');
    await page.evaluate(async (src) => { const blob = await (await fetch(src)).blob(); const d = new DataTransfer(); d.items.add(new File([blob], 'image.png', { type: 'image/png' })); dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true })); }, `data:image/png;base64,${fs.readFileSync(PHOTOS.세로[0]).toString('base64')}`);
    await page.waitForSelector('#work:not([hidden])'); await idle();
    check(`${screen} 붙여넣기`, true);

    /* 5. 글자 찾기: 저장한 그림을 다시 읽어 번호가 남았는지 봄 */
    for (const [name, file, gone, stay] of [['대화', talk, ['2345', '박지훈'], ['안녕하세요']], ['긴 대화', long, ['2345', '박지훈'], ['안녕하세요']], ['송장', label, ['4567', '이서연', '9876', '정자일로', '2345678'], ['생활용품']]]) {
      await load(file, 'secret');
      await page.screenshot({ path: path.join(shots, `${screen}-${name}.png`) });
      const saved = await save();
      const left = await page.evaluate(async ([src, base]) => { const { readWords } = await import(`${base}mark/js/read.js`); const i = new Image(); i.src = src; await i.decode(); const c = Object.assign(document.createElement('canvas'), { width: i.naturalWidth, height: i.naturalHeight }); c.getContext('2d').drawImage(i, 0, 0); return (await readWords(c)).map((w) => w.text).join(' '); }, [`data:image/png;base64,${fs.readFileSync(saved.file).toString('base64')}`, `${new URL(url).origin}/wp-content/themes/first-lab/tools/`]);
      check(`${screen} ${name}: 번호·이름이 남지 않음`, gone.every((g) => !left.includes(g)) && stay.every((s) => left.includes(s)), left.slice(0, 300));
    }
    await load(talk, 'secret');
    const count = () => page.evaluate(() => document.querySelector('#undo').disabled);
    await page.click('#undo');
    check(`${screen} 찾은 것 되돌리기`, await count());
    check(`${screen} 되돌리면 안내도 되돌아감`, !/가렸어요/.test(await page.innerText('#say')), await page.innerText('#say'));
    await page.click('#redo');
    const covered = await save();
    const spot = await page.evaluate(async (base) => { const { book } = await import(`${base}mark/js/pages.js`); const [p] = book.pages; const s = p.shapes[0]; return [(s.x + s.w / 2) / p.base.width, (s.y + s.h / 2) / p.base.height]; }, `${new URL(url).origin}/wp-content/themes/first-lab/tools/`);
    const press = async () => { const [x, y] = await at(...spot); await page.mouse.click(x, y); await page.waitForTimeout(100); };
    await press();
    check(`${screen} 가린 번호를 누르면 풀림`, (await compare(covered.file, (await save()).file, null)).outside > 0.0005);
    await press();
    check(`${screen} 다시 누르면 가려짐`, (await compare(covered.file, (await save()).file, null)).outside < 0.0005);

    /* 6. 얼굴 */
    if (face) {
      await load([face, PHOTOS.가로[0]], 'face');
      const say = await page.innerText('#say');
      check(`${screen} 얼굴 찾기`, /얼굴 \d+개를 가렸어요\. 1장에서는 못 찾았/.test(say), say);
      await page.screenshot({ path: path.join(shots, `${screen}-얼굴.png`) });
      for (const look of ['smile', 'solid', 'mosaic']) await page.click(`[data-look=${look}]`);
    }
    await load(PHOTOS.가로[0], 'face');
    check(`${screen} 얼굴이 없으면 손으로`, /찾지 못했어요/.test(await page.innerText('#say')) && await page.getAttribute('[data-tool=hide]', 'aria-pressed') === 'true');

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(`${screen} 옆으로 넘치지 않음`, overflow <= 0, String(overflow));
    check(`${screen} 화면 오류 없음`, !errors.length, errors.join(' / '));
    await context.close();
  }
  await browser.close();
  console.log(bad ? `나쁨 ${bad}곳` : `모두 좋음 (저장 ${saves}번)`, shots);
  process.exit(bad ? 1 : 0);
})();
