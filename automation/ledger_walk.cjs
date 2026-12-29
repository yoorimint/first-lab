// 가계부 도구를 실제 파일로 끝까지 눌러 봄: LC_ALL=C.UTF-8 node automation/ledger_walk.cjs <주소> [사진 넣을 폴더]
// 넣을 파일은 모두 지어낸 내역. 카드·은행 파일의 짝과 파일 종류를 모두 돌려 합계를 견줌
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const [url, shots = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-'))] = process.argv.slice(2);
const TOOLS = path.join(__dirname, '../wordpress/themes/first-lab/tools');
const SCREENS = { phone: devices['Galaxy S9+'], pc: { viewport: { width: 1280, height: 850 } } };
fs.mkdirSync(shots, { recursive: true });

const CARD = [['이용일자', '이용가맹점', '이용금액', '승인번호', '취소여부'], ['2026-11-07', '넷플릭스', '17,000', '1', 'N'], ['2026-11-09', '대성상회', '5,000', '2', 'N'], ['2026-12-03', '스타벅스', '6,100', '3', 'N'], ['2026-12-05', '이마트', '32,000', '4', 'N'], ['2026-12-07', '넷플릭스', '17,000', '5', 'N'], ['2026-12-08', '쿠팡', '50,000', '6', 'N'], ['2026-12-09', '쿠팡', '50,000', '6', '취소'], ['2026-12-10', '대성상회', '8,000', '7', 'N']];
const BANK = [['거래일시', '적요', '내용', '출금액', '입금액', '거래후잔액'], ['2026-12-01 09:00', '이체', '홍길동', '500,000', '0', '1'], ['2026-12-03 18:20', '체크카드', '김밥천국', '9,000', '0', '1'], ['2026-12-14 09:00', 'CMS', '신한카드', '63,100', '0', '1'], ['2026-12-25 09:00', '급여', '(주)퍼스트', '0', '2,850,000', '1']];
const DEC_CARD = 63100; // 스타벅스 + 이마트 + 넷플릭스 + 대성상회
const DEC_BANK = 509000;

(async () => {
  const at = (file) => import(path.join(TOOLS, file));
  const [{ toXlsx }, { openBook }, XLSX, { cellOf }] = await Promise.all(['excel/js/write.js', 'excel/js/open.js', 'excel/vendor/sheetjs-0.20.3/xlsx.js', 'excel/js/cells.js'].map(at));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-in-'));
  const put = (name, bytes) => { const file = path.join(dir, name); fs.writeFileSync(file, bytes); return file; };
  const FORMS = {
    xlsx: async (name, rows) => put(`${name}.xlsx`, await toXlsx([{ name: '내역', grid: [[`${name} 이용내역`], [], ...rows.map((r) => r.map(cellOf))] }])),
    csv: async (name, rows) => put(`${name}.csv`, `\ufeff${rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\r\n')}`),
    html: async (name, rows) => put(`${name}.xls`, `<html><meta charset="utf-8"><body><h3>${name}</h3><table>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></body></html>`), // 확장자만 xls 인 웹 표
  };
  const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } });
  let bad = 0;
  const check = (name, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', name, ok ? '' : more); };

  for (const [screen, { defaultBrowserType, ...device }] of Object.entries(SCREENS)) {
    const errors = [];
    const open = async (context) => {
      const page = await (context ?? await browser.newContext({ ...device, locale: 'ko-KR', timezoneId: 'Asia/Seoul', acceptDownloads: true })).newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      await page.clock.setFixedTime(new Date('2026-12-29T12:00:00+09:00'));
      await page.goto(url);
      await page.waitForSelector('.is-ready');
      return page;
    };
    const give = async (page, files) => { await page.setInputFiles('#file', files); await page.waitForFunction(() => !document.getElementById('work').hidden && !document.getElementById('busy').open); };
    const spent = async (page) => Number((await page.innerText('#spent')).replace(/\D/g, ''));
    const say = (page) => page.innerText('#said');

    /* 파일 종류 × 넣는 순서 × 카드만·통장만·둘 다 */
    let tried = 0;
    for (const a of Object.keys(FORMS)) for (const b of Object.keys(FORMS)) {
      const [card, bank] = [await FORMS[a]('신한카드', CARD), await FORMS[b]('국민은행', BANK)];
      for (const [name, files, want] of [['카드', [card], DEC_CARD], ['통장', [bank], DEC_BANK + 63100], ['카드, 통장', [card, bank], DEC_CARD + DEC_BANK], ['통장, 카드', [bank, card], DEC_CARD + DEC_BANK]]) {
        const page = await open();
        await give(page, files);
        const got = await spent(page);
        if (got !== want) check(`${screen} ${a}·${b} ${name}`, false, `${got} (맞는 값 ${want}) ${await say(page)}`);
        await give(page, files); // 한 번 더 넣어도 그대로
        if (await spent(page) !== want) check(`${screen} ${a}·${b} ${name} 두 번 넣기`, false, String(await spent(page)));
        tried += 1;
        await page.context().close();
      }
    }
    check(`${screen} 파일 종류와 순서 ${tried}가지 모두 합계가 맞음`, true);

    /* 한 사람이 쓰는 순서대로 */
    const page = await open();
    const [card, bank] = [await FORMS.xlsx('신한카드', CARD), await FORMS.csv('국민은행', BANK)];
    await give(page, [card, bank]);
    await page.screenshot({ path: path.join(shots, `${screen}-work.png`), fullPage: true });
    check(`${screen} 넣은 건수를 알림`, (await say(page)).includes('신한카드.xlsx: 8건') && (await say(page)).includes('취소된 결제 1건(쿠팡 50,000원)') && (await say(page)).includes('국민은행.csv: 4건'), await say(page));
    check(`${screen} 카드값은 뺐다고 적음`, (await page.innerText('#aside')).includes('63,100원은 카드 내역으로 이미 세고 있어서'), await page.innerText('#aside'));
    await page.click('#aside button');
    check(`${screen} 카드값도 넣기`, await spent(page) === DEC_CARD + DEC_BANK + 63100);
    await page.click('#toast button');
    check(`${screen} 되돌리기`, await spent(page) === DEC_CARD + DEC_BANK);
    check(`${screen} 지난달과 견줌`, (await page.innerText('#against')) === '11월 25일까지 쓴 22,000원보다 550,100원 더 썼어요. 지난달 내역에는 국민은행 것이 없어요', await page.innerText('#against'));
    check(`${screen} 들어온 돈`, (await page.innerText('#earned')).includes('2,850,000원'));
    await page.click('#sorts .is-none');
    check(`${screen} 안 나눈 것만 보기`, (await page.innerText('#listTitle')).includes('3건'), await page.innerText('#listTitle')); // 12월 2건 + 11월 1건
    await page.getByLabel('대성상회 분류').first().selectOption('mart');
    check(`${screen} 같은 가게 함께 바뀜`, (await page.innerText('#toast')).includes("'대성상회' 2건을 '장보기·편의점'"), await page.innerText('#toast'));
    await page.getByLabel('홍길동 분류').selectOption('move');
    check(`${screen} 세지 않기`, await spent(page) === DEC_CARD + 9000, String(await spent(page)));
    check(`${screen} 다 나누면 안내가 사라짐`, await page.locator('#sorts .is-none').count() === 0);
    check(`${screen} 다 나누면 전체 내역으로`, !(await page.isVisible('#all')));
    await page.fill('#find', '넷플');
    check(`${screen} 찾기`, await page.locator('#list li').count() === 1);
    await page.fill('#find', '');
    check(`${screen} 매달 나가는 돈`, (await page.innerText('#steady')).includes('넷플릭스'), await page.innerText('#steady'));
    await page.click('#write');
    await page.fill('#askForm [name=who]', '붕어빵');
    await page.fill('#askForm [name=amount]', '3,000원');
    await page.click('#askGo');
    check(`${screen} 직접 적기`, await spent(page) === DEC_CARD + 12000, String(await spent(page)));
    await page.click('#list .lg-who >> text=붕어빵');
    await page.fill('#askForm [name=amount]', '4000');
    await page.selectOption('#askForm [name=sort]', 'cafe');
    await page.click('#askGo');
    check(`${screen} 고치기`, await spent(page) === DEC_CARD + 13000 && await page.getByLabel('붕어빵 분류').inputValue() === 'cafe');
    await page.selectOption('#month', '2026-11');
    check(`${screen} 지난달 보기`, await spent(page) === 22000, String(await spent(page)));
    await page.selectOption('#month', '2026-12');
    const before = await page.innerText('#sorts');

    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
    const saved = put(`가계부-${screen}.xlsx`, fs.readFileSync(await download.path()));
    const book = openBook(XLSX, new Uint8Array(fs.readFileSync(saved)), 'a.xlsx');
    check(`${screen} 엑셀 시트`, book.sheets.map((s) => s.name).join() === '달마다 합계,내역,매달 나가는 돈', book.sheets.map((s) => s.name).join());
    await page.keyboard.press('Escape');
    const other = await open();
    await give(other, [saved]);
    check(`${screen} 다른 기기에서 이어 쓰기`, await other.innerText('#sorts') === before && await spent(other) === DEC_CARD + 13000, `${await other.innerText('#sorts')}\n--\n${before}`);
    await give(other, [card]);
    check(`${screen} 이어 쓰던 곳에 카드 파일을 또 넣어도 그대로`, await spent(other) === DEC_CARD + 13000, `${await spent(other)} ${await say(other)}`);
    await other.context().close();

    await page.click('#more');
    await page.selectOption('#askForm [name=start]', '25');
    await page.click('#askGo');
    check(`${screen} 25일부터 세기`, (await page.locator('#month option').allInnerTexts()).join().includes('(11/25~12/24)'), (await page.locator('#month option').allInnerTexts()).join());
    const again = await open(page.context());
    check(`${screen} 다시 오면 지난 가계부`, await again.isVisible('#last') && (await again.innerText('#lastName')).includes('13건'), await again.innerText('#lastName').catch(() => ''));
    await again.click('#sample');
    await again.click('#reset');
    await again.click('#last');
    check(`${screen} 예시를 봐도 내 것은 그대로`, (await again.locator('#month option').count()) === 3 || (await again.innerText('#list')).length > 0);
    await again.click('#reset');
    await again.click('#forget');
    await again.click('#askGo');
    await again.waitForSelector('#last', { state: 'hidden' });
    check(`${screen} 모두 지우기`, true);

    /* 붙여 넣기 */
    await again.click('#paste');
    await again.fill('#pasteText', '[Web발신]\n신한카드(1234)승인 홍*동 12,000원(일시불)12/03 18:20 스타벅스강남 누적1,234,567원\n[Web발신]\n삼성1234승인 홍*동\n230,000원 3개월\n12/05 12:00 하이마트');
    await again.click('#pasteGo');
    check(`${screen} 문자 붙여 넣기`, await spent(again) === 242000, String(await spent(again)));
    await again.click('#said button >> text=방금 넣은 것 빼기');
    check(`${screen} 방금 넣은 것 빼기`, await again.isVisible('#start') && !(await again.isVisible('#last')));
    await again.click('#paste');
    await again.fill('#pasteText', CARD.map((r) => r.join('\t')).join('\n'));
    await again.click('#pasteGo');
    check(`${screen} 표 붙여 넣기`, await spent(again) === DEC_CARD, String(await spent(again)));

    /* 열 이름을 모르는 파일, 암호 파일, 못 읽는 파일 */
    const odd = await open();
    await odd.setInputFiles('#file', put('모르는양식.csv', '언제,어디,얼마\n2026-12-01,이마트,"10,000"\n2026-12-02,쿠팡,"5,000"'));
    await odd.waitForSelector('#ask[open]');
    await odd.click('#askGo');
    await odd.waitForSelector('#work:not([hidden])');
    check(`${screen} 어느 칸인지 물어봄`, await spent(odd) === 15000, String(await spent(odd)));
    const locked = JSON.parse(fs.readFileSync(path.join(__dirname, '../tests/fixtures/locked-xlsx.json'), 'utf8'));
    await odd.setInputFiles('#file', put('카카오뱅크.xlsx', Buffer.from(locked.agile, 'base64')));
    await odd.waitForSelector('#pwBox[open]');
    await odd.screenshot({ path: path.join(shots, `${screen}-password.png`) });
    await odd.fill('#pwText', '111111');
    await odd.keyboard.press('Enter');
    await odd.waitForFunction(() => document.getElementById('pwBox').open && document.getElementById('pwWrong').textContent);
    await odd.fill('#pwText', '900101');
    await odd.keyboard.press('Enter');
    await odd.waitForFunction(() => document.getElementById('said').textContent.includes('카카오뱅크'));
    check(`${screen} 암호 파일`, (await say(odd)).includes('카카오뱅크.xlsx: 3건'), await say(odd));
    await odd.setInputFiles('#file', [put('명세서.pdf', '%PDF-1.4'), put('빈것.csv', ''), put('깨짐.xlsx', 'PK\u0003\u0004abcd')]);
    await odd.waitForFunction(() => document.getElementById('said').textContent.includes('엑셀이 아니에요'));
    check(`${screen} 못 읽는 파일은 까닭과 갈 곳을 말함`, await odd.isVisible('#said a[href="/photo-to-excel/"]'), await say(odd));

    await odd.setInputFiles('#file', put('보안메일.html', '<!DOCTYPE html><html><body><p>생년월일을 넣으세요</p><input></body></html>'));
    await odd.waitForFunction(() => document.getElementById('said').textContent.includes('보안메일'));
    check(`${screen} 보안메일은 다른 길을 알려 줌`, /이용내역/.test(await say(odd)));

    /* 카드 두 장으로 같은 날 낸 구독료, 또 넣은 파일 */
    const two = await open();
    await two.setInputFiles('#file', put('명세서.pdf', '%PDF-1.4'));
    await two.waitForSelector('#trouble:not([hidden])');
    check(`${screen} 첫 화면에서도 까닭이 남음`, await two.isVisible('#trouble a'));
    await give(two, [card, await FORMS.xlsx('삼성카드', CARD)]);
    check(`${screen} 카드가 다르면 따로 셈`, await spent(two) === DEC_CARD * 2, `${await spent(two)} ${await say(two)}`);
    await give(two, [card]);
    check(`${screen} 또 넣은 것은 보여 주고 빼기 단추는 없음`, /이미 다 들어/.test(await say(two)) && await two.isVisible('#said details') && !/방금 넣은 것 빼기/.test(await say(two)), await say(two));
    await two.click('#said summary');
    await two.click('#said details button');
    check(`${screen} 그래도 모두 넣기`, await spent(two) > DEC_CARD * 2, String(await spent(two)));

    /* 여러 해 치 */
    const many = await open();
    const rows = Array.from({ length: 12000 }, (_, i) => [`202${4 + (i % 3)}-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`, `가게${i % 400}`, String(1000 + i), String(i + 1), 'N']);
    await many.clock.resume?.();
    const start = Date.now();
    await give(many, [await FORMS.csv('큰파일', [CARD[0], ...rows])]);
    check(`${screen} 12,000건 ${((Date.now() - start) / 1000).toFixed(1)}초`, Date.now() - start < 15000);
    const mark = Date.now();
    await many.locator('#list select').first().selectOption('food');
    await many.waitForFunction(() => document.getElementById('toast').textContent.includes('바꿨어요'));
    check(`${screen} 12,000건에서 분류 바꾸기 ${Date.now() - mark}ms`, Date.now() - mark < 3000);

    for (const p of [page, again, odd, two, many]) { const [wide, screenWide] = await p.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]); if (wide > screenWide) check(`${screen} 옆으로 넘침`, false, `${wide} > ${screenWide}`); }
    check(`${screen} 화면 오류 없음`, !errors.length, errors.join('\n'));
  }
  await browser.close();
  console.log(bad ? `나쁨 ${bad}` : '모두 좋음');
  process.exitCode = bad ? 1 : 0;
})();
