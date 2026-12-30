// 문서를 AI용 글로 바꾸는 도구를 실제 브라우저로 모두 눌러 봄: LC_ALL=C.UTF-8 node automation/markdown_walk.cjs <주소> <문서 폴더(여러 형식이 든)> <결과 폴더> [files|screen|phone 가운데 하나만]
// 폴더의 문서를 모두 넣어 '시킬 일 × 가리기 × 나누기'를 돌리고, 복사된 글에 개인정보가 안 남는지·되돌리면 똑같은지·나눠도 빠진 글이 없는지 봄
const { chromium, devices } = require('playwright');
const { readFileSync, readdirSync, mkdirSync, writeFileSync, statSync } = require('node:fs');
const path = require('node:path');

const [url, from, dir, only] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, ok ? '' : String(more).slice(0, 400)); };
const bare = (text) => text.replace(/\s/g, '');

async function open(browser, look = { viewport: { width: 1280, height: 900 } }) {
  const { defaultBrowserType, ...more } = look;
  const context = await browser.newContext({ ...more, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
  const page = await context.newPage();
  page.on('pageerror', (e) => check('화면 오류 없음', false, e.message));
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  return { page, close: () => context.close() };
}
/** 넣고, 열리거나 까닭이 나올 때까지 */
async function put(page, files, password = '') {
  await page.evaluate(() => { document.querySelector('#toast').hidden = true; document.querySelector('#why').hidden = true; document.querySelector('#name').textContent = ''; });
  await page.setInputFiles('#file', files);
  for (;;) {
    const now = await page.waitForFunction(() => {
      const seen = (id) => document.querySelector(id).checkVisibility();
      if (document.querySelector('#pwBox').open) return 'password';
      return !document.querySelector('#busy').open && (seen('#why') || seen('#toast') || (seen('#work') && document.querySelector('#name').textContent)) && 'done';
    }, null, { timeout: 240000 }).then((h) => h.jsonValue());
    if (now === 'done') return;
    if (!password) { await page.click('#pwCancel'); return; }
    await page.fill('#pwText', password);
    await page.click('#pwBox .pt-main');
    await page.waitForTimeout(200);
  }
}
const paste = (page) => page.evaluate(() => navigator.clipboard.readText());
/** 끝까지 복사한 글들 */
async function copyAll(page) {
  const out = [];
  do { await page.click('#copy'); await page.waitForTimeout(60); out.push(await paste(page)); } while (!/^\s*복사하기|^처음부터/.test(await page.textContent('#copy')) && out.length < 200);
  return out;
}
const body = (text) => text.slice(text.indexOf('\n\n---\n\n') + (text.includes('\n\n---\n\n') ? 7 : 0));
const secrets = async (page) => page.$$eval('#list li:not(.is-off)', (all) => all.map((li) => [li.children[0].textContent, li.children[1].textContent]));

const PARTS = {
  async files(browser) {
    const names = readdirSync(from).filter((name) => statSync(path.join(from, name)).isFile()).sort();
    const { page, close } = await open(browser);
    const kinds = {};
    for (const name of names) {
      await put(page, path.join(from, name), '1234');
      const expected = !/^못-/.test(name);
      if (await page.isVisible('#start')) { check(`${name}: ${expected ? '열림' : '까닭을 알림'}`, !expected && /[가-힣]{3}/.test(await page.textContent('#why')), await page.textContent('#why')); continue; }
      kinds[path.extname(name)] = (kinds[path.extname(name)] ?? 0) + 1;
      check(`${name}: 열림`, expected);
      await page.selectOption('#order', '');
      await page.setChecked('#hide', false);
      const [plain] = await copyAll(page);
      writeFileSync(path.join(dir, `${name}.md`), plain);
      check('  글이 있고 깨진 글자가 없음', /[\p{L}\p{N}]/u.test(plain) && !/�|\u0000|undefined|\[object|NaN\b|<\/?(?:td|tr|p|b)\b(?!>&)/.test(plain), plain);
      check('  표의 칸 수가 줄마다 같음', plain.split('\n').every((line, i, all) => !/^\|( --- \|)+$/.test(line) || [all[i - 1], all[i + 1]].filter(Boolean).every((near) => !near.startsWith('|') || near.replace(/\\\|/g, '').split('|').length === line.split('|').length)));
      await page.setChecked('#hide', true);
      const list = await secrets(page);
      const began = Date.now();
      for (const order of ['', 'sum', 'reply']) for (const size of ['0', '30000', '4000']) {
        await page.selectOption('#order', order);
        await page.evaluate((v) => { const s = document.querySelector('#size'); s.value = v; s.dispatchEvent(new Event('change')); }, size);
        const parts = await copyAll(page);
        const all = parts.map((part) => (parts.length > 1 || order || list.length ? body(part) : part));
        const joined = all.join('\n');
        const leaked = list.filter(([, value]) => new RegExp(`(^|[^\\d])${value.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&')}(?!\\d)`).test(joined));
        const right = await page.evaluate(async ([text, pairs]) => (await import('/wp-content/themes/first-lab/tools/markdown/js/mask.js')).restore(text, pairs.map(([label, value]) => ({ label, text: value }))).text, [joined, list]);
        const whole = parts.length === 1 ? bare(right) === bare(plain) : bare(plain).length <= bare(right).length && plain.split('\n').filter((l) => l.length < 1000 && l.trim() && !/^\| ---/.test(l)).every((l) => bare(right).includes(bare(l)));
        const fits = size === '0' || all.every((part) => part.length <= Number(size) * 1.3);
        if (leaked.length || !whole || !fits || (order && !/지어내지 말고/.test(parts.at(-1)))) check(`  시킬 일 '${order}' × ${size}자`, false, `샌 것 ${leaked.map(([, v]) => v)} 온전 ${whole} 길이 ${fits} 묶음 ${parts.length}`);
      }
      check(`  시킬 일 × 나누기 (가린 것 ${list.length}개, ${Date.now() - began}ms)`, true);
      await page.click('#other');
    }
    console.log('형식', JSON.stringify(kinds));
    await close();
  },

  async screen(browser) {
    const { page, close } = await open(browser);
    const shown = () => page.textContent('#view');
    await page.click('#sample');
    let list = await secrets(page);
    check('예시: 일곱 가지를 찾음', list.length >= 7, JSON.stringify(list));
    check('  이름표에 색', (await page.$$('#view mark')).length >= 8);
    await page.click('#hideBox summary');
    await page.click('#list li:first-child button');
    check('가리지 않기', (await shown()).includes(list[0][1])  && (await secrets(page)).length === list.length - 1, await page.textContent('#hideSay'));
    await page.click('#list li:first-child button');
    check('다시 가리기', !(await shown()).includes(list[0][1]));
    await page.fill('#words', '한빛상사, 640,000');
    check('더 가릴 말', !(await shown()).includes('한빛상사') && (await shown()).includes('[회사1]'));
    await page.click('#copy');
    await page.waitForTimeout(200);
    check('복사 알림과 되돌리기 칸', await page.isVisible('#return') && await page.isVisible('#gone') && (await page.$$('#gone a')).length === 3);
    const given = await paste(page);
    await page.fill('#answer', '**[회사1]** 님께. \\[전화1\\] 로 [이름 1] 에게 알려 주세요. [전화9]');
    await page.click('#turnBack');
    const back = await page.inputValue('#doneText');
    check('되돌리기', back === '**한빛상사** 님께. 010-0000-1234 로 김하늘 에게 알려 주세요. [전화9]' && /전화9/.test(await page.textContent('#doneInfo')), back);
    await page.click('#doneCopy');
    check('  되돌린 글 복사', (await paste(page)).trim() === back);
    await page.click('#doneClose');
    await page.fill('#answer', '이름표 없는 답');
    await page.click('#turnBack');
    check('  이름표가 없으면 알림', /이름표가 없어요/.test(await page.textContent('#toast')));
    await page.fill('#answer', '');
    await page.click('#turnBack');
    check('  비었으면 알림', /붙여 넣어/.test(await page.textContent('#toast')));
    await page.reload();
    await page.waitForSelector('.pt.is-ready');
    check('새로 열어도 되돌리기 칸이 남음', await page.isVisible('#return') && await page.isVisible('#start'));
    await page.fill('#answer', '[회사1]');
    await page.click('#turnBack');
    check('  되돌아옴', await page.inputValue('#doneText') === '한빛상사');
    await page.click('#doneClose');
    check('복사한 글에 시킬 말과 이름표 안내', /불리하거나/.test(given) && /이름표이니/.test(given));

    await page.reload();
    await page.waitForSelector('.pt.is-ready');
    await page.click('#paste');
    await page.fill('#askFields textarea', '[김서준] [오후 7:01] 나 늦어\n[박지호] [오후 7:02] 서준아 빨리 와');
    await page.click('#askGo');
    check('부르는 말은 같은 사람으로 셈', /이름 2\)/.test(await page.textContent('#hideSay')) && /김서준 → \[이름1\]/.test(await page.textContent('#swap')), await page.textContent('#hideSay'));
    check('  목록에서 바로 아래에', (await page.$$eval('#list li', (all) => all.map((li) => li.textContent))).findIndex((text) => /서준\[이름1\] 같은 사람/.test(text)) === 1);
    await page.click('#other');

    await page.click('#paste');
    await page.click('#askGo');
    check('빈 글은 안 넣음', /붙여 넣어 주세요/.test(await page.textContent('#toast')));
    await page.fill('#askFields textarea', '이름\t전화\n박하나\t010-1111-2222\n성명: 이두리, 이두리 님께 연락');
    await page.click('#askGo');
    check('붙여 넣은 표', /\| 이름 \| 전화 \|/.test(await shown()) && !/010-1111/.test(await shown()) && !/이두리/.test(await shown()), await shown());
    await page.selectOption('#order', 'own');
    check('직접 적기 칸', await page.isVisible('#own'));
    await page.fill('#own', '영어로 옮겨 주세요.');
    check('  적은 말이 앞에', /맨 앞에 붙는 말: 영어로 옮겨 주세요\.\n/.test(await page.textContent('#lead')));
    await page.click('#save');
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#doneSave')]);
    const saved = readFileSync(await file.path(), 'utf8');
    check('파일로 저장', file.suggestedFilename() === '붙여_넣은_글_AI용.md' && saved.endsWith(`---\n\n${await shown()}`) && saved.startsWith('영어로 옮겨'), file.suggestedFilename());
    await page.click('#doneClose');
    await page.setChecked('#hide', false);
    check('가리기 끄면 그대로', /010-1111-2222/.test(await shown()) && !/이름표이니/.test(await page.textContent('#lead')) && !(await page.isVisible('#hideBox')));
    await page.click('#copy');
    await page.waitForSelector('#gone:not([hidden])');
    check('  끄고 복사하면 알림', /그대로 들어 있어요/.test(await page.textContent('#goneSay')));
    await page.setChecked('#hide', true);
    check('  다시 켜면 복사 안내가 사라짐', !(await page.isVisible('#gone')));
    await page.click('#fix');
    await page.fill('#askFields textarea', '받는 사람: 최서윤\n전화 010-9999-8888');
    await page.click('#askGo');
    check('글 고치기: 고친 글도 가림', !/최서윤|9999/.test(await shown()) && /받는 사람: \[이름1\]/.test(await shown()), await shown());
    await page.selectOption('#order', '');
    await page.click('#other');
    check('  처음으로', await page.isVisible('#start') && !(await page.isVisible('#bar')));

    const two = readdirSync(from).filter((name) => /\.(hwp|docx|xlsx)$/.test(name) && !/^못-|1234/.test(name)).slice(0, 3).map((name) => path.join(from, name));
    await put(page, two);
    check('여러 파일: 이름이 제목으로', /외 2개/.test(await page.textContent('#name')) && ((all) => two.every((name) => all.includes(`# ${path.basename(name).replace(/\.\w+$/, '')}\n`)))(await shown()), await page.textContent('#name'));
    await put(page, two[0]);
    check('파일 더 넣기', /외 3개/.test(await page.textContent('#name')));
    await page.click('#other');
    await put(page, path.join(from, '암호1234.pdf'));
    await page.waitForTimeout(500);
    check('암호를 안 적고 닫으면 그대로', await page.isVisible('#start') && !(await page.isVisible('#busy')));
    await page.evaluate(() => { const data = new DataTransfer(); data.setData('text/plain', '전화 010-2222-3333'); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true })); });
    check('Ctrl+V 로 바로', /\[전화1\]/.test(await shown()));
    await close();
  },

  async phone(browser) {
    for (const device of ['Galaxy S9+', 'iPhone SE', 'iPad Mini']) {
      const { page, close } = await open(browser, devices[device]);
      const fits = async (label) => {
        const [wide, view] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
        check(`${device} ${label}: 옆으로 안 넘침`, wide <= view + 1, `${wide} ${view}`);
        const small = await page.$$eval('.pt button, .pt select, .pt summary, .pt label.pt-choice', (all) => all.filter((b) => b.checkVisibility() && b.getBoundingClientRect().height < 40).map((b) => b.textContent));
        check(`${device} ${label}: 단추가 넉넉함`, !small.length, small.join());
        await page.screenshot({ path: path.join(dir, `${device}-${label}.png`) });
      };
      await fits('첫 화면');
      await page.click('#sample');
      await fits('글');
      const at = await page.evaluate(() => [document.querySelector('#copy').getBoundingClientRect().bottom, innerHeight]);
      check(`${device}: 복사 단추가 화면 안에`, at[0] <= at[1] + 1, at.join());
      await page.click('#hideBox summary');
      await page.locator('#list').scrollIntoViewIfNeeded();
      await fits('가린 것');
      await page.click('#copy');
      await page.locator('#turnBack').scrollIntoViewIfNeeded();
      await fits('되돌리기');
      await close();
    }
  },
};
(async () => {
  const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } });
  for (const [name, part] of Object.entries(PARTS)) if (!only || only === name) await part(browser).catch((e) => check(`${name} 끝까지`, false, e.message.split('\n').slice(0, 3).join(' ')));
  await browser.close();
  console.log(bad ? `나쁨 ${bad}` : '모두 좋음');
  process.exit(bad ? 1 : 0);
})();
