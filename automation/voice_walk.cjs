// 글을 목소리로 도구를 실제 브라우저로 끝까지 눌러 봄: LC_ALL=C.UTF-8 node automation/voice_walk.cjs <주소> [둘 폴더] [pc|phone]
// 빈 글 → 예시 → 만들기 → 한 문장 고치기 → 쉬는 시간 → MP3 와 자막 저장. 하나라도 이상하면 '나쁨'과 종료코드 1
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const [url, dir = path.join(os.tmpdir(), 'voice-walk'), only] = process.argv.slice(2);
const SCREENS = { pc: { viewport: { width: 1280, height: 800 } }, phone: devices['Galaxy S9+'] };
fs.mkdirSync(dir, { recursive: true });
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, more); };

async function walk(browser, name, option) {
  const page = await (await browser.newContext({ locale: 'ko-KR', ...option })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = (step) => page.screenshot({ path: path.join(dir, `${name}-${step}.png`) });
  const made = () => page.waitForSelector('#player:not([hidden])', { timeout: 240000 });
  const seconds = () => page.$eval('#player', (a) => new Promise((ok) => { if (a.duration) ok(a.duration); else a.onloadedmetadata = () => ok(a.duration); }));
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  await page.click('#make');
  check(`${name} 빈 글`, (await page.innerText('#why')).includes('먼저 적어') && await page.isVisible('#why'));
  await page.click('.vo-voices label:has([value=M2])');
  await page.waitForSelector('.vo-voices .is-playing', { timeout: 5000 }).catch(() => {});
  check(`${name} 목소리를 누르면 들려줌`, await page.isVisible('.vo-voices .is-playing'));
  await page.fill('#text', 'Cafe Lune입니다.');
  check(`${name} 영어 읽는 법`, (await page.innerText('#names')).includes('Cafe Lune'));
  await page.fill('#text', '내가 적던 글');
  await page.click('[data-example=phone]');
  await page.click('#toast button');
  check(`${name} 예시를 눌러도 적던 글을 되돌림`, await page.inputValue('#text') === '내가 적던 글');
  await page.click('[data-example=phone]');
  check(`${name} 처음 받는 크기를 미리 알림`, (await page.innerText('#load')).includes('73MB'));
  await shot('1');
  const began = Date.now();
  await page.click('#make');
  await page.waitForSelector('#list li .vo-row button:not([hidden])', { timeout: 120000 });
  const first = (Date.now() - began) / 1000;
  await shot('2');
  await made();
  const whole = await seconds();
  check(`${name} 만들기`, whole > 15 && whole < 40, `첫 문장 ${first.toFixed(1)}초, 전부 ${((Date.now() - began) / 1000).toFixed(1)}초, 소리 ${whole.toFixed(1)}초`);
  check(`${name} 읽는 말`, (await page.innerText('#list')).includes('공일공, 일이삼사, 오육칠팔번'));
  await page.selectOption('#gap', '0.9');
  await page.waitForTimeout(300);
  check(`${name} 쉬는 시간`, await seconds() > whole + 1);
  const row = page.locator('#list li').first();
  await row.getByRole('button', { name: '고치기' }).click();
  await row.locator('textarea').first().fill('안녕하세요. 여기는 3층 상담실입니다.');
  await shot('3');
  await row.getByRole('button', { name: '다시 읽기' }).click();
  await page.waitForFunction(() => document.querySelector('#save').disabled === false, null, { timeout: 60000 });
  check(`${name} 다시 읽었다고 알림`, await page.getByText('다시 읽었어요').isVisible());
  check(`${name} 한 문장 고치기`, (await row.innerText()).includes('읽는 말: 안녕하세요. 여기는 삼층 상담실입니다.'));
  await page.click('#back');
  check(`${name} 고친 글이 첫 화면에도`, (await page.inputValue('#text')).startsWith('안녕하세요. 여기는 3층 상담실입니다.\n지금은'));
  const kept = Date.now();
  await page.click('#make');
  await made();
  check(`${name} 다시 해도 만든 문장은 그대로`, Date.now() - kept < 3000 && (await row.innerText()).includes('상담실입니다'));
  check(`${name} 다음부터는 안 받음`, !(await page.locator('#load').evaluate((el) => !el.hidden)));
  await page.click('#save');
  check(`${name} AI 음성 안내`, (await page.innerText('#askHint')).includes('AI 음성이라고'));
  await page.check('[name=srt]');
  const files = [];
  page.on('download', (d) => files.push(d));
  await page.click('#askGo');
  await page.waitForSelector('#done[open]', { timeout: 60000 });
  await shot('4');
  await page.waitForTimeout(2500);
  for (const d of files) await d.saveAs(path.join(dir, `${name}-${d.suggestedFilename()}`));
  const names = files.map((d) => d.suggestedFilename());
  check(`${name} 저장`, names.length === 2 && /묵직한_남자\.mp3$/.test(names[0]) && /\.srt$/.test(names[1]) && fs.readFileSync(path.join(dir, `${name}-${names[1]}`), 'utf8').includes('3층'), names.join(', '));
  check(`${name} 옆으로 안 넘침`, await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
  check(`${name} 오류 없음`, errors.length === 0, errors.join(' / '));
}

(async () => {
  const browser = await chromium.launch();
  for (const [name, { defaultBrowserType, ...option }] of Object.entries(SCREENS)) if (!only || only === name) await walk(browser, name, option);
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
