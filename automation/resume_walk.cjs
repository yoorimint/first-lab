// 이력서 도구를 끝까지 눌러 봄: LC_ALL=C.UTF-8 node automation/resume_walk.cjs <주소> [사진 넣을 폴더]
// 내용 × 모양 × 사진 × 넣을 것 × 블라인드 × 파일 종류를 모두 저장해, 받은 파일의 글을 다시 읽어 견줌 (pdftotext, soffice 필요)
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const [url, shots = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-'))] = process.argv.slice(2);
const TOOLS = path.join(__dirname, '../wordpress/themes/first-lab/tools');
const SCREENS = { phone: devices['Galaxy S9+'], pc: { viewport: { width: 1280, height: 850 } } };
fs.mkdirSync(shots, { recursive: true });
const flat = (s) => s.normalize('NFC').replace(/\s/g, '');
const textIn = (file, tries = 3) => flat(execFileSync('pdftotext', ['-raw', file, '-'], { encoding: 'utf8' })) || (tries ? textIn(file, tries - 1) : ''); // 바쁠 때 가끔 빈 답이 옴

(async () => {
  const { SAMPLE } = await import(path.join(TOOLS, 'resume/js/sample.js'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-in-'));
  const put = (name, bytes) => { const file = path.join(dir, name); fs.writeFileSync(file, bytes); return file; };
  const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } });
  let bad = 0;
  const check = (name, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', name, ok ? '' : more); };

  /* 얼굴 대신 색칠한 그림 */
  const maker = await browser.newPage();
  const draw = async (w, h, type) => Buffer.from((await maker.evaluate(([a, b, t]) => { const c = Object.assign(document.createElement('canvas'), { width: a, height: b }); const x = c.getContext('2d'); x.fillStyle = '#7fb2e5'; x.fillRect(0, 0, a, b); x.fillStyle = '#f2c9a5'; x.beginPath(); x.arc(a / 2, b * 0.4, Math.min(a, b) * 0.25, 0, 7); x.fill(); return c.toDataURL(t); }, [w, h, type])).split(',')[1], 'base64');
  const FACES = { 세로: put('세로.jpg', await draw(900, 1200, 'image/jpeg')), 가로: put('가로.png', await draw(1600, 700, 'image/png')), 작은것: put('작은것.webp', await draw(60, 60, 'image/webp')) };
  const PHOTO = `data:image/jpeg;base64,${(await draw(480, 640, 'image/jpeg')).toString('base64')}`;
  const LONG = '거래처를 다니며 배운 것을 적습니다. '.repeat(120).trim();
  const DOCS = {
    예시: SAMPLE,
    이름만: { name: '박이름' },
    자소서만: { essays: [{ ask: '지원 동기', text: '안녕하세요 반갑습니다', limit: '' }] },
    긴것: { ...SAMPLE, jobs: [{ ...SAMPLE.jobs[0], work: LONG }, ...SAMPLE.jobs], essays: [{ ask: '성장 과정', text: `${LONG}\n${LONG}`, limit: '' }] },
    이상한것: { ...SAMPLE, name: '<b>&"홍😀', goal: 'a/b:c*?', jobs: [{ from: '언젠가', to: '', now: false, name: '㈜회사', role: '', work: '한 줄\n\n두 줄' }] },
  };

  for (const [screen, { defaultBrowserType, ...device }] of Object.entries(SCREENS)) {
    const errors = [];
    const open = async (context) => {
      const page = await (context ?? await browser.newContext({ ...device, locale: 'ko-KR', timezoneId: 'Asia/Seoul', acceptDownloads: true })).newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(url);
      await page.waitForSelector('.is-ready');
      return page;
    };
    const load = async (page, doc) => { await page.setInputFiles('#docFile', put('이력서.json', JSON.stringify({ app: 'fl-resume', doc }))); await page.waitForSelector('#work:not([hidden])'); };
    const part = (page, key) => page.evaluate((k) => { for (const d of document.querySelectorAll('.rs-part')) d.open = d.dataset.part === k; }, key);
    /** 저장 창까지 가서 받은 파일들 */
    const save = async (page, { type = 'pdf', part: what, hide } = {}) => {
      await page.click('#save');
      await page.waitForSelector('#ask[open]');
      await page.check(`#ask input[value=${type}]`);
      if (what && await page.locator(`#ask input[value=${what}]`).count()) await page.check(`#ask input[value=${what}]`);
      if (hide && await page.locator('#ask input[name=hide]').count()) await page.check('#ask input[name=hide]');
      const files = [];
      const take = (d) => files.push(d);
      page.on('download', take);
      await page.click('#askGo');
      await page.waitForSelector('#done[open]');
      const count = (await page.innerText('#doneName')).split('\n').length;
      for (let i = 0; i < 100 && files.length < count; i += 1) await page.waitForTimeout(50);
      page.off('download', take);
      await page.click('#doneClose');
      return Promise.all(files.map(async (d) => { const file = path.join(dir, `${screen}-${d.suggestedFilename()}`); await d.saveAs(file); return file; }));
    };

    /* 모든 조합 */
    let tried = 0;
    const words = []; // 워드는 모아서 한 번에 열어 봄
    const page = await open();
    for (const [name, raw] of Object.entries(DOCS)) for (const look of ['table', 'plain']) for (const photo of ['', PHOTO]) {
      const doc = { ...raw, look, photo };
      await load(page, doc);
      const hasEssay = Boolean(doc.essays?.length);
      const hasResume = Boolean(doc.name || doc.photo);
      for (const what of hasEssay && hasResume ? ['all', 'resume', 'essay'] : [undefined]) for (const hide of hasResume ? [false, true] : [false]) for (const type of ['pdf', 'docx', 'jpg']) {
        const where = `${screen} ${name} ${look} ${photo ? '사진' : ''} ${what ?? ''} ${hide ? '블라인드' : ''} ${type}`;
        const files = await save(page, { type, part: what, hide });
        const want = [...(hasResume && what !== 'essay' ? [doc.name, ...(doc.jobs ?? []).map((j) => j.work), ...(doc.papers ?? []).map((p) => p.name)] : []), ...(what !== 'resume' ? (doc.essays ?? []).map((e) => e.text) : [])].filter(Boolean).map(flat);
        const secret = hide && /한빛대학교|1996|마포구/;
        if (type === 'pdf') {
          const said = textIn(files[0]);
          const missing = want.find((w) => w.length < 400 && !said.includes(w));
          if (missing) check(where, false, `빠짐 ${missing.slice(0, 40)}`);
          if (secret && secret.test(said)) check(where, false, '가려야 할 것이 보임');
          const pictures = execFileSync('pdfimages', ['-list', files[0]], { encoding: 'utf8' }).split('\n').filter((l) => /jpeg/.test(l)).length;
          if (pictures !== (photo && !hide && what !== 'essay' ? 1 : 0)) check(where, false, `사진 ${pictures}장`);
        } else if (type === 'docx') {
          const copy = path.join(dir, `w${screen}${words.length}.docx`);
          fs.copyFileSync(files[0], copy);
          words.push({ where, copy, want, secret });
        } else {
          const ok = files.length >= 1 && files.every((f) => fs.statSync(f).size > 8000);
          if (!ok) check(where, false, files.join());
        }
        tried += 1;
      }
    }
    execFileSync('soffice', [`-env:UserInstallation=file://${require('os').tmpdir()}/soffice-${process.pid}`, '--headless', '--convert-to', 'pdf', '--outdir', dir, ...words.map((w) => w.copy)], { stdio: 'ignore' });
    for (const { where, copy, want, secret } of words) {
      const said = textIn(copy.replace('.docx', '.pdf'));
      const missing = want.find((w) => w.length < 400 && !said.includes(w));
      if (missing || (secret && secret.test(said))) check(where, false, missing ? `워드에서 빠짐 ${missing.slice(0, 40)} ← ${path.basename(copy)} ${said.length}자 ${said.slice(0, 80)}` : '가려야 할 것이 보임');
    }
    check(`${screen} 모든 조합 ${tried}가지 저장`, tried > 150, String(tried));

    /* 빈 화면부터 손으로 */
    const mine = await open();
    await mine.click('#write');
    await mine.click('#save');
    await mine.waitForFunction(() => document.getElementById('toast').textContent.includes('아직 적은 것이 없어요'));
    check(`${screen} 빈 이력서는 저장 대신 안내`, !(await mine.isVisible('#ask')));
    await mine.fill('[data-key=name]', '이도윤');
    await mine.fill('[data-key=phone]', '01012345678');
    await mine.fill('[data-key=birth]', '980203');
    await mine.fill('[data-key=goal]', '가나상사');
    check(`${screen} 전화·생일 다듬기`, await mine.inputValue('[data-key=phone]') === '010-1234-5678' && await mine.inputValue('[data-key=birth]') === '1998.02.03');
    if (screen === 'pc') {
      const look = () => mine.evaluate(() => document.querySelector('#paper canvas').toDataURL());
      await mine.waitForTimeout(600);
      const before = await look();
      await mine.click('[data-key=address]');
      let during = before;
      for (let i = 0; i < 12 && during === before; i += 1) { await mine.keyboard.type('서울', { delay: 40 }); during = await look(); } // 쉬지 않고 적음
      check('pc 적는 동안에도 종이가 따라옴', during !== before);
      await mine.fill('[data-key=address]', '');
    }
    for (const [kind, file] of Object.entries(FACES)) {
      await mine.setInputFiles('#photoFile', file);
      await mine.waitForSelector('#cropBox[open]');
      await mine.fill('#cropZoom', '1.5');
      const box = await mine.locator('#cropView').boundingBox();
      await mine.mouse.move(box.x + 100, box.y + 100); await mine.mouse.down(); await mine.mouse.move(box.x + 140, box.y + 60); await mine.mouse.up();
      if (kind === '세로') await mine.screenshot({ path: path.join(shots, `${screen}-crop.png`) });
      await mine.click('text=이 사진 넣기');
      await mine.waitForFunction(() => !document.getElementById('cropBox').open);
      check(`${screen} ${kind} 사진 넣기`, await mine.locator('.rs-face img').evaluate((i) => i.naturalWidth === 480 && i.naturalHeight === 640));
    }
    await mine.setInputFiles('#photoFile', put('글.jpg', '사진이 아님'));
    await mine.waitForFunction(() => document.getElementById('toast').textContent.includes('열 수 없어요'));
    check(`${screen} 사진 아닌 파일은 까닭을 말함`, await mine.locator('.rs-face img').count() === 1);
    await mine.click('text=사진 빼기');
    check(`${screen} 사진 빼기`, await mine.locator('.rs-face img').count() === 0);

    await mine.click('.rs-part[open] .rs-next');
    {
      const [bar, title] = [await mine.locator('.rs-top').boundingBox(), await mine.locator('[data-part=schools] summary').boundingBox()];
      check(`${screen} 다음 누르면 학력 제목과 빈칸이 보임`, title.y >= bar.y + bar.height - 1 && title.y < 400 && await mine.isVisible('[data-part=schools] [data-key=name]'), `${bar.y + bar.height} ${title.y}`);
    }
        await mine.fill('[data-part=schools] [data-key=from]', '201703');
    await mine.fill('[data-part=schools] [data-key=to]', '201502');
    await mine.fill('[data-part=schools] [data-key=name]', '나무대학교');
    check(`${screen} 거꾸로 적은 날짜 알림`, /앞이에요/.test(await mine.innerText('[data-part=schools] .rs-warn')));
    await mine.fill('[data-part=schools] [data-key=to]', '2021.02');
    check(`${screen} 고치면 알림 사라짐`, !(await mine.locator('[data-part=schools] .rs-warn').innerText()));
    await mine.click('.rs-part[open] .rs-next');
    await mine.fill('[data-part=jobs] [data-key=from]', '2021.03');
    await mine.fill('[data-part=jobs] [data-key=name]', '다람상사');
    await mine.check('[data-part=jobs] input[type=checkbox]');
    check(`${screen} 지금 다니는 회사`, await mine.isDisabled('[data-part=jobs] [data-key=to]') && /총 \d/.test(await mine.innerText('[data-part=jobs] summary')));
    await mine.click('[data-part=jobs] .rs-drop');
    check(`${screen} 줄 지우기`, await mine.locator('[data-part=jobs] .rs-row').count() === 0);
    await mine.click('#toast button');
    check(`${screen} 되돌리기`, await mine.inputValue('[data-part=jobs] [data-key=name]') === '다람상사' && await mine.isChecked('[data-part=jobs] input[type=checkbox]'));

    /* 자기소개서 */
    await part(mine, 'essays');
    for (const ask of ['지원 동기', '성장 과정', '성격의 장점과 단점', '직무와 관련한 경험', '입사 후 포부']) await mine.click(`.rs-chips >> text=${ask}`);
    await mine.click('text=+ 문항 직접 적기');
    check(`${screen} 문항 여섯`, await mine.locator('.rs-essay').count() === 6 && await mine.locator('.rs-chips button').count() === 1);
    const first = mine.locator('.rs-essay').first();
    await first.locator('[data-key=limit]').fill('10자');
    await first.locator('[data-key=text]').fill('가나다 라마바 사아자 차');
    check(`${screen} 넘친 글자 알림`, /13자 \/ 10자/.test(await first.locator('.rs-count').innerText()) && /3자 넘었어요/.test(await first.locator('.rs-count').innerText()) && await first.locator('[data-key=limit]').inputValue() === '10', await first.locator('.rs-count').innerText());
    await mine.screenshot({ path: path.join(shots, `${screen}-essay.png`) });
    for (let i = 5; i > 0; i -= 1) await mine.locator('.rs-essay').nth(i).locator('.rs-drop').click();

    /* 모양 단추 모두 */
    if (screen === 'phone') await mine.click('#look');
    for (const color of ['blue', 'green', 'wine', 'black']) await mine.selectOption('#color', color);
    await mine.click('[data-look=plain]');
    check(`${screen} 깔끔한 모양은 서명 줄을 뺌`, await mine.getAttribute('[data-look=plain]', 'aria-pressed') === 'true' && await mine.getAttribute('[data-look=table]', 'aria-pressed') === 'false' && !(await mine.isChecked('[name=sign]')));
    if (screen === 'phone') await mine.click('#look');
    await part(mine, 'rest');
    for (const b of await mine.locator('.rs-pick button').all()) { await b.click(); if (await b.getAttribute('aria-pressed') !== 'true') check(`${screen} 차례 고르기`, false, await b.innerText()); }
    if (screen === 'pc') {
      await mine.waitForTimeout(400);
      const said = () => mine.innerText('#turnNow');
      await mine.click('#after');
      const second = await said();
      await mine.click('#before');
      check('pc 쪽 넘기기', second === '2 / 2쪽' && await said() === '1 / 2쪽' && await mine.locator('#paper canvas:visible').count() === 1, second);
      await part(mine, 'essays');
      await mine.waitForFunction(() => document.getElementById('turnNow').textContent === '2 / 2쪽');
      await mine.mouse.move(300, 400); await mine.mouse.wheel(0, 250); await mine.waitForTimeout(300);
      const { y, height } = await mine.locator('#paper canvas.is-on').boundingBox();
      check('pc 자기소개서를 펴면 그 쪽이 나오고 스크롤해도 옆에 있음', y >= 0 && y + height <= 850, `${y} ${height}`);
      await part(mine, 'rest');
    }
    if (screen === 'phone') { await mine.click('#look'); check('phone 미리 보기', await mine.isVisible('#paper canvas') && !(await mine.isVisible('#form'))); await mine.waitForTimeout(400); await mine.screenshot({ path: path.join(shots, 'phone-paper.png') }); await mine.click('#look'); check('phone 고치기로 돌아옴', await mine.isVisible('#form')); }

    /* 저장 창: 다시 볼 것, 글 속의 학교 이름 */
    const last = mine.locator('.rs-essay').first();
    await part(mine, 'essays');
    await last.locator('[data-key=text]').fill('나무대학교에서 배웠습니다');
    await mine.click('#save');
    check(`${screen} 넘친 글자를 저장 창에서도 알림`, /지원 동기: 3자 넘음/.test(await mine.innerText('#askHint')), await mine.innerText('#askHint'));
    const mask = mine.locator('#askFields > *', { hasText: '글 속에 학교 이름이 있어요: 나무대학교' });
    const before = await mask.isVisible();
    await mine.check('#ask input[name=hide]');
    check(`${screen} 블라인드를 켜면 글 속 학교 이름을 물음`, !before && await mask.isVisible());
    await mine.screenshot({ path: path.join(shots, `${screen}-ask.png`) });
    await mine.click('#askCancel');
    for (const [answer, want] of [['yes', false], ['no', true]]) {
      await mine.click('#save'); await mine.check('#ask input[name=hide]'); await mine.check(`#ask input[name=mask][value=${answer}]`);
      const [d] = await Promise.all([mine.waitForEvent('download'), mine.click('#askGo')]);
      if (!d.suggestedFilename().endsWith('_블라인드.pdf')) check(`${screen} 블라인드 파일 이름`, false, d.suggestedFilename());
      const f = path.join(dir, `가림-${screen}-${answer}.pdf`); await d.saveAs(f); await mine.click('#doneClose');
      check(`${screen} 학교 이름 ${want ? '그대로' : '가리기'}`, flat(execFileSync('pdftotext', ['-raw', f, '-'], { encoding: 'utf8' })).includes('나무대학교') === want);
    }
    await mine.click('#save'); await mine.check('#ask input[value=essay]');
    const [only] = await Promise.all([mine.waitForEvent('download'), mine.click('#askGo')]);
    check(`${screen} 자기소개서만이면 파일 이름도`, only.suggestedFilename().startsWith('자기소개서_이도윤'), only.suggestedFilename());
    await mine.click('#doneClose'); await mine.click('#save');
    check(`${screen} 고른 것을 다음에도 기억`, await mine.isChecked('#ask input[value=essay]'));
    await mine.click('#askCancel');

    /* 자기소개서만 쓰러 온 사람 */
    const writer = await open();
    await writer.click('#essay');
    await writer.fill('.rs-essay [data-key=limit]', '700');
    await writer.fill('.rs-essay [data-key=text]', '자기소개서만 씁니다');
    await writer.click('.rs-chips >> text=성장 과정');
    check(`${screen} 글자 수 제한은 다음 문항에도`, await writer.locator('.rs-essay').nth(1).locator('[data-key=limit]').inputValue() === '700');
    if (screen === 'phone') await writer.click('#look');
    await writer.waitForTimeout(500);
    check(`${screen} 자기소개서만이면 빈 이력서가 안 끼임`, await writer.locator('#paper canvas').count() === 1 && /자기소개서/.test(await writer.locator('#which option').innerText()));
    await writer.context().close();

    /* 여러 벌: 복사, 바꿔 보기, 새로고침 뒤에도 그대로, 지우기 */
    await mine.click('#more'); await mine.click('#copy');
    await mine.fill('[data-key=goal]', '라마전자');
    check(`${screen} 복사본 두 벌`, await mine.locator('#which option').count() === 2 && await mine.inputValue('[data-key=name]') === '이도윤');
    await mine.waitForTimeout(800);
    await mine.reload();
    await mine.waitForSelector('.is-ready');
    check(`${screen} 새로고침하면 맨 위부터`, await mine.evaluate(() => scrollY) < 50);
    check(`${screen} 다시 와도 이어 쓰기`, /라마전자/.test(await mine.innerText('#last')) && /모두 2개/.test(await mine.innerText('#last')), await mine.innerText('#start'));
    await mine.screenshot({ path: path.join(shots, `${screen}-back.png`) });
    await mine.click('#last');
    await mine.selectOption('#which', { label: '가나상사 이력서' });
    check(`${screen} 앞의 것은 안 바뀜`, await mine.inputValue('[data-key=goal]') === '가나상사' && await mine.locator('.rs-essay').count() === 1);
    await mine.click('#more');
    const [moved] = await (async () => { const [d] = await Promise.all([mine.waitForEvent('download'), mine.click('#carry')]); await mine.click('#doneClose'); const f = path.join(dir, `옮길것-${screen}.json`); await d.saveAs(f); return [f]; })();
    const other = await open();
    await other.setInputFiles('#docFile', put('딴것.json', '{"a":1}'));
    await other.waitForFunction(() => document.getElementById('toast').textContent.includes('만 열 수 있어요'));
    await other.setInputFiles('#docFile', moved);
    await other.waitForSelector('#work:not([hidden])');
    check(`${screen} 다른 기기로 옮긴 파일`, await other.inputValue('[data-key=name]') === '이도윤' && await other.inputValue('[data-part=jobs] [data-key=name]') === '다람상사');
    await mine.click('#more'); await mine.click('#remove');
    await mine.waitForSelector('#ask[open]');
    await mine.click('#askGo');
    check(`${screen} 지우면 남은 것으로`, await mine.locator('#which option').count() === 1 && await mine.inputValue('[data-key=goal]') === '라마전자');
    await mine.click('#more'); await mine.click('#fresh');
    check(`${screen} 빈 이력서`, await mine.inputValue('[data-key=name]') === '');
    await mine.click('#more'); await mine.click('#home');
    check(`${screen} 첫 화면으로 (빈 것은 안 남음)`, !/모두/.test(await mine.innerText('#last')));
    await mine.click('#sample');
    await mine.waitForTimeout(700);
    await mine.reload(); await mine.waitForSelector('.is-ready'); await mine.click('#last');
    check(`${screen} 손대지 않은 예시는 안 남음`, await mine.locator('#which option').count() === 1);

    for (const p of [page, mine, other]) { const [wide, view] = await p.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]); if (wide > view) check(`${screen} 옆으로 넘침`, false, `${wide} > ${view}`); }
    check(`${screen} 화면 오류 없음`, !errors.length, errors.join('\n'));
  }
  await browser.close();
  console.log(bad ? `나쁨 ${bad}` : '모두 좋음', shots);
  process.exitCode = bad ? 1 : 0;
})();
