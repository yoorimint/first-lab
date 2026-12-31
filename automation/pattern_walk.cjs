// 사진 도안 도구를 실제 브라우저로 모두 눌러 봄: LC_ALL=C.UTF-8 node automation/pattern_walk.cjs <주소> <사진 폴더> <결과 폴더> [look|edit|sizes|shape|follow|own|phone|files|keep|save|mixed]
// files: 폴더에 든 드문 사진을 모두 넣어 봄. save: 만들 것 × 번호표 × 종류 × 칸 크기 × 흑백을 모두 저장하고 열어 봄
const { chromium, devices } = require('playwright');
const { execFileSync } = require('node:child_process');
const { mkdirSync, readdirSync, readFileSync, statSync } = require('node:fs');
const path = require('node:path');

const [url, from, dir, only] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, ok ? '' : JSON.stringify(more ?? null).slice(0, 700)); };
const PHONE = devices['Galaxy S9+'];
async function open(browser, look = { viewport: { width: 1280, height: 860 } }) {
  const { defaultBrowserType, ...more } = look;
  const context = await browser.newContext({ ...more, acceptDownloads: true });
  const page = await context.newPage();
  page.on('pageerror', (e) => check('화면 오류 없음', false, e.stack));
  page.on('console', (m) => { if (m.type() === 'error' && !/google\.com/.test(m.text())) check('화면 오류 없음', false, m.text()); });
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  return page;
}
const facts = (page) => page.textContent('#facts');
const numbers = async (page) => { const text = await facts(page); return { cols: Number(/가로 (\d+)/.exec(text)[1]), rows: Number(/세로 (\d+)/.exec(text)[1]), colors: Number(/(\d+)색/.exec(text)[1]), n: Number(/([\d,]+)(?:알|땀|코)/.exec(text)[1].replace(/,/g, '')) }; };
const toastText = (page) => page.evaluate(() => (document.querySelector('#toast').hidden ? '' : document.querySelector('#toast').textContent));
async function photo(page, craft, file) {
  const chooser = page.waitForEvent('filechooser');
  await page.click(`[data-craft=${craft}]`);
  await (await chooser).setFiles(path.join(from, file));
  await page.waitForSelector('#pick:not([hidden])');
  await page.click('#pickGo');
  await page.waitForSelector('#desk:not([hidden])');
  if (page.viewportSize().width > 700) await page.click('#sizesOk'); else await page.tap('#sizesOk');
}
/** 화면에서 아래로 잘리거나 옆으로 넘친 것 */
const spills = (page) => page.evaluate(() => [...document.querySelectorAll('#desk button,#desk label,#desk select')].filter((el) => el.checkVisibility() && !el.closest('#colors,#guideRuns')).filter((el) => { const r = el.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1 || el.scrollWidth > el.clientWidth + 2; }).map((el) => el.id || el.textContent.slice(0, 20)));
async function save(page, set) {
  await page.click('#save');
  for (const [name, value] of Object.entries(set)) {
    if (name === 'kind') await page.check(`#askForm [name=kind][value=${value}]`);
    else if (name === 'isMono') await page.setChecked('#askForm [name=isMono]', value);
    else if (name === 'title') await page.fill('#askForm [name=title]', value);
    else await page.selectOption(`#askForm [name=${name}]`, value);
  }
  const waiting = page.waitForEvent('download', { timeout: 90000 });
  await page.click('#askGo');
  const got = await waiting;
  const file = path.join(dir, got.suggestedFilename());
  await got.saveAs(file);
  await page.waitForSelector('#done[open]');
  const info = await page.textContent('#doneInfo');
  await page.click('#doneClose');
  return { file, info };
}
const spot = (page, c, r) => page.evaluate(([x, y]) => { // 칸 (c, r) 의 화면 자리: 전체 보기일 때
  const box = document.querySelector('#board').getBoundingClientRect();
  const text = document.querySelector('#facts').textContent;
  const [cols, rows] = [Number(/가로 (\d+)/.exec(text)[1]), Number(/세로 (\d+)/.exec(text)[1])];
  const s = Math.min((box.width - 52) / cols, (box.height - 52) / rows, 40);
  return [box.left + (box.width - cols * s) / 2 + (x + 0.5) * s, box.top + (box.height - rows * s) / 2 + (y + 0.5) * s];
}, [c, r]);

const PARTS = {
  async look(browser) {
    for (const craft of ['bead', 'stitch', 'knit']) {
      const page = await open(browser);
      await photo(page, craft, 'chelsea.jpg');
      const { cols, rows, colors, n } = await numbers(page);
      check(`${craft} 도안이 나옴`, cols > 20 && rows > 10 && colors > 1 && n === cols * rows, await facts(page));
      check(`${craft} 넘친 것 없음`, !(await spills(page)).length, await spills(page));
      await page.screenshot({ path: path.join(dir, `pc-${craft}.png`) });
      await page.close();
    }
  },
  async edit(browser) {
    const page = await open(browser);
    await page.click('#sample');
    await page.waitForSelector('#desk:not([hidden])');
    const was = await numbers(page);
    await page.click('[data-tool=rub]');
    await page.mouse.click(...await spot(page, Math.floor(was.cols / 2), Math.floor(was.rows / 2)));
    check('지우개로 한 칸', (await numbers(page)).n === was.n - 1, await facts(page));
    await page.click('#undo');
    check('되돌리기', (await numbers(page)).n === was.n);
    await page.click('#redo');
    check('다시 하기', (await numbers(page)).n === was.n - 1);
    await page.click('#undo');
    await page.click('#colors [data-at] >> nth=1');
    const [x0, y0] = await spot(page, 0, 0);
    const [x1, y1] = await spot(page, 9, 0);
    await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1); await page.mouse.up();
    check('빨리 그어도 열 칸이 이어짐', (await numbers(page)).n === was.n + 10, await facts(page));
    await page.click('#undo');
    check('한 번에 되돌아감', (await numbers(page)).n === was.n);
    await page.click('[data-tool=pour]');
    await page.mouse.click(x0, y0);
    const poured = await numbers(page);
    check('이어진 빈칸을 한 번에 채움', poured.n > was.n + 50, poured);
    await page.click('#colors [data-at] >> nth=0');
    check('색을 바꿔도 채우기 그대로', await page.getAttribute('#tools [data-tool=pour]', 'aria-pressed') === 'true');
    await page.click('#undo');
    await page.click('#swap');
    await page.fill('#shadesFind', '파랑');
    await page.click('#shadesList button:not([hidden])');
    const after = await numbers(page);
    check('색 통째로 바꾸기', after.n === was.n && /H/.test(await toastText(page)), await toastText(page));
    await page.click('#colors button:not([data-at]) >> nth=1');
    await page.screenshot({ path: path.join(dir, 'pc-shades.png') });
    await page.click('#shadesClose');
    await page.close();
  },
  async sizes(browser) {
    const page = await open(browser);
    await photo(page, 'bead', 'chelsea.jpg');
    await page.click('#size');
    await page.screenshot({ path: path.join(dir, 'pc-sizes.png') });
    check('판 넘침 없음', !(await spills(page)).length, await spills(page));
    for (const cols of [8, 29, 120, 200]) { await page.fill('#cols', String(cols)); await page.waitForTimeout(700); check(`가로 ${cols}칸`, (await numbers(page)).cols === cols, await facts(page)); }
    await page.fill('#cols', '58');
    for (const most of [2, 5, 60]) { await page.fill('#most', String(most)); await page.waitForTimeout(500); check(`${most}색 안`, (await numbers(page)).colors <= most && (await numbers(page)).colors > 1, await facts(page)); }
    await page.fill('#most', '12');
    for (const set of ['perler', 'artkal', 'mard', 'nabbi', 'yarn', 'hama']) { await page.selectOption('#set', set); await page.waitForTimeout(300); check(`번호표 ${set}`, (await numbers(page)).colors <= 12); }
    for (const tone of ['vivid', 'bright', 'plain']) { await page.selectOption('#tone', tone); await page.waitForTimeout(200); await page.screenshot({ path: path.join(dir, `tone-${tone}.png`) }); }
    await page.click('#gauge');
    await page.check('#askForm [value="2.6"]');
    await page.click('#askGo');
    check('작은 비즈면 완성 크기가 줄어듦', /완성 15 ×/.test(await facts(page)), await facts(page));
    await page.click('#sizesOk');
    check('판이 닫힘', await page.isVisible('#tools'));
    await page.close();
  },
  async shape(browser) {
    const page = await open(browser);
    await page.click('#sample');
    await page.waitForSelector('#desk:not([hidden])');
    const was = await numbers(page);
    const run = async (how, more = {}) => { await page.click('#shape'); await page.check(`#askForm [value=${how}]`); for (const [name, value] of Object.entries(more)) await page.fill(`#askForm [name=${name}]`, String(value)); await page.click('#askGo'); await page.waitForTimeout(200); return numbers(page); };
    check('뒤집기', (await run('flip')).n === was.n);
    const cut = await run('trim');
    check('빈칸 잘라 내기', cut.n === was.n && cut.cols < was.cols, cut);
    const turned = await run('turn');
    check('돌리기', turned.cols === cut.rows && turned.rows === cut.cols && turned.n === was.n, turned);
    const more = await run('grow', { left: 3, bottom: 2, right: -1 });
    check('칸 더하기·빼기', more.cols === turned.cols + 2 && more.rows === turned.rows + 2, more);
    const twice = await run('repeat', { across: 2, down: 3 });
    check('무늬 되풀이', twice.cols === more.cols * 2 && twice.rows === more.rows * 3 && twice.n === more.n * 6, twice);
    await page.click('#shape'); await page.check('#askForm [value=repeat]'); await page.fill('#askForm [name=across]', '9'); await page.click('#askGo');
    check('너무 크면 알림', /200칸까지/.test(await toastText(page)), await toastText(page));
    await page.close();
  },
  async follow(browser) {
    const page = await open(browser, PHONE);
    await photo(page, 'knit', 'chelsea.jpg');
    await page.tap('#follow');
    check('1단은 오른쪽부터', /^1단 .*오른쪽부터/.test(await page.textContent('#guideWhere')), await page.textContent('#guideWhere'));
    const sum = () => page.evaluate(() => [...document.querySelectorAll('#guideRuns span')].reduce((n, el) => n + Number.parseInt(el.lastChild.textContent, 10), 0));
    const { cols } = await numbers(page);
    check('한 단의 코를 모두 더하면 가로 칸', await sum() === cols, await sum());
    await page.tap('#guideNext');
    check('2단은 왼쪽부터', /^2단 .*왼쪽부터/.test(await page.textContent('#guideWhere')));
    await page.screenshot({ path: path.join(dir, 'phone-follow.png') });
    check('넘친 것 없음', !(await spills(page)).length, await spills(page));
    await page.tap('#byColor');
    await page.tap('#guideNext');
    check('한 색 끝냄', /1색 끝냄/.test(await page.textContent('#guideWhere')), await page.textContent('#guideWhere'));
    await page.screenshot({ path: path.join(dir, 'phone-follow-color.png') });
    await page.tap('#byRow');
    await page.waitForTimeout(900);
    await page.reload();
    await page.waitForSelector('#mine:not([hidden])');
    check('어디까지 했는지 적혀 있음', /2단째/.test(await page.textContent('#mineList')), await page.textContent('#mineList'));
    await page.tap('#mineList li button');
    await page.tap('#follow');
    check('이어서 2단', /^2단/.test(await page.textContent('#guideWhere')));
    await page.close();
  },
  async own(browser) {
    const page = await open(browser);
    await photo(page, 'bead', 'chelsea.jpg');
    await page.click('#size');
    await page.click('#own');
    await page.click('#shadesNone');
    for (const code of ['H01', 'H18', 'H12', 'H21', 'H05']) await page.click(`#shadesList button:has(span:text-is("${code}"))`);
    await page.screenshot({ path: path.join(dir, 'pc-own.png') });
    await page.click('#shadesGo');
    const codes = await page.evaluate(() => [...document.querySelectorAll('#colors [data-at] span')].map((el) => el.textContent));
    check('가진 색으로만', codes.length > 1 && codes.every((one) => ['H01', 'H18', 'H12', 'H21', 'H05'].includes(one)), codes);
    const kept = await facts(page);
    await page.click('#undo');
    if (await page.isHidden('#sizes')) await page.click('#size');
    check('되돌리면 가진 색도 되돌아감', await facts(page) !== kept && await page.textContent('#own') === '가진 색만 쓰기', [kept, await facts(page), await page.textContent('#own')]);
    await page.click('#redo');
    check('다시 하면 가진 색도 다시', await facts(page) === kept, await facts(page));
    await page.click('#home');
    await page.reload();
    await photo(page, 'bead', 'coffee.jpg');
    check('다음에 와도 기억함', (await numbers(page)).colors <= 5, await facts(page));
    await page.close();
  },
  async phone(browser) {
    for (const [name, look] of [['phone', PHONE], ['small', { ...PHONE, viewport: { width: 320, height: 568 } }], ['side', { ...PHONE, viewport: { width: 740, height: 340 } }]]) {
      const page = await open(browser, look);
      await page.screenshot({ path: path.join(dir, `${name}-start.png`) });
      const chooser = page.waitForEvent('filechooser');
      await page.tap('[data-craft=bead]');
      await (await chooser).setFiles(path.join(from, 'chelsea.jpg'));
      await page.waitForSelector('#pick:not([hidden])');
      await page.screenshot({ path: path.join(dir, `${name}-crop.png`) });
      await page.tap('#pickGo');
      await page.waitForSelector('#desk:not([hidden])');
      await page.screenshot({ path: path.join(dir, `${name}-desk.png`) });
      if (name !== 'side') check(`${name} 넘친 것 없음`, !(await spills(page)).length, await spills(page));
      await page.tap('#sizesOk');
      await page.screenshot({ path: path.join(dir, `${name}-tools.png`) });
      check(`${name} 도구 넘친 것 없음`, !(await spills(page)).length, await spills(page));
      await page.tap('#closer'); await page.tap('#closer'); await page.tap('#closer');
      await page.screenshot({ path: path.join(dir, `${name}-zoom.png`) });
      await page.tap('#size');
      await page.screenshot({ path: path.join(dir, `${name}-sizes.png`) });
      if (name !== 'side') check(`${name} 크기 판 넘친 것 없음`, !(await spills(page)).length, await spills(page));
      check(`${name} 모눈이 보임`, (await page.locator('#board').boundingBox()).height > (name === 'side' ? 40 : 120), await page.locator('#board').boundingBox());
      await page.close();
    }
  },
  async files(browser) {
    for (const file of readdirSync(from)) {
      const page = await open(browser);
      const chooser = page.waitForEvent('filechooser');
      await page.click('[data-craft=bead]');
      await (await chooser).setFiles(path.join(from, file));
      await page.waitForFunction(() => !document.querySelector('#pick').hidden || !document.querySelector('#toast').hidden, null, { timeout: 60000 });
      if (await page.isHidden('#pick')) { check(`${file}: 안내`, /^(?:글|깨진)/.test(file), await toastText(page)); console.log('  ', await toastText(page)); await page.close(); continue; }
      await page.click('#pickGo');
      await page.waitForSelector('#desk:not([hidden])');
      console.log('  ', file, await facts(page));
      await page.check('#back');
      await page.waitForTimeout(200);
      check(`${file}: 바탕 비우기까지`, !/NaN|undefined/.test(await facts(page)), await facts(page));
      await page.close();
    }
  },
  async keep(browser) {
    const page = await open(browser);
    await page.click('#sample');
    await page.waitForSelector('#desk:not([hidden])');
    await page.waitForTimeout(800);
    await page.click('#home');
    check('열어만 본 예시는 안 남음', await page.isHidden('#mine'));
    await page.click('#blank');
    await page.fill('#askForm [name=cols]', '12');
    await page.fill('#askForm [name=rows]', '10');
    await page.click('#askGo');
    await page.mouse.click(...await spot(page, 3, 4));
    check('빈 모눈에 한 칸', (await numbers(page)).n === 1, await facts(page));
    await page.click('#size');
    check('사진이 없으면 색 수·색감은 안 보임', await page.isHidden('#mostBox') && await page.isVisible('#setBox'));
    await page.click('#home');
    await page.waitForSelector('#mine:not([hidden])');
    await page.click('#mineList li button');
    check('그대로 열림', (await numbers(page)).n === 1);
    await page.click('#home');
    await page.click('#mineList li button:nth-child(2)');
    await page.click('#askGo');
    await page.waitForTimeout(300);
    check('지우기', await page.isHidden('#mine'));
    await page.close();
  },
  async save(browser) {
    const SETS = { bead: ['hama', 'perler', 'artkal', 'mard', 'nabbi', 'yarn'], stitch: ['dmc', 'yarn'], knit: ['yarn', 'dmc'] };
    const page = await open(browser);
    for (const [craft, sets] of Object.entries(SETS)) for (const cols of [24, 90]) {
      await photo(page, craft, 'coffee.jpg');
      for (const set of sets) {
        await page.click('#size');
        await page.fill('#cols', String(cols));
        await page.selectOption('#set', set);
        await page.waitForTimeout(200);
        await page.click('#sizesOk');
        const { rows, colors, n } = await numbers(page);
        const tag = `${craft}-${set}-${cols}`;
        for (const kind of ['png', 'dots', 'txt']) {
          const { file } = await save(page, { kind, title: tag });
          if (kind === 'txt') {
            const text = readFileSync(file, 'utf8');
            const list = text.split(/\[(?:줄|단)마다\]/)[1].trim().split('\r\n');
            const sum = list.reduce((all, one) => all + [...one.replace(/^[^:]*:/, '').matchAll(/ (\d+)(?=,|$)/g)].reduce((m, [, k]) => m + Number(k), 0), 0);
            check(`${tag} 글: 줄 수와 칸 수`, list.length === rows && sum === n, [list.length, rows, sum, n]);
          } else check(`${tag} ${kind}`, statSync(file).size > 900 && readFileSync(file).subarray(1, 4).toString() === 'PNG', statSync(file).size);
        }
        for (const cells of ['normal', 'big', 'one', ...(craft === 'bead' ? ['real'] : [])]) for (const isMono of [false, true]) {
          const { file, info } = await save(page, { ...(cells === 'real' ? { kind: 'real' } : { kind: 'pdf', cells }), isMono, title: `${tag}-${cells}${isMono ? '-흑백' : ''}` });
          const said = Number(/^(\d+)쪽/.exec(info)?.[1]);
          const pages = Number(/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [file], { encoding: 'utf8' }))[1]);
          check(`${tag} ${cells}${isMono ? ' 흑백' : ''} ${pages}쪽`, said === pages && pages > 1 && (cells !== 'one' || pages <= 3), info);
          const words = execFileSync('pdftotext', ['-f', '1', '-l', '2', file, '-'], { encoding: 'utf8' });
          check(`${tag} ${cells} 색 목록`, words.includes(`${colors}색`) && words.includes(n.toLocaleString()), words.slice(0, 200));
        }
      }
      await page.click('#home');
    }
    await page.close();
  },
  /** 크기 정하는 방법 × 다시 자르기 × 되풀이 × 되돌리기 */
  async mixed(browser) {
    const page = await open(browser);
    for (const craft of ['bead', 'stitch', 'knit']) for (const file of ['chelsea.jpg', 'astronaut.jpg']) {
      await photo(page, craft, file);
      await page.click('#size');
      if (craft === 'bead') for (const most of [1, 2, 4, 6, 9]) {
        await page.click('#fitTo');
        const pick = page.locator(`#askForm [name=most][value="${most}"]`);
        if (!(await pick.count())) { await page.click('#askCancel'); continue; }
        await pick.check();
        await page.click('#askGo');
        const used = Number(/네모 판 (\d+)장/.exec(await facts(page))?.[1]);
        check(`${file} 판 ${most}장까지`, used >= 1 && used <= most, await facts(page));
      } else for (const cm of [10, 25]) {
        await page.click('#fitTo');
        await page.fill('#askForm [name=cm]', String(cm));
        await page.click('#askGo');
        const made = Number(/완성 ([\d.]+)/.exec(await facts(page))[1]);
        check(`${craft} ${file} ${cm}cm`, Math.abs(made - cm) <= 0.6, await facts(page));
      }
      for (const [typed, isOk] of [['0', false], ['9999', false], ['', false], ['30', true]]) {
        await page.fill('#colsNow', typed);
        await page.press('#colsNow', 'Tab');
        const { cols } = await numbers(page);
        check(`${craft} 가로 칸에 '${typed}'`, (isOk ? cols === 30 : cols >= 8 && cols <= 200) && Number(await page.inputValue('#colsNow')) === cols, [cols, await page.inputValue('#colsNow')]);
      }
      const was = await facts(page);
      await page.click('#again');
      await page.click('#pickNo');
      check(`${craft} 다시 자르기를 그만두면 그대로`, await facts(page) === was, [was, await facts(page)]);
      await page.click('#again');
      const box = await page.locator('#cropView').boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.click('#pickGo');
      await page.click('#shape');
      await page.check('#askForm [name=how][value=repeat]');
      await page.fill('#askForm [name=across]', '2');
      await page.fill('#askForm [name=down]', '2');
      await page.fill('#askForm [name=between]', '3');
      const { cols, rows } = await numbers(page);
      await page.click('#askGo');
      const now = await numbers(page);
      check(`${craft} 되풀이와 띄우기`, now.cols === cols * 2 && now.rows === rows * 2 + 3 && now.n === now.cols * now.rows, now);
      const { file: txt } = await save(page, { kind: 'txt', title: `${craft} 되풀이` });
      check(`${craft} 되풀이 글`, /번 되풀이/.test(readFileSync(txt, 'utf8')) === (craft === 'knit'), readFileSync(txt, 'utf8').slice(0, 300));
      const { file: pdf } = await save(page, { kind: 'pdf', cells: 'big', title: `${craft} 되풀이` });
      check(`${craft} 되풀이 PDF`, statSync(pdf).size > 5000);
      await page.click('#follow');
      check(`${craft} 따라 만들기`, !/NaN|undefined/.test(await page.textContent('#guide')), await page.textContent('#guide'));
      await page.click('#guideZoom');
      await page.click('#guideZoom');
      await page.click('#guideEnd');
      for (let i = 0; i < 40 && await page.isEnabled('#undo'); i += 1) await page.click('#undo');
      check(`${craft} 끝까지 되돌리기`, (await numbers(page)).n > 0 && !(await page.textContent('#colors')).includes('고른 색'), await facts(page));
      await page.click('#home');
    }
    await page.close();
  },
};

(async () => {
  const browser = await chromium.launch();
  for (const [name, run] of Object.entries(PARTS)) if (!only || only === name) try { await run(browser); } catch (e) { check(`${name} 끝까지`, false, e.message); }
  await browser.close();
  console.log(bad ? `나쁨 ${bad}` : '모두 좋음');
  process.exit(bad ? 1 : 0);
})();
