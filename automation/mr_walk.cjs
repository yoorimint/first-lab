// 노래 목소리 빼기 도구를 실제 브라우저로 끝까지 눌러 봄: LC_ALL=C.UTF-8 node automation/mr_walk.cjs <주소> [둘 폴더]
// 예시 노래 → 가르기 → 듣기·키 바꾸기 → MP3 저장 → MR 과 목소리 따로(WAV). 하나라도 이상하면 '나쁨'과 종료코드 1
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const [url, dir = path.join(os.tmpdir(), 'mr-walk')] = process.argv.slice(2);
fs.mkdirSync(dir, { recursive: true });
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, more); };

async function walk(browser, name, option) {
  const page = await (await browser.newContext({ locale: 'ko-KR', ...option })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  for (const [file, says] of [['그림.jpg', '사진이에요'], ['깨진.mp3', '깨졌거나']]) {
    await page.setInputFiles('#file', { name: file, mimeType: file.endsWith('jpg') ? 'image/jpeg' : 'audio/mpeg', buffer: Buffer.from('노래 아님') });
    await page.waitForSelector('#why:not([hidden])');
    check(`${name} 잘못 넣은 ${file}`, (await page.innerText('#why')).includes(says) && await page.isVisible('#pickFile') && !await page.isVisible('#toast'), await page.innerText('#why'));
    await page.evaluate(() => { document.getElementById('why').hidden = true; });
  }
  await page.click('#trySample');
  await page.waitForFunction(() => /빼는 중 \d/.test(document.getElementById('busyText').textContent), null, { timeout: 60000 });
  const pressed = Date.now();
  await page.click('#busyStop');
  await page.waitForSelector('#toast:not([hidden])');
  const wait = Date.now() - pressed;
  check(`${name} 그만두기`, wait < 1500 && await page.innerText('#toast') === '그만뒀어요' && await page.isVisible('#pickFile'), `${wait}ms`);
  await page.click('#trySample');
  await page.waitForSelector('#work:not([hidden])', { timeout: 90000 });
  await page.screenshot({ path: path.join(dir, `${name}-work.png`) });
  const time = async () => { const [m, s] = (await page.innerText('#clock')).split(' ')[0].split(':'); return m * 60 + Number(s); };
  await page.click('#play');
  await page.waitForTimeout(1500);
  const before = await time();
  await page.click('#keyDown');
  await page.click('#keyDown');
  await page.waitForTimeout(1500);
  const after = await time();
  check(`${name} 듣는 중 키 바꾸기`, before >= 1 && after > before && await page.innerText('#play') === '멈추기' && await page.innerText('#key') === '2개 낮춤', `${before}초 → ${after}초`);

  const save = async (what, type) => {
    await page.click('#save');
    await page.check(`[value=${what}]`);
    await page.check(`[value=${type}]`);
    await page.click('#askGo');
    await page.waitForSelector('#done[open]', { timeout: 60000 });
    check(`${name} 저장 창에서 Enter 로 바로 저장`, await page.evaluate(() => document.activeElement.id) === 'doneSave');
    const files = await page.evaluate(async () => { // 저장 창에 있는 소리를 직접 풀어 봄
      const audio = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(await (await fetch(document.getElementById('doneVideo').src)).arrayBuffer());
      const side = audio.getChannelData(0);
      return { seconds: audio.duration, size: Math.sqrt(side.reduce((a, v) => a + v * v, 0) / side.length) };
    }).catch(() => null);
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#doneSave')]);
    const shown = await page.innerText('#doneName');
    const to = path.join(dir, `${name}-${file.suggestedFilename()}`);
    await file.saveAs(to);
    await page.click('#doneClose');
    return { shown, file: file.suggestedFilename(), bytes: fs.statSync(to).size, ...files };
  };
  const mp3 = await save('now', 'mp3');
  check(`${name} MR 저장`, /MR.*-2키\.mp3$/.test(mp3.file) && Math.abs(mp3.seconds - 10.9) < 0.2 && mp3.size > 0.01, JSON.stringify(mp3));
  await page.check('[name=kind][value=voice]');
  await page.click('#keyUp');
  await page.click('#keyUp');
  const voice = await save('now', 'wav');
  check(`${name} 목소리 저장`, /목소리\.wav$/.test(voice.file) && voice.size > 0.005 && voice.size < mp3.size * 1.5, JSON.stringify(voice));
  const both = await save('both', 'mp3');
  check(`${name} 둘 다 저장`, both.bytes > 100000 && /MR\.mp3\n.*목소리\.mp3/.test(both.shown), JSON.stringify(both.shown));
  check(`${name} 오류 없음`, !errors.length, errors.join(' / '));
}

(async () => {
  const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' }, args: ['--autoplay-policy=no-user-gesture-required'] });
  const { defaultBrowserType, ...phone } = devices['iPhone 13'];
  await Promise.all([walk(browser, '휴대폰', phone), walk(browser, 'PC', { viewport: { width: 1280, height: 800 } })]);
  await browser.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('나쁨', e.message.split('\n').slice(0, 2).join(' ')); process.exit(1); });
