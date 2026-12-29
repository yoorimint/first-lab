// 엑셀 도구를 실제 파일로 끝까지 눌러 봄: node automation/excel_walk.cjs <주소>
// 넣을 파일은 도구의 저장 코드로 그때그때 만들고, 저장된 파일은 다시 열어 내용을 견준다
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const url = process.argv[2];
const TOOL = path.join(__dirname, '../wordpress/themes/first-lab/tools/excel');
const SCREENS = { phone: devices['Galaxy S9+'], pc: { viewport: { width: 1280, height: 850 } } };

(async () => {
  const at = (file) => import(path.join(TOOL, file));
  const [{ toXlsx }, { openBook }, { toTable, findHead }, { textOf }, XLSX] = await Promise.all(['js/write.js', 'js/open.js', 'js/table.js', 'js/cells.js', 'vendor/sheetjs-0.20.3/xlsx.js'].map(at));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'excel-'));
  const put = (name, bytes) => { const file = path.join(dir, name); fs.writeFileSync(file, bytes); return file; };
  const shop = async (name, head, rows) => put(name, await toXlsx([{ name: '매출', grid: [['12월 매출', null, null], head, ...rows, ['합계', null, 99]], merges: [[0, 0, 0, 2]] }]));
  const east = await shop('동부.xlsx', ['날짜', '품목', '금액'], [['1일', '커피', 100], ['2일', '원두', 200]]);
  const west = await shop('서부.xlsx', ['일자', '품목', '판매금액'], [['3일', '커피', 300]]);
  const list = put('명단.csv', Buffer.concat([Buffer.from([0xc0, 0xcc, 0xb8, 0xa7]), Buffer.from(',tel\r\n'), Buffer.from([0xb1, 0xe8]), Buffer.from(',01011112222\r\n'), Buffer.from([0xc0, 0xcc]), Buffer.from(',010-1111-2222\r\n')])); // EUC-KR
  const big = put('큰파일.xlsx', await toXlsx([{ name: '표', cols: ['번호', '담당자', '값'], rows: Array.from({ length: 60000 }, (_, i) => [i, `이름${i % 90}`, i * 3]) }]));
  // 언어 설정이 없으면 한글 이름 파일을 못 넣음
  const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } });

  const walk = async ([screen, { defaultBrowserType, ...device }]) => {
    const page = await (await browser.newContext({ ...device, locale: 'ko-KR' })).newPage();
    const errors = [];
    const said = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const check = (name, ok, more = '') => said.push(`${ok ? '통과' : '실패'} ${name}${ok ? '' : ` ${more}`}`);
    const sum = () => page.innerText('#sum');
    const start = async (job, files) => {
      const chooser = page.waitForEvent('filechooser');
      await page.click(`[data-job=${job}]`);
      await (await chooser).setFiles(files);
      await page.waitForFunction(() => !document.getElementById('work').hidden && !document.querySelector('dialog[open]'), null, { timeout: 15000 });
    };
    const save = async (button = '#save') => {
      const [download] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(button)]);
      const bytes = new Uint8Array(fs.readFileSync(await download.path()));
      await page.keyboard.press('Escape');
      return bytes;
    };
    const read = (bytes) => openBook(XLSX, bytes, 'x.xlsx').sheets.map((s) => ({ name: s.name, ...toTable({ ...s, head: findHead(s) }, { keepTotals: true }) }));
    const again = async () => { await page.click('#reset'); };

    await page.goto(url);
    await page.waitForSelector('.is-ready');
    await start('join', [east, west]);
    check('합치기 3줄', (await sum()).includes('3줄'), await sum());
    await page.click('#notes button');
    await page.click('#options summary');
    await page.getByLabel('판매금액 열 이름').fill('금액');
    await page.keyboard.press('Tab');
    check('같은 이름으로 고치면 합쳐짐', (await page.innerText('#toast')).includes('합쳤어요') && (await page.innerText('#totals')).includes('금액 600'), await page.innerText('#totals'));
    await page.locator('#table th').last().click();
    check('누른 자리 지킴과 정렬', (await page.innerText('#table th >> nth=-1')).includes('▲'));
    await page.locator('#options select').last().focus();
    await page.keyboard.press('ArrowUp');
    check('다시 그려도 자판 자리 그대로', await page.evaluate(() => document.activeElement.tagName === 'SELECT'));
    await page.locator('#options select').last().selectOption('');
    const [joined] = read(await save());
    check('일자를 날짜로 모음', joined.cols.join() === '파일,날짜,품목,금액', joined.cols.join());
    check('합친 값', joined.rows.map((r) => textOf(r[3])).join() === '100,200,300', JSON.stringify(joined.rows));
    await again();
    await start('join', [east, west]);
    check('지난번 설정 기억', (await page.innerText('#notes')).includes('지난번'), await page.innerText('#notes'));
    await page.getByText('열 이름 줄 고치기').first().click();
    await page.locator('#headTable tr').nth(0).click();
    await page.click('#headDone');
    check('제목 줄 고치기', (await page.innerText('#table')).includes('12월 매출'), await page.innerText('#table'));
    await again();
    await start('dedupe', [list]);
    check('깨진 한글 CSV', (await page.innerText('#table')).includes('이름'), await page.innerText('#table'));
    check('하이픈 달라도 겹침', (await sum()).includes('1줄을 지워'), await sum());
    const cut = read(await save());
    check('앞의 0', textOf(cut[0].rows[0][1]).startsWith('010'), JSON.stringify(cut[0].rows));
    check('지운 줄 시트', cut.length === 2);
    await page.click('#chain');
    await page.click('#nextList button');
    check('결과로 이어 하기', (await sum()).includes('줄이 없어요'), await sum());
    await again();
    await start('gather', [east, west]);
    await page.locator('#table input').first().fill('동쪽');
    await page.keyboard.press('Tab');
    check('시트로 모으기와 시트 이름 고치기', read(await save()).map((s) => s.name).join() === '동쪽,서부');
    await again();
    await start('lookup', [east]);
    check('표 하나면 더 넣으라고 안내', (await sum()).includes('하나 더'), await sum());
    await again();
    const before = Date.now();
    await start('split', [big]);
    const opened = Date.now() - before;
    await page.click('#save');
    check('나눌 때 어떻게 저장할지 물음', (await page.innerText('#ask')).includes('따로따로'));
    const pieces = read(await save('#askGo'));
    check('6만 줄 나누기', pieces.reduce((n, p) => n + p.rows.length, 0) === 60000, String(pieces.length));
    check('옆으로 안 넘침', await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
    check('오류 없음', !errors.length, errors.join(' / '));
    console.log(`${screen} (6만 줄 열기 ${opened}ms, 저장까지 ${Date.now() - before}ms)\n  ${said.join('\n  ')}`);
    return said.every((s) => s.startsWith('통과'));
  };
  const fine = await Promise.all(Object.entries(SCREENS).map((s) => walk(s).catch((e) => { console.log(s[0], e.message); return false; })));
  await browser.close();
  fs.rmSync(dir, { recursive: true });
  process.exit(fine.every(Boolean) ? 0 : 1);
})();
