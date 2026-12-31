// 추진일정표 도구를 실제 브라우저로 모두 눌러 봄: LC_ALL=C.UTF-8 node automation/gantt_walk.cjs <주소> <열어 볼 파일 폴더> <결과 폴더> [use|edit|drag|phone|paste|files|keep|save] [save 일 때 일정표 이름]
// save: 일정표마다 칸 × 모양 × 색 × 저장 종류를 모두 저장해 다른 프로그램으로 열어 봄 (python3 에 openpyxl·python-pptx 가 있어야 함)
const { chromium, devices } = require('playwright');
const { execFileSync } = require('node:child_process');
const { mkdirSync, readdirSync, readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');

const [url, from, dir, only, one] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, ok ? '' : JSON.stringify(more ?? null).slice(0, 700)); };
const same = (label, got, want) => check(label, got === want, { got, want });
const PHONE = devices['Galaxy S9+'];
async function open(browser, look = { viewport: { width: 1280, height: 860 } }) {
  const { defaultBrowserType, ...more } = look;
  const context = await browser.newContext({ ...more, acceptDownloads: true });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await context.newPage();
  page.on('pageerror', (e) => check('화면 오류 없음', false, e.stack));
  page.on('console', (m) => { if (m.type() === 'error' && !/google\.com/.test(m.text())) check('화면 오류 없음', false, m.text()); });
  await page.clock.install({ time: new Date('2026-12-31T10:00:00') }); // 언제 돌려도 같은 결과
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  return { page, close: () => context.close() };
}
async function outline(page) {
  await page.click('#outline');
  const text = await page.inputValue('#text');
  await page.click('#writeClose');
  return text;
}
async function paste(page, text) { await page.click('#paste'); await page.fill('#text', text); await page.click('#writeGo'); await page.waitForSelector('#desk:visible'); }
const row = (page, name) => page.locator('#board [data-id]').filter({ hasText: name }).first();
const add = async (page, text) => { await page.fill('#line', text); await page.press('#line', 'Enter'); };
const tool = (page, name) => page.locator('#tools button', { hasText: name }).click();
async function saveAs(page, name, fields = {}) {
  if (!await page.locator('#ask[open]').count()) await page.click('#save');
  for (const [key, value] of Object.entries(fields)) { const el = page.locator(`#ask select[name="${key}"]`); if (await el.count()) await el.selectOption(value); else await page.check(`#ask input[name="${key}"][value="${value}"]`); }
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('#askGo')]);
  const to = path.join(dir, `${name}.${file.suggestedFilename().split('.').pop()}`);
  await file.saveAs(to);
  await page.waitForSelector('#done[open]');
  const say = await page.innerText('#done');
  await page.click('#doneClose');
  return { to, say, file: file.suggestedFilename() };
}

const PARTS = {
  async use(browser) { // 빈 표에서 한 줄씩
    const { page, close } = await open(browser);
    await page.click('#blank');
    check('누르자마자 적을 수 있음', await page.evaluate(() => document.activeElement.id === 'line'));
    await page.click('#save');
    check('빈 표는 저장 대신 안내', /한 줄이라도/.test(await page.innerText('#toast')) && !await page.locator('#ask[open]').count());
    for (const text of ['시장조사 1/4~1/15 김민수', '설계 2주 이서연', '중간보고 2/5', '개발 2월 8일부터 3주']) await add(page, text);
    same('한 줄씩 적기', await outline(page), '시장조사 / 2027-01-04~2027-01-15 / 김민수\n설계 / 2027-01-18~2027-01-29 / 이서연 / 앞: 시장조사\n중간보고 / 2027-02-05\n개발 / 2027-02-08~2027-02-26');
    await row(page, '시장조사').click(); await tool(page, '단계 넣기');
    await page.fill('#ask [name=name]', '준비'); await page.click('#askGo');
    check('단계는 고른 일정 바로 위에', (await outline(page)).startsWith('[준비]\n시장조사'));
    await add(page, '회의 1일');
    check('단계를 고른 채 적으면 그 단계 맨 끝에', (await outline(page)).endsWith('회의 / 2027-03-02 / 앞: 개발'), await outline(page));
    await page.keyboard.press('Tab');
    await row(page, '회의').click(); await page.keyboard.press('Delete');
    check('지우기', !/회의/.test(await outline(page)));
    await page.click('#undo'); check('되돌리기', /회의/.test(await outline(page)));
    await page.click('#redo'); check('다시 하기', !/회의/.test(await outline(page)));
    await page.fill('#title', '2027 추진일정'); await page.press('#title', 'Enter');
    await page.click('#undo'); same('제목은 한 번에 되돌아감', await page.inputValue('#title'), '');
    await page.click('#redo'); same('제목', await page.inputValue('#title'), '2027 추진일정');
    await page.evaluate(() => { const data = new DataTransfer(); data.setData('text/plain', '교육\t3/8\t3/12\n평가\t3/15\t3/19'); document.querySelector('#line').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); });
    check('한 줄 칸에 엑셀 칸을 붙여도 들어감', /교육 \/ 2027-03-08~2027-03-12\n평가 \/ 2027-03-15~2027-03-19/.test(await outline(page)), await outline(page));
    await page.selectOption('#unit', 'day'); check('하루씩 볼 때 칸이 날마다', await page.locator('#board').evaluate((el) => el.scrollWidth > el.clientWidth));
    await page.screenshot({ path: path.join(dir, 'use.png') });
    await close();
  },
  async edit(browser) { // 고치는 창과 이어 붙임
    const { page, close } = await open(browser);
    await paste(page, '철거 1/4~1/6\n목공 5일\n도배 3일\n청소 1/25');
    await row(page, '철거').dblclick();
    await page.fill('#ask [name=days]', '5'); same('일수를 바꾸면 끝나는 날이 따라감', await page.inputValue('#ask [name=end]'), '2027-01-08');
    await page.fill('#ask [name=end]', '2027-01-12'); same('끝나는 날을 바꾸면 일수가 따라감', await page.inputValue('#ask [name=days]'), '7');
    await page.fill('#ask [name=start]', '2027-01-05'); same('시작을 옮기면 길이는 그대로', await page.inputValue('#ask [name=end]'), '2027-01-13');
    await page.fill('#ask [name=done]', '50'); await page.selectOption('#ask [name=color]', '3'); await page.click('#askGo');
    same('이어 붙인 일정이 같이 밀림', await outline(page), '철거 / 2027-01-05~2027-01-13 / 50%\n목공 / 2027-01-14~2027-01-20 / 앞: 철거\n도배 / 2027-01-21~2027-01-25 / 앞: 목공\n청소 / 2027-01-25');
    await row(page, '청소').click(); await page.keyboard.press('F2');
    await page.selectOption('#ask [name=after]', { label: "'도배'이(가) 끝나면 바로" });
    check('이어 붙이면 날짜 칸이 사라짐', !await page.locator('#ask [name=start]:visible').count());
    await page.click('#askGo');
    check('이어 붙이기', (await outline(page)).endsWith('청소 / 2027-01-26 / 앞: 도배'), await outline(page));
    await row(page, '철거').click(); await tool(page, '고치기');
    const fronts = await page.locator('#ask [name=after] option').allInnerTexts();
    same('뒤에 붙은 일정을 앞에 붙이는 것은 못 고름', fronts.length, 0);
    await page.click('#askCancel');
    await page.click('#shift'); await page.fill('#ask [name=start]', '2027-02-01'); await page.click('#askGo');
    check('날짜 한꺼번에 옮기기', (await outline(page)).startsWith('철거 / 2027-02-01~2027-02-11'), await outline(page)); // 설 연휴 뺌
    await page.click('#home'); await paste(page, '철거 1/4~1/8\n목공 2일');
    await page.click('#shape'); await page.locator('#looks button', { hasText: '쉬는 날 없이' }).click(); await page.locator('#looks button', { hasText: '다 골랐어요' }).click();
    check('쉬는 날을 안 빼면 붙은 일정이 바로 다음 날부터', /목공 \/ 2027-01-09~2027-01-10/.test(await outline(page)), await outline(page));
    await page.click('#outline'); await page.fill('#text', '[공사]\n철거 2/1~2/3\n목공 / 2027-02-04~2027-02-08 / 앞: 철거\n새 일 2/10'); await page.click('#writeGo');
    same('글로 고치기', await outline(page), '[공사]\n철거 / 2027-02-01~2027-02-03\n목공 / 2027-02-04~2027-02-08 / 앞: 철거\n새 일 / 2027-02-10');
    await row(page, '목공').click(); await tool(page, '위로'); await row(page, '목공').click(); await page.keyboard.press('Alt+ArrowUp');
    check('순서 바꾸기', (await outline(page)).startsWith('목공'), await outline(page));
    await close();
  },
  async drag(browser) {
    const { page, close } = await open(browser);
    await paste(page, '가 1/4~1/8\n나 1/11~1/15');
    await page.selectOption('#unit', 'day');
    const bar = async (name) => { const at = await page.locator('#board .gt-bar').filter({ has: page.locator(':scope') }).nth(name === '가' ? 0 : 1).boundingBox(); return at; };
    const pull = async (x, y, by) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + by / 2, y, { steps: 4 }); await page.mouse.move(x + by, y, { steps: 4 }); await page.mouse.up(); };
    await row(page, '가').click();
    let box = await bar('가'); let cell = box.width / 5;
    await pull(box.x + box.width / 2, box.y + box.height / 2, cell * 7);
    check('막대를 끌어 한 주 뒤로', (await outline(page)).startsWith('가 / 2027-01-11~2027-01-15'), await outline(page));
    box = await bar('가'); cell = box.width / 5; await pull(box.x + box.width - 3, box.y + box.height / 2, cell * 3); // 칸 너비는 기간에 따라 바뀜
    check('끝을 끌어 늘리기', (await outline(page)).startsWith('가 / 2027-01-11~2027-01-18'), await outline(page));
    box = await bar('가'); cell = box.width / 8; await pull(box.x + 3, box.y + box.height / 2, -cell * 3);
    check('앞을 끌어 늘리기', (await outline(page)).startsWith('가 / 2027-01-08~2027-01-18'), await outline(page));
    await row(page, '나').click(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Shift+ArrowRight');
    check('화살표로 옮기고 늘리기', (await outline(page)).endsWith('나 / 2027-01-12~2027-01-19'), await outline(page));
    for (let i = 0; i < 5; i += 1) await page.click('#undo');
    same('모두 되돌리기', await outline(page), '가 / 2027-01-04~2027-01-08\n나 / 2027-01-11~2027-01-15');
    await close();
  },
  async phone(browser) {
    const { page, close } = await open(browser, PHONE);
    const fits = async (label) => check(`${label}: 넘침·작은 단추 없음`, await page.evaluate(() => { const top = document.querySelector('dialog[open]') ?? document.querySelector('.pt'); const out = [...top.querySelectorAll('button,input:not([type=radio]):not([type=checkbox]),select')].filter((b) => b.offsetHeight && !b.closest('#board') && (b.offsetHeight < 43 || (b.tagName === 'BUTTON' && b.scrollWidth > b.clientWidth + 1) || b.getBoundingClientRect().right > innerWidth + 1)).map((b) => b.id || b.textContent); return document.documentElement.scrollWidth > innerWidth + 1 ? ['넓음', ...out] : out; }).then((out) => { if (out.length) console.log('  ', out); return !out.length; }));
    await fits('처음');
    await page.locator('#blank').tap(); await page.keyboard.type('장보기 1/4~1/5'); await page.keyboard.press('Enter'); await page.keyboard.type('요리 2일'); await page.locator('#lineGo').tap();
    check('자판을 안 닫고 이어 적음', await page.evaluate(() => document.activeElement.id === 'line'));
    await page.locator('#title').tap(); await page.locator('#board').tap({ position: { x: 20, y: 300 } }); await page.waitForTimeout(300);
    await fits('표');
    await page.locator('#shape').tap(); await fits('모양'); check('모양을 고르는 동안 표가 보임', await page.locator('#board').evaluate((el) => el.clientHeight > 150)); await page.locator('#looks button', { hasText: '다 골랐어요' }).tap();
    await row(page, '장보기').tap(); await page.locator('#tools button', { hasText: '고치기' }).tap(); await fits('고치기'); await page.locator('#askCancel').tap();
    const knob = page.locator('#board .gt-end:visible, #board .gt-knob:visible').first();
    check('끝을 끄는 동그라미', await knob.count() === 1);
    if (await knob.count()) { const box = await knob.boundingBox(); check('동그라미가 손가락만 함', box.width >= 24, box); }
    await page.locator('#outline').tap(); await fits('글로 보기'); await page.locator('#writeClose').tap();
    await page.locator('#save').tap(); await fits('저장'); check('휴대폰은 그림부터', await page.isChecked('#ask input[value=png]')); await page.locator('#askCancel').tap();
    await page.screenshot({ path: path.join(dir, 'phone.png') });
    await close();
  },
  async paste(browser) {
    const { page, close } = await open(browser);
    const cases = { 표: ['작업\t시작일\t종료일\t담당\n조사\t2027-01-04\t2027-01-15\t김민수', '조사 / 2027-01-04~2027-01-15 / 김민수'], 주차: ['1주차: 조사\n2~3주차: 설계', '조사 / 2027-01-04~2027-01-08\n설계 / 2027-01-11~2027-01-22'], 머메이드: ['gantt\n title 일정\n section 기획\n 조사 :a1, 2027-01-04, 5d\n 설계 :after a1, 3d', '[기획]\n조사 / 2027-01-04~2027-01-08\n설계 / 2027-01-09~2027-01-11 / 앞: 조사'], 이름만: ['조사\n설계', '조사 / 2026-12-31~2027-01-06\n설계 / 2027-01-07~2027-01-13 / 앞: 조사'], 특수: ['<b>굵게</b> & "따옴표" 1/4~1/5', '<b>굵게</b> & "따옴표" / 2027-01-04~2027-01-05'] };
    for (const [name, [text, want]] of Object.entries(cases)) { await paste(page, text); same(`붙여넣기: ${name}`, await outline(page), want); await page.click('#home'); }
    await page.click('#paste'); await page.click('#writeGo'); check('빈 글은 안내', /붙여넣어/.test(await page.innerText('#toast')));
    await close();
  },
  async files(browser) { // 여기서 저장한 엑셀을 다시 열고, 폴더에 든 엑셀·글 파일도 엶
    for (const sample of ['business', 'site', 'event', 'study', 'repair']) {
      const { page, close } = await open(browser);
      await page.click(`[data-sample=${sample}]`); const text = await outline(page);
      const { to } = await saveAs(page, `again-${sample}`, { kind: 'xlsx' });
      await page.click('#home'); await page.setInputFiles('#file', to); await page.waitForSelector('#desk:visible');
      same(`${sample}: 엑셀로 저장했다 다시 열면 그대로`, await outline(page), text);
      await close();
    }
    for (const name of readdirSync(from)) {
      const { page, close } = await open(browser);
      await page.setInputFiles('#file', path.join(from, name));
      await page.waitForFunction(() => !document.querySelector('#busy[open]') && (document.querySelector('#start').hidden || !document.querySelector('#why').hidden || !document.querySelector('#toast').hidden || document.querySelector('#ask[open]')), null, { timeout: 60000, polling: 200 });
      if (await page.locator('#ask[open]').count()) await page.click('#askGo');
      const said = await page.locator('#why:visible, #toast:visible').allInnerTexts();
      const got = await page.locator('#desk:visible').count() ? await outline(page) : '';
      check(`${name}: 열리거나 까닭을 말함`, got || said.join('').length > 5);
      console.log('  ', (got || said.join(' ')).replace(/\n/g, ' ⏎ ').slice(0, 160));
      await close();
    }
  },
  async keep(browser) {
    const { page, close } = await open(browser);
    await page.click('[data-sample=site]'); await page.click('#home'); check('열어만 본 예시는 안 남음', !(await page.locator('#mineList li').count())); await page.click('[data-sample=site]'); await add(page, '첫 일 1/4'); const text = await outline(page);
    await page.clock.runFor(1000); await page.reload(); await page.waitForSelector('#mineList li');
    await page.locator('#mineList li button').first().click(); same('새로고침해도 남음', await outline(page), text);
    await add(page, '더한 일 1/4'); await page.click('#home'); await page.locator('#mineList li button').first().click(); check('처음으로 갔다 와도 남음', /더한 일/.test(await outline(page)));
    await page.click('#home'); await page.click('[data-sample=study]'); await add(page, '다른 일 1/5'); await page.click('#home'); check('둘 다 있음', await page.waitForFunction(() => document.querySelectorAll('#mineList li').length === 2, null, { timeout: 5000 }).then(() => true, () => false));
    await page.locator('#mineList li').first().locator('button', { hasText: '지우기' }).click(); await page.click('#askGo'); await page.waitForFunction(() => document.querySelectorAll('#mineList li').length === 1); check('지우기', true);
    await close();
  },
  async save(browser) {
    const long = Array.from({ length: 130 }, (_, i) => (i % 10 ? `${'길고 긴 추진 내용 '.repeat((i % 3) + 1)}${i} ${(i % 12) + 1}/${(i % 27) + 1}~${(i % 12) + 1}/28 담당부서 ${i} ${i % 100}%` : `[${i / 10 + 1}단계 — 준비와 시행 & <점검>]`)).join('\n');
    const PLANS = { business: null, site: null, event: null, study: null, repair: null, long, one: '보고 3/5', years: '1차년도 2027.1~2027.12\n2차년도 2028.1~2028.12\n3차년도 2029.1~2029.12 김민수', points: '착수 1/4\n중간보고 2/15\n최종보고 3/31', odd: '이름 없는 단계\n가 1/30~1/31\n🎉 축하 행사 2/28~3/1 김😀\nsuper-long-word-without-any-spaces-at-all-for-this-schedule 5월' };
    const KINDS = [['png'], ['pdf', { paper: 'a4' }], ['pdf', { paper: 'a3' }], ['pdf', { paper: 'tall' }], ['hwp', { end: 'hwp' }], ['hwp', { end: 'hwpx' }], ['pptx'], ['xlsx'], ['ics']];
    const press = async (page, name) => page.locator('#looks button', { hasText: name }).first().click();
    for (const [name, text] of Object.entries(PLANS).filter(([key]) => !one || one === key)) {
      const { page, close } = await open(browser);
      if (text) await paste(page, text); else await page.click(`[data-sample=${name}]`);
      const jobs = (await outline(page)).split('\n').filter((line) => !/^\[/.test(line)).length;
      for (const isAll of [true, false]) for (const unit of ['auto', 'day', 'week', 'month', 'quarter']) for (const look of ['막대', '칸 채우기']) for (const color of ['단계마다 색', '한 가지 색', '흑백']) {
        if (!isAll && (color !== '단계마다 색' || unit === 'auto')) continue; // 다 끈 것은 모양만
        await page.selectOption('#unit', unit);
        if (!await page.locator('#looks:visible').count()) await page.click('#shape');
        await page.locator('#looks button', { hasText: new RegExp(`^${look}$`) }).click(); await press(page, color);
        for (const show of ['담당', '기간', '진행률']) if ((await page.locator('#looks button', { hasText: show }).getAttribute('aria-pressed') === 'true') !== isAll) await press(page, show);
        for (const [kind, more = {}] of KINDS) {
          const label = [name, isAll ? '다' : '없이', unit, look, color, kind, ...Object.values(more)].join('-').replace(/ /g, '');
          try { await saveAs(page, label, { kind, ...more }); } catch (e) { check(label, false, e.message); await page.keyboard.press('Escape'); }
        }
      }
      writeFileSync(path.join(dir, `${name}.count`), String(jobs));
      await close();
    }
    const { page, close } = await open(browser); // 한글 파일은 우리 엔진으로 다시 엶
    await page.click('#blank');
    for (const file of readdirSync(dir).filter((f) => /\.hwpx?$/.test(f))) {
      const count = Number(readFileSync(path.join(dir, `${file.split('-')[0]}.count`), 'utf8'));
      const got = await page.evaluate(async (data) => {
        const base = [...document.querySelectorAll('script[type=module]')].map((s) => s.src).find((s) => /gantt\/js\/app/.test(s)).replace(/gantt\/js\/app.*/, '');
        const { openHwp } = await import(`${base}hwp/js/engine.js`);
        const doc = await openHwp(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), () => {});
        const out = { pages: doc.pageCount(), svg: doc.renderPageSvg(0).length };
        doc.free();
        return out;
      }, readFileSync(path.join(dir, file)).toString('base64')).catch((e) => ({ why: e.message }));
      check(`${file} 다시 열림`, got.pages >= 1 && got.pages <= Math.ceil(count / 18) + 1 && got.svg > 2000, { ...got, count });
    }
    await close();
    const tests = path.join(dir, '..', 'gantt_files.py');
    writeFileSync(tests, `
import glob, os, re, subprocess, sys
import openpyxl, pptx
bad = 0
for f in sorted(glob.glob(sys.argv[1] + '/*')):
    name, kind = os.path.basename(f), f.rsplit('.', 1)[1]
    if kind in ('count', 'hwp', 'hwpx'): continue
    count = int(open(sys.argv[1] + '/' + name.split('-')[0] + '.count').read()) if '-' in name else 0
    try:
        if kind == 'xlsx':
            w = openpyxl.load_workbook(f); s = w.worksheets[0]
            got = sum(1 for r in s.iter_rows(min_row=6, max_col=1, values_only=True) if r[0])
            assert got >= count, (got, count)
        elif kind == 'pptx':
            p = pptx.Presentation(f); assert len(p.slides) >= 1
            for slide in p.slides:
                for s in slide.shapes: assert s.left >= -9525 and s.top >= -9525 and s.left + s.width <= p.slide_width + 9525 and s.top + s.height <= p.slide_height + 9525, (s.name, s.left, s.top, s.width, s.height)
        elif kind == 'pdf':
            out = subprocess.run(['pdfinfo', f], capture_output=True, text=True).stdout; pages = int(re.search(r'Pages:\\s+(\\d+)', out)[1]); assert 1 <= pages <= count // 10 + 2, pages
        elif kind == 'png' and '-' in name:
            d = open(f, 'rb').read(); wide, tall = int.from_bytes(d[16:20], 'big'), int.from_bytes(d[20:24], 'big'); assert d[:4] == b'\\x89PNG' and wide > 300 and tall > 200 and wide * tall < 17e6, (wide, tall)
        elif kind == 'ics': assert open(f, encoding='utf-8').read().count('BEGIN:VEVENT') == count
    except Exception as e: bad += 1; print('나쁨', name, repr(e)[:300])
print('파일', len(glob.glob(sys.argv[1] + '/*')), '나쁨', bad); sys.exit(bool(bad))`);
    try { console.log(execFileSync('python3', ['-I', '-W', 'ignore', tests, dir], { encoding: 'utf8', maxBuffer: 1e8 })); } catch (e) { check('다른 프로그램으로 열기', false, e.stdout); }
  },
};
(async () => {
  const browser = await chromium.launch();
  for (const [name, run] of Object.entries(PARTS)) if (!only || only === name) try { await run(browser); } catch (e) { check(`${name} 끝까지`, false, e.message); }
  await browser.close();
  console.log(bad ? `나쁨 ${bad}` : '모두 좋음');
  process.exit(bad ? 1 : 0);
})();
