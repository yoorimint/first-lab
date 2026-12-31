// 피아노 악보 도구를 실제 브라우저로 끝까지 눌러 봄: LC_ALL=C.UTF-8 node automation/music_walk.cjs <주소> [둘 폴더]
// 예시 녹음 → 악보 → 음표 고치기 → 듣기 → 네 가지 파일 저장. 하나라도 이상하면 '나쁨'과 종료코드 1
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium, devices } = require('playwright');
const linesHidden = require('./sheet_lines.cjs');

const [url, dir = path.join(os.tmpdir(), 'music-walk')] = process.argv.slice(2);
fs.mkdirSync(dir, { recursive: true });
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, more); };

async function walk(browser, name, option) {
  const page = await (await browser.newContext({ locale: 'ko-KR', ...option })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  await page.click('#trySample');
  await page.waitForSelector('#sheet svg', { timeout: 60000 });
  await page.screenshot({ path: path.join(dir, `${name}-sheet.png`) });
  check(`${name} 악보가 화면 안에`, await page.$$eval('#sheet svg', (all) => all.every((el) => el.getBoundingClientRect().right <= innerWidth)));
  const hidden = await linesHidden(page);
  check(`${name} 모든 줄이 보임`, !hidden.length, hidden.join(', '));
  const heads = page.locator('#sheet .abcjs-notehead');
  const count = await heads.count();
  check(`${name} 악보`, await page.inputValue('#meter') === '6/8' && count > 70 && count < 100 && (await page.locator('#key option').first().textContent()).startsWith('가단조'), `${count}음 ${await page.innerText('#info')}`);

  await heads.nth(1).click({ force: true });
  const before = await page.innerText('#noteNames');
  await page.click('[data-edit="1"]');
  const after = await page.innerText('#noteNames');
  await page.click('#toast button').catch(() => {});
  await page.click('[data-edit="-1"]');
  await page.click('[data-edit=drop]');
  const dropped = await heads.count();
  await page.click('#toast button'); // 되돌리기
  check(`${name} 음표 고치기`, before === '레♯' && after === '미' && dropped === count - 1 && await heads.count() === count, `${before} → ${after}, 지우면 ${dropped}음`);
  if (await page.isVisible('#noteClose')) await page.click('#noteClose');
  await page.locator('#sheet .abcjs-rest').first().click({ force: true }); // 쉼표에 음 넣기
  await page.click('[data-edit=add]');
  await page.click('[data-edit="-12"]');
  await page.screenshot({ path: path.join(dir, `${name}-add.png`) });
  const added = await heads.count();
  await page.click('[data-edit=drop]');
  check(`${name} 음 넣기`, added === count + 1 && await heads.count() === count, `${added}음`);
  if (await page.isVisible('#noteClose')) await page.click('#noteClose');

  const bars = () => page.locator('#info').textContent();
  const plain = await bars();
  await page.click('#fix summary');
  await page.selectOption('#speed', '2');
  const longer = await bars();
  await page.selectOption('#meter', '3/4');
  await page.click('#mainBar [data-undo]');
  await page.keyboard.press('Control+z');
  check(`${name} 되돌리기`, longer !== plain && await bars() === plain && await page.inputValue('#speed') === '1', `${plain} → ${longer} → ${await bars()}`);
  await page.screenshot({ path: path.join(dir, `${name}-fix.png`) });
  await page.click('#fix summary');

  await page.check('#names');
  for (const id of ['playSheet', 'playMine']) {
    await page.click(`#${id}`);
    const lit = await page.waitForSelector('#sheet .is-now', { timeout: 5000 }).then(() => true, () => false);
    check(`${name} ${id === 'playMine' ? '내 녹음' : '악보 소리'} 듣기`, lit);
    await page.click(`#${id}`);
  }

  for (const [kind, good] of [['pdf', (b) => b.subarray(0, 5).toString() === '%PDF-' && b.length > 20000], ['png', (b) => b[0] === 0x89 && b.length > 50000], ['xml', (b) => /<score-partwise[\s\S]*<\/score-partwise>$/.test(b.toString())], ['midi', (b) => b.subarray(0, 4).toString() === 'MThd']]) {
    await page.click('#save');
    await page.check(`input[value=${kind}]`);
    await page.click('#askGo');
    await page.waitForSelector('#done[open]', { timeout: 30000 });
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#doneSave')]);
    const to = path.join(dir, `${name}.${kind}`);
    await file.saveAs(to);
    check(`${name} 저장`, good(fs.readFileSync(to)), file.suggestedFilename());
    await page.click('#doneClose');
  }
  check(`${name} 오류 없음`, !errors.length, errors.join(' / '));
}

(async () => {
  const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' }, args: ['--autoplay-policy=no-user-gesture-required'] });
  const { defaultBrowserType, ...phone } = devices['iPhone 13'];
  await Promise.all([walk(browser, '휴대폰', phone), walk(browser, 'PC', { viewport: { width: 1280, height: 800 } })]);
  await browser.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('나쁨', e.message.split('\n').slice(0, 2).join(' ')); process.exit(1); });
