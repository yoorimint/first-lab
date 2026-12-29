// 카톡 대화 정리 도구를 실제 브라우저로 끝까지 눌러 봄: LC_ALL=C.UTF-8 node automation/chat_walk.cjs <주소> [둘 폴더]
// 예시 대화를 열어 고르고 저장한 뒤, 나온 PDF 를 pdftotext 로 읽어 기대와 견준다
const { chromium, devices } = require('playwright');
const { execFileSync: run } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const [url, dir = path.join(os.tmpdir(), 'chat-walk')] = process.argv.slice(2);
fs.mkdirSync(dir, { recursive: true });
const readPdf = (file) => run('pdftotext', ['-layout', file, '-']).toString();
let bad = 0;
const check = (name, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', name, more); };

/** 새 화면에서 예시를 열고 steps 를 한 뒤 kind 로 저장 */
async function walk(browser, name, start, kind, steps = async () => {}) {
  const { defaultBrowserType, ...phone } = devices['Galaxy S9+'];
  const page = await (await browser.newContext({ ...phone, locale: 'ko-KR', acceptDownloads: true })).newPage();
  page.on('pageerror', (e) => check(`${name} 오류`, false, e.message));
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  await page.click('#trySample');
  await page.waitForSelector('#work:not([hidden])');
  await steps(page);
  await page.click('#save');
  await page.check(`input[name=kind][value=${kind}]`);
  await page.screenshot({ path: path.join(dir, `${name}-ask.png`) });
  await page.click('#askGo');
  await page.waitForSelector('#done[open]', { timeout: 40000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(dir, `${name}-done.png`) });
  const [down] = await Promise.all([page.waitForEvent('download'), page.click('#doneSave')]);
  const file = path.join(dir, `${name}${path.extname(down.suggestedFilename())}`);
  await down.saveAs(file);
  return { file, page, saved: down.suggestedFilename() };
}

(async () => {
  const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } });
  await Promise.all([
    walk(browser, 'table', 'table', 'table').then(({ file, saved }) => {
      const text = readPdf(file);
      check('표 PDF', ['이지영', '가나은행 123-456-789012', '2026년 11월 30일', '원본 파일 확인 번호', '21개 중 21개'].every((t) => text.includes(t)), saved);
      check('표 PDF 크기', fs.statSync(file).size < 400000, `${fs.statSync(file).size}바이트`);
    }),
    walk(browser, 'bubble', 'bubble', 'bubble', async (page) => {
      await page.fill('#words', '30만');
      await page.waitForTimeout(500);
      await page.click('.kc-pick summary');
      await page.check('#hideName');
      await page.check('#hideNumber');
      await page.locator('.kc-say').first().click();
      await page.screenshot({ path: path.join(dir, 'pick.png'), fullPage: false });
      await page.click('text=형광펜 칠하기');
    }).then(({ file, saved }) => {
      const text = readPdf(file);
      check('말풍선 PDF, 찾기와 이름 가리기', text.includes('상대방') && !text.includes('김민수') && !saved.includes('김민수') && text.includes('찾은 말: 30만') && text.includes('오늘 안에 보낼게') && !text.includes('칼국수'), saved);
    }),
    walk(browser, 'excel', 'find', 'excel', async (page) => { await page.click('[data-topic=money]'); await page.uncheck('#near'); }).then(({ file }) => {
      const sheet = run('unzip', ['-p', file, 'xl/worksheets/sheet1.xml']).toString();
      check('엑셀', sheet.includes('50만 원만 빌려줄') && !sheet.includes('주말에 뭐해'));
    }),
    walk(browser, 'text', 'find', 'text', async (page) => {
      await page.fill('#from', '2026-09-20');
      await page.fill('#to', '2026-09-20');
    }).then(({ file }) => {
      const text = fs.readFileSync(file, 'utf8');
      check('글자 파일, 기간', text.includes('칼국숫집') && !text.includes('가나은행'));
    }),
  ]);
  await browser.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('나쁨', e.message.split('\n')[0]); process.exit(1); });
