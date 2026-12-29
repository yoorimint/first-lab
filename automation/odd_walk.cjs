// 드문 파일·드문 순서로 도구를 눌러 봄: LC_ALL=C.UTF-8 node automation/odd_walk.cjs [사이트 주소]
// 12/29 전체 조합 시험에서 실제로 고장 났던 상황들. 하나라도 이상하면 '나쁨'과 종료코드 1
const fs = require('node:fs');
const { chromium } = require('playwright');

const SITE = (process.argv[2] ?? 'https://first-lab.kr').replace(/\/$/, '');
const VAGUE = '처리하지 못했어요'; // 까닭을 모를 때만 나오는 말
const broken = (name, mimeType) => ({ name, mimeType, buffer: Buffer.from('broken') });
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, ok ? '' : more); };

async function open(browser, path) {
  const page = await (await browser.newContext({ locale: 'ko-KR', viewport: { width: 1200, height: 900 } })).newPage();
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => check(`${path} 오류 없음`, false, e.message));
  await page.goto(`${SITE}${path}`);
  return page;
}
const settled = (page) => page.waitForFunction(() => !document.querySelector('#busy').open && ['#work:not([hidden])', '#done[open]', '#toast:not([hidden])'].some((s) => document.querySelector(s)));
const save = async (page, button = '#doneSave') => { const [file] = await Promise.all([page.waitForEvent('download'), page.click(button)]); return fs.readFileSync(await file.path()); };
const menu = (page, name) => page.evaluate((text) => [...document.querySelectorAll('#menuList button')].find((b) => b.textContent === text).click(), name);

/** 표 사진을 그 자리에서 그림. turn: 90도씩, dark: 검은 화면 갈무리 */
async function tablePhoto(page, name, { turn = 0, dark = false, title = '매출 정리' } = {}) {
  const data = await page.evaluate(([turn, dark, title]) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1040, height: 600 });
    const ctx = canvas.getContext('2d');
    const [paper, ink] = dark ? ['#111', '#eee'] : ['#fff', '#000'];
    ctx.fillStyle = paper; ctx.fillRect(0, 0, 1040, 600);
    ctx.translate(520, 300); ctx.rotate((turn * Math.PI) / 2); ctx.translate(-520, -300);
    Object.assign(ctx, { fillStyle: ink, strokeStyle: ink, lineWidth: 2, font: '36px "IBM Plex Sans KR", sans-serif' });
    ctx.fillText(title, 40, 60);
    [['품목', '수량', '금액'], ['사과', '3', '12,000'], ['포도', '2', '8,900'], ['합계', '5', '20,900']].forEach((row, r) => row.forEach((text, c) => { ctx.strokeRect(40 + c * 320, 100 + r * 88, 320, 88); ctx.fillText(text, 64 + c * 320, 156 + r * 88); }));
    return canvas.toDataURL('image/png').split(',')[1];
  }, [turn, dark, title]);
  return { name, mimeType: 'image/png', buffer: Buffer.from(data, 'base64') };
}

async function photo(browser) {
  for (const [label, make] of [
    ['검은 화면 갈무리', async (p) => [await tablePhoto(p, 'a.png', { dark: true })]],
    ['거꾸로 찍힌 사진', async (p) => [await tablePhoto(p, 'a.png', { turn: 2 })]],
    ['깨진 사진이 섞여도 나머지는 읽음', async (p) => [await tablePhoto(p, 'a.png'), broken('깨짐.jpg', 'image/jpeg')]],
  ]) {
    const page = await open(browser, '/photo-to-excel/');
    await page.waitForSelector('.pt.is-ready');
    const files = await make(page);
    const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-job=table]:not([hidden])')]);
    await picker.setFiles(files);
    await settled(page);
    const text = await page.innerText('#table').catch(() => '');
    check(`사진→엑셀: ${label}`, text.includes('20,900') && text.includes('합계'), text.slice(0, 80) || await page.innerText('#toast'));
    await page.context().close();
  }
}

async function pdf(browser) {
  const page = await open(browser, '/pdf/');
  await page.waitForSelector('.pt.is-ready');
  await page.setInputFiles('#file', [await tablePhoto(page, '1.png', { title: '첫 장' }), await tablePhoto(page, '2.png', { title: '둘째 장' }), await tablePhoto(page, '3.png')]);
  await settled(page);
  await page.click('#goMain');
  if (await page.isVisible('#ask')) await page.click('#askGo');
  await page.waitForSelector('#done[open]');
  const made = await save(page);
  await page.context().close();

  const again = await open(browser, '/pdf/');
  await again.waitForSelector('.pt.is-ready');
  await again.setInputFiles('#file', { name: '세쪽.pdf', mimeType: 'application/pdf', buffer: made });
  await settled(again);
  await menu(again, '거꾸로 순서');
  await again.click('#goMain');
  await settled(again).catch(() => {});
  check('PDF: 쪽 순서를 바꿔 저장', await again.isVisible('#done') && (await save(again)).subarray(0, 5).toString() === '%PDF-', await again.innerText('#toast'));
  await again.click('#doneClose');
  await Promise.all([again.waitForEvent('filechooser'), menu(again, '도장·사진 넣기')]);
  await again.waitForSelector('#editor[open]');
  await again.evaluate(() => document.querySelector('#edFile').dispatchEvent(new Event('cancel', { bubbles: true })));
  check('PDF: 도장 고르기를 취소해도 편집 화면이 그대로', await again.evaluate(() => document.querySelector('#editor').open));
  await again.context().close();
}

async function documents(browser) {
  const page = await open(browser, '/estimate/');
  await page.waitForSelector('#items input');
  await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  await page.fill('#myName', '우리 가게');
  await page.setInputFiles('#stampFile', await tablePhoto(page, '도장.png'));
  await page.waitForFunction(() => !document.querySelector('#stampClear').hidden);
  await page.click('#openDocs');
  const backup = await save(page, '#backup');
  await page.context().close();
  const other = await open(browser, '/estimate/');
  await other.waitForSelector('#items input');
  await other.click('#openDocs');
  await other.setInputFiles('#restore', { name: '백업.json', mimeType: 'application/json', buffer: backup });
  await other.waitForSelector('#toast:not([hidden])');
  check('견적서: 새 기기에서 되돌리면 도장과 내 상호가 바로 나옴', await other.$eval('#stampClear', (e) => !e.hidden) && await other.inputValue('#myName') === '우리 가게');
  await other.context().close();
}

async function brokenFiles(browser) {
  for (const [path, file] of [['/pdf/', broken('깨짐.pdf', 'application/pdf')], ['/hwp/', broken('깨짐.hwp', 'application/x-hwp')], ['/video/', { name: '깨짐.mp4', mimeType: 'video/mp4', buffer: Buffer.from('0000001c667479706d703432000000006d7034326d70343169736f6d00000fff6d6f6f76', 'hex') }]]) {
    const page = await open(browser, path);
    await page.waitForSelector('.pt.is-ready');
    await page.setInputFiles('#file', file);
    await settled(page);
    const said = await page.innerText('#toast');
    check(`${path} 깨진 파일: 까닭을 말함`, said && !said.includes(VAGUE), said);
    await page.context().close();
  }
}

(async () => {
  const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } });
  for (const walk of [photo, pdf, documents, brokenFiles]) await walk(browser).catch((e) => check(walk.name, false, e.message.split('\n')[0]));
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
