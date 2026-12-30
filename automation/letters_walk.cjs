// 글자 수·글 정리: 드문 글 × 모든 단추 × 모든 선택. node automation/letters_walk.cjs <주소> [사진 둘 폴더]
// 글자가 말없이 사라지거나, 되돌려도 안 돌아오거나, 넘치거나, 오류가 나면 '나쁨'
const fs = require('node:fs');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const [url, dir = path.join(require('node:os').tmpdir(), 'letters-walk')] = process.argv.slice(2);
fs.mkdirSync(dir, { recursive: true });
const NOTICE = '2026년 청년 주거비 지원 공고\n이 사업은 청년의 주거비 부담을 줄이기 위하여 마련되었습\n니다. 신청하려는 사람은 먼저 주민센터에 방문하여야 하며\n서류를 냅니다. 몇일 안에 답이 옵니다. 그러면 되요.\n1. 신청서\n2. 통장 사본\n\n문의: 02-120, 010-1234-5678, help@example.com  www.example.com\n★ 많은 신청 바랍니다 😀';
const TEXTS = {
  공고문: NOTICE,
  한글자: '가',
  빈칸만: ' \n\t\n ',
  이모지만: '😀👨‍👩‍👧‍👦🇰🇷1️⃣\n★★★',
  영어: 'Hello world. This is a long sen-\ntence that keeps going on\nuntil the very end.\n"Don\'t panic," she said.',
  자판: 'dkssudgktpdy qksrkqtmqslek\nㅗ디ㅣㅐ 재깅',
  목록: '사과\n배\n사과\n 배 \n감\n10번\n2번\n\n사과',
  한줄목록: '홍길동, 김철수, 이영희;박민수',
  엑셀: '이름\t전화\t금액\n홍길동\t010-1234-5678\t1,234,500\n"김 ""철"" 수"\t02-345-6789\t-3.5',
  윈도우줄: '첫 줄  입니다\r\n\r\n\r\n둘째 줄입니다\r\n',
  흩어진한글: '한글 파일 이름입니다'.normalize('NFD'),
  특수: '<b>굵게</b> & $& $1 \\n \\ / (괄호) [대괄호] {중괄호} ^^ 【공지】\u200b\u00a0끝　전각ＡＢＣ',
  띄지않은긴글: '가나다라마바사아자차카타파하'.repeat(400),
  아주긴글: `${NOTICE}\n\n`.repeat(400),
};
const SCREENS = { phone: devices['Galaxy S9+'], pc: { viewport: { width: 1280, height: 800 } } };
let bad = 0;
const check = (name, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', name, ok ? '' : String(more).slice(0, 300)); };
const solid = (text) => text.normalize('NFC').replace(/[\s\u200b\u200c\ufeff\u00ad]/g, '');
/** 이 단추가 글자를 지우거나 바꿔도 되는가. 되는 것은 단위 검사(tests/test_letters_tool.mjs)가 봄 */
const KEEPS = {
  '끊긴 줄 잇기': (a, b) => solid(b).replace(/-/g, '') === solid(a).replace(/-/g, ''),
  '빈 줄·빈칸 정리': (a, b) => solid(a) === solid(b) && !/ {2}|\n{3}|^\s|\s$/.test(b),
  '이모지·기호 지우기': (a, b) => (a.match(/[가-힣A-Za-z]/g) ?? []).join('') === (b.match(/[가-힣A-Za-z]/g) ?? []).join('') && !/😀|★/.test(b.replace(/★/g, (m) => (KEEPS.emojiOnly ? '' : m))),
  '줄 순서 바꾸기': (a, b) => a.split(/\r?\n/).filter((l) => l.trim()).sort().join('\n') === b.split('\n').sort().join('\n'),
  '줄마다 번호·따옴표 붙이기': (a, b) => a.split(/\r?\n/).filter((l) => l.trim()).every((l) => b.includes(l)),
  '겹친 줄 지우기': (a, b) => a.split(/\r?\n/).filter((l) => l.trim()).every((l) => b.toLowerCase().replace(/[ \t]+/g, ' ').includes(l.trim().toLowerCase().replace(/[ \t]+/g, ' '))),
};

(async () => {
  const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } });
  for (const [screen, { defaultBrowserType, ...device }] of Object.entries(SCREENS)) {
    const context = await browser.newContext({ ...device, deviceScaleFactor: 1, locale: 'ko-KR', acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    const value = () => page.inputValue('#text');
    const put = (text) => page.evaluate((t) => { const el = document.querySelector('#text'); el.value = t; el.setSelectionRange(0, 0); el.dispatchEvent(new Event('input', { bubbles: true })); }, text);
    const said = async () => (await page.locator('#toast').textContent().catch(() => '')) ?? '';
    const quiet = () => page.evaluate(() => { const t = document.querySelector('#toast'); if (t) t.textContent = ''; });
    const wide = async (name) => { const over = await page.evaluate(() => [document.documentElement.scrollWidth - document.documentElement.clientWidth, ...[...document.querySelectorAll('dialog[open]')].map((d) => d.scrollWidth - d.clientWidth)]); check(`${screen} ${name} 옆으로 안 넘침`, over.every((n) => n <= 0), over); };
    const open = async () => { await page.goto(url); await page.waitForSelector('.pt.is-ready'); };
    await open();
    const jobs = await page.evaluate(() => [...document.querySelectorAll('#tiles b, #others button')].map((el) => el.textContent));
    check(`${screen} 단추 ${jobs.length}개`, jobs.length === 13, jobs);
    await page.evaluate(() => { document.querySelector('.lt-more').open = true; });
    const press = (name) => page.evaluate((n) => [...document.querySelectorAll('#tiles button, #others button')].find((b) => (b.querySelector('b') ?? b).textContent === n).click(), name);

    /* 1. 빈 글에서 모든 단추: 알려 주고 아무 일도 없음 */
    for (const name of jobs) { await quiet(); await press(name); check(`${screen} 빈 글 ${name}`, /먼저 글을/.test(await said()) && !(await page.isVisible('dialog[open]'))); }

    /* 2. 글마다 모든 단추, 단추마다 모든 선택 */
    for (const [title, text] of Object.entries(TEXTS)) {
      await put(text);
      await page.waitForFunction((n) => Number(document.querySelector('#n-all').textContent.replace(/,/g, '')) === n, [...text.replace(/\r\n/g, '\n')].length, { timeout: 8000 }).catch(() => {});
      const shown = Number((await page.innerText('#n-all')).replace(/,/g, ''));
      check(`${screen} ${title} 글자 수 ${shown}`, shown === [...text.replace(/\r\n/g, '\n')].length, [...text].length);
      await wide(title);
      if (!text.trim()) continue;
      const start = await value();
      for (const name of jobs) {
        if (name === '원고지로 뽑기' && title === '아주긴글') continue; // 아래에서 따로
        // 이 단추의 라디오 선택을 모두 모음
        await put(start); await quiet(); await press(name);
        await page.waitForTimeout(40);
        const asks = await page.isVisible('dialog[open]');
        const radios = asks ? await page.evaluate(() => [...document.querySelectorAll('dialog[open] input[type=radio]')].map((r) => r.value)) : [];
        const fills = asks && name !== '원고지로 뽑기' ? await page.locator('dialog[open] input[type=text]').count() : 0;
        for (const choice of radios.length ? radios : [null]) {
          const tag = `${screen} ${title} × ${name}${choice ? ` × ${choice}` : ''}`;
          if (choice !== (radios[0] ?? null)) { await put(start); await quiet(); await press(name); await page.waitForSelector('dialog[open]'); }
          if (choice) await page.evaluate((v) => { const r = [...document.querySelectorAll('dialog[open] input[type=radio]')].find((el) => el.value === v); r.click(); }, choice);
          if (fills) { await page.locator('dialog[open] input[type=text]').nth(0).fill(name === '찾아 바꾸기' ? '사' : '<'); await page.locator('dialog[open] input[type=text]').nth(1).fill('$&'); }
          if (asks) {
            const down = name === '원고지로 뽑기' ? page.waitForEvent('download', { timeout: 60000 }).catch(() => null) : null;
            await page.click('#askGo');
            if (down) {
              const got = await down;
              const bytes = got && fs.readFileSync(await got.path());
              check(tag, bytes?.subarray(0, 5).toString() === '%PDF-' && !bytes.includes('NaN'), bytes?.length);
              await page.click('dialog[open] .pt-main');
              continue;
            }
          }
          await page.waitForTimeout(30);
          const [after, note] = [await value(), await said()];
          KEEPS.emojiOnly = choice === 'emoji';
          const kept = after === start || !KEEPS[name] || KEEPS[name](start, after);
          check(tag, note.trim() && kept && !/undefined|NaN|null/.test(note + (/undefined|NaN|null/.test(start) ? '' : after)) && (after !== start || !/되돌리기$/.test(note)), `${note} | ${JSON.stringify(after.slice(0, 150))}`);
          if (after !== start) {
            if (after.trim() && (choice === 'one' || choice === 'auto' || choice === 'marks')) { // 두 번 눌러도 더 바뀌지 않음
              await quiet(); await press(name); await page.click('#askGo'); await page.waitForTimeout(30);
              check(`${tag} 두 번`, (await value()) === after, (await value()).slice(0, 100));
              if ((await value()) !== after) await page.click('#back');
            }
            await page.click('#back');
            check(`${tag} 되돌리기`, (await value()) === start);
          }
        }
      }
    }

    /* 3. 고른 부분만 */
    await put('사과  둘\n배  셋\n감  넷');
    await page.evaluate(() => document.querySelector('#text').setSelectionRange(6, 10));
    await press('빈 줄·빈칸 정리'); await page.click('#askGo');
    check(`${screen} 고른 부분만 고침`, (await value()) === '사과  둘\n배 셋\n감  넷' && /고른 부분/.test(await said()), await value());
    await page.focus('#text'); await page.keyboard.press('Control+z');
    check(`${screen} Ctrl+Z 로 되돌림`, (await value()) === '사과  둘\n배  셋\n감  넷', await value());

    await put('되요'); await press('틀리기 쉬운 말'); await page.click('#askGo'); await page.focus('#text'); await page.keyboard.press('End'); await page.keyboard.type(' 끝');
    await page.click('#back'); const first = await value(); const told = await said(); await page.click('#toast button');
    check(`${screen} 되돌려도 직접 쓴 글을 되살림`, first === '돼요' && /직접 쓴 것/.test(told) && (await value()) === '돼요 끝', `${first} ${told} ${await value()}`);
    await page.click('#back'); await page.click('#back'); check(`${screen} 두 번 되돌리면 처음 글`, (await value()) === '되요', await value());
    await page.click('#redo'); await page.click('#redo'); check(`${screen} 다시 하기로 끝까지`, (await value()) === '돼요 끝' && (await page.isDisabled('#redo')), await value());
    await page.click('#wipe'); await page.waitForTimeout(700); await open(); await page.click('#back'); check(`${screen} 새로 연 뒤에도 지운 글을 되살림`, (await value()) === '돼요 끝', await value()); await page.evaluate(() => { document.querySelector('.lt-more').open = true; });

    await put(`${'처음 줄입니다\n'.repeat(80)}끝 되요`); await page.evaluate(() => { document.querySelector('#text').scrollTop = 0; }); await press('틀리기 쉬운 말'); await page.click('#askGo');
    const [low, most] = await page.evaluate(() => { const el = document.querySelector('#text'); return [el.scrollTop, el.scrollHeight - el.clientHeight]; }); check(`${screen} 고친 곳을 보여 줌`, low > most - 120, [low, most]);
    await press('줄마다 번호·따옴표 붙이기'); await page.click('#askGo'); check(`${screen} 처음부터 바뀌면 맨 위`, (await page.evaluate(() => document.querySelector('#text').scrollTop)) === 0);
    await page.click('#copy'); await page.waitForTimeout(80); check(`${screen} 복사한 뒤 고른 것을 풂`, await page.evaluate(() => { const el = document.querySelector('#text'); return el.selectionStart === el.selectionEnd && document.activeElement !== el; }));

    /* 4. 글자 수 제한 */
    await put('가나 다라 마바사');
    for (const [way, most, left, at] of [['all', 5, '4자 넘었어요', '라 마바사'.length], ['tight', 7, '딱 맞아요'], ['bytes', 20, '4바이트 더 쓸 수 있어요'], ['utf8', 9, '14바이트 넘었어요']]) {
      await page.selectOption('#goal', 'own'); await page.fill('#own', String(most)); await page.selectOption('#way', way);
      check(`${screen} 제한 ${way} ${most}`, (await page.innerText('#goalSay')) === left, await page.innerText('#goalSay'));
      if (at) { await page.click('#pickOver'); check(`${screen} 넘은 부분을 고름`, (await page.evaluate(() => { const el = document.querySelector('#text'); return el.selectionEnd - el.selectionStart; })) === 4); }
    }
    await wide('제한 켬');
    await page.fill('#own', ''); check(`${screen} 제한을 비우면 안 셈`, !(await page.isVisible('#goalSay')));
    for (const goal of ['300', '2000', '0']) { await page.selectOption('#goal', goal); check(`${screen} 제한 ${goal}`, (await page.isVisible('#goalSay')) === (goal !== '0')); }

    await put('같은 줄입니다\n같은 줄입니다\n같은 줄입니다'); await page.selectOption('#goal', 'own'); await page.selectOption('#way', 'all'); await page.fill('#own', '10'); await page.click('#pickOver'); await press('겹친 줄 지우기');
    check(`${screen} 넘은 부분을 본 뒤에도 글 모두를 고침`, (await value()) === '같은 줄입니다', await value());
    await page.selectOption('#goal', '1500 u'); check(`${screen} 생활기록부는 한글 3바이트`, (await page.innerText('#n-bytes')) === '19' && /1,481바이트 더/.test(await page.innerText('#goalSay')), await page.innerText('#goalSay')); await page.selectOption('#goal', '0');

    /* 5. 복사·저장·파일 열기·이어 쓰기 */
    await put(NOTICE); await page.click('#copy'); await page.waitForTimeout(100);
    check(`${screen} 복사`, (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r/g, '') === NOTICE && /복사했어요/.test(await said()));
    const down = page.waitForEvent('download'); await page.click('#save');
    check(`${screen} 저장`, fs.readFileSync(await (await down).path(), 'utf8').replace(/\r\n/g, '\n') === NOTICE);
    await page.click('dialog[open] .pt-main');
    const files = { '글.txt': [Buffer.from('가나다\r\n라'), '가나다\n라'], '옛글.txt': [Buffer.from([0xb0, 0xa1, 0xb3, 0xaa]), '가나'], '메모장.txt': [Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('안녕', 'utf16le')]), '안녕'], '빈것.txt': [Buffer.alloc(0), ''], '사진.txt': [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2]), null], '문서.hwp': [Buffer.from('abc'), null], '사진.jpg': [Buffer.from('abc'), null] };
    for (const [name, [bytes, want]] of Object.entries(files)) {
      await put('원래 글'); await quiet(); fs.writeFileSync(path.join(dir, name), bytes); await page.setInputFiles('#file', path.join(dir, name)); await page.waitForTimeout(200);
      const now = await value();
      check(`${screen} 파일 ${name}`, want === null ? now === '원래 글' && /글 파일/.test(await said()) : now === want, `${now} ${await said()}`);
    }
    await put('이어서 쓸 글'); await page.selectOption('#goal', '500'); await page.waitForTimeout(700); await open();
    check(`${screen} 다시 열면 이어 씀`, (await value()) === '이어서 쓸 글' && /더 쓸 수/.test(await page.innerText('#goalSay')));
    await page.click('#wipe'); check(`${screen} 모두 지움`, (await value()) === ''); await page.click('#toast button'); check(`${screen} 지운 것 되돌림`, (await value()) === '이어서 쓸 글');

    /* 6. 아주 긴 글: 원고지, 치는 동안 안 멈춤 */
    await put(TEXTS.아주긴글); await page.focus('#text');
    const from = Date.now(); await page.keyboard.type('가나다라마'); check(`${screen} 긴 글에 다섯 자 치기 ${Date.now() - from}ms`, Date.now() - from < 2500);
    await press('원고지로 뽑기'); const big = page.waitForEvent('download', { timeout: 180000 }); await page.click('#askGo');
    check(`${screen} 긴 글 원고지`, fs.statSync(await (await big).path()).size > 100000); await page.click('dialog[open] .pt-main');

    /* 7. 화면: 작은 단추, 자세히 */
    await page.click('#detail summary'); await page.waitForTimeout(500);
    check(`${screen} 자주 쓴 낱말`, (await page.locator('#words li').count()) > 2); await wide('자세히');
    const small = await page.evaluate(() => [...document.querySelectorAll('.pt button, .pt summary')].filter((el) => el.checkVisibility() && el.getBoundingClientRect().height < 40).map((el) => el.innerText));
    check(`${screen} 작은 단추 없음`, !small.length, small);
    check(`${screen} 오류 없음`, !errors.length, errors.join(' | '));
    await context.close();
  }
  await browser.close();
  console.log(bad ? `나쁨 ${bad}개` : '모두 좋음');
  process.exitCode = bad ? 1 : 0;
})();
