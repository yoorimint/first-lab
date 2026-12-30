// 영어 쉐도잉을 실제 브라우저로 모두 눌러 봄: LC_ALL=C.UTF-8 node automation/shadow_walk.cjs <주소> <결과 폴더> [lessons|speak|write|own|days|phone 가운데 하나만]
// 마이크에는 도구의 문장 소리를 넣고, 화면이 그 문장을 알아듣는지·기록과 복습 날이 맞는지·파일마다 문장이 제대로 나뉘는지 봄
const { chromium, devices } = require('playwright');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const [url, dir, only] = process.argv.slice(2);
fs.mkdirSync(dir, { recursive: true });
const at = (name) => path.join(dir, name);
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, ok ? '' : more); };
const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);
const TOOL = path.join(__dirname, '../wordpress/themes/first-lab/tools/shadow');
const TIMES = JSON.parse(fs.readFileSync(path.join(TOOL, 'sounds/times.json'), 'utf8'));
const DAY = 86400000;

/** 마이크로 들어갈 소리: 대화의 n번째 문장 (앞에 0.8초, 뒤에 4초 조용함) */
function voice(id, n, name, filter = 'anull') {
  const [from, to] = TIMES[id].at[n];
  ff('-ss', String(from), '-t', String(to - from), '-i', path.join(TOOL, `sounds/${id}.mp3`), '-af', `${filter},adelay=800,apad=pad_dur=4`, '-ar', '48000', '-ac', '1', at(name));
  return at(name);
}
const SILENCE = () => { ff('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', '5', at('조용함.wav')); return at('조용함.wav'); };

/** 브라우저를 엶. sound: 마이크에 넣을 파일 (false 면 마이크를 막음), later: 며칠 뒤인지 */
async function open({ sound, device, folder } = {}) {
  const { defaultBrowserType, ...look } = device ? devices[device] : { viewport: { width: 1280, height: 900 } };
  const args = ['--autoplay-policy=no-user-gesture-required', ...(sound ? ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${sound}`] : [])];
  const context = await chromium.launchPersistentContext(folder ?? '', { ...look, args, ...(sound ? { permissions: ['microphone'] } : {}) });
  const page = context.pages()[0] ?? await context.newPage();
  page.on('pageerror', (e) => check('화면 오류 없음', false, e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  await page.waitForTimeout(300);
  return { page, close: () => context.close() };
}
const seen = (page, id) => page.isVisible(`#${id}`);
const text = async (page, id) => (await page.textContent(`#${id}`)).trim();
/** 새 자료가 열리거나, 까닭을 알릴 때까지 */
const opened = (page) => page.waitForFunction(() => !document.querySelector('#busy').open && (!document.querySelector('#desk').hidden || !document.querySelector('#toast').hidden || document.querySelector('#ask').open), null, { timeout: 400000 });
const settle = (page, most = 400000) => page.waitForFunction(() => !document.querySelector('#busy').open, null, { timeout: most });
const goTo = async (page, title) => { for (const place of ['trip', 'life', 'work']) { await page.click(`#places [data-place="${place}"]`); if (await page.isVisible(`#lessons button:has-text("${title}")`)) break; } await page.click(`#lessons button:has-text("${title}")`); await page.waitForSelector('#desk:not([hidden])'); };
const kept = (page) => page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('fl-shadow', 1); r.onsuccess = () => { const q = r.result.transaction('kept').objectStore('kept').get('all'); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); }; }));
async function say(page) {
  await page.click('#speak');
  await page.waitForSelector('#result:not([hidden]), #toast:not([hidden])', { timeout: 40000 });
}

/** 영어 글이 가려지지 않고 보이는지 */
const shownEn = (page) => page.$eval('#en', (el) => el.checkVisibility() && !el.classList.contains('is-veiled'));
const PARTS = {
  /** 모든 대화의 모든 문장이 뜨고 소리가 나고 끝 화면까지 */
  async lessons() {
    const { page, close } = await open();
    let count = 0;
    for (const place of ['trip', 'life', 'work']) {
      await page.click(`#places [data-place="${place}"]`);
      const titles = await page.$$eval('#lessons b', (all) => all.map((b) => b.textContent));
      check(`${place}: 여덟 개까지`, titles.length > 2 && titles.length <= 8, String(titles.length));
      for (const title of titles) {
        await goTo(page, title);
        const flaws = [];
        for (let n = 1; n <= 10; n += 1) {
          if (await text(page, 'spot') !== `${n} / 10`) flaws.push(`${n}번째 자리 ${await text(page, 'spot')}`);
          if (!/[a-z]/i.test(await text(page, 'en')) || !/[가-힣]/.test(await text(page, 'ko'))) flaws.push(`${n}번째 글`);
          const loud = await page.evaluate(async ([id, i]) => { const { lessonSounds } = await import('/wp-content/themes/first-lab/tools/shadow/js/sound.js'); const { wave, rate } = (await lessonSounds(id))[i]; return [wave.length / rate, wave.reduce((a, v) => Math.max(a, Math.abs(v)), 0)]; }, [await idOf(page, title), n - 1]);
          if (loud[0] < 0.4 || loud[0] > 9 || loud[1] < 0.1) flaws.push(`${n}번째 소리 ${loud}`);
          if (await page.evaluate(async ([id, i]) => { const load = (part) => import(`/wp-content/themes/first-lab/tools/shadow/js/${part}.js`); const [{ lessonSounds }, { startsOf, cutWord }, { LESSONS }] = await Promise.all(['sound', 'words', 'lessons'].map(load)); const sound = (await lessonSounds(id))[i]; const { en } = LESSONS.find((l) => l.id === id).lines[i]; const starts = await startsOf(id, i, sound, en); return !starts || starts.length !== en.split(/\s+/).length || starts.some((v, k) => { const { wave, rate } = cutWord(sound, starts, k); return (k && v <= starts[k - 1]) || wave.length / rate < 0.12 || !wave.some((x) => Math.abs(x) > 0.01); }); }, [await idOf(page, title), n - 1])) flaws.push(`${n}번째 낱말 자리`);
          await page.click('#skip');
          count += 1;
        }
        check(`${title}: 열 문장과 끝 화면`, !flaws.length && await seen(page, 'end') && await text(page, 'endTitle') === '모두 건너뛰었어요' && await text(page, 'skippedAgain') === '건너뛴 10문장 하기', flaws.join(', '));
        await page.click('#endLeave');
      }
    }
    check('모두 230문장', count === 230, String(count));
    check('건너뛴 것은 한 것으로 치지 않음', !(await kept(page))?.seen?.cafe, JSON.stringify(await kept(page)));
    await goTo(page, '카페');
    await page.click('#hearAll');
    check('이어 듣기: 단추가 멈추기로', await text(page, 'hearAll') === '멈추기');
    await page.waitForFunction(() => document.querySelector('#spot').textContent === '3 / 10', null, { timeout: 20000 });
    check('이어 듣기: 문장이 넘어감', true);
    await page.click('#hearAll');
    await page.waitForTimeout(900);
    check('이어 듣기: 멈춤', await text(page, 'hearAll') === '끝까지 이어 듣기' && await text(page, 'spot') === '3 / 10', await text(page, 'spot'));
    await page.click('#before');
    check('앞 문장', await text(page, 'spot') === '2 / 10');
    await page.keyboard.press('ArrowRight');
    check('오른쪽 화살표로 다음', await text(page, 'spot') === '3 / 10');
    for (let i = 0; i < 6; i += 1) await page.keyboard.press('ArrowRight');
    await page.click('#hearAll');
    await page.waitForFunction(() => document.querySelector('#spot').textContent === '1 / 10', null, { timeout: 30000 });
    check('이어 듣기: 다 들으면 첫 문장으로', /다 들었어요/.test(await text(page, 'toast')) && await text(page, 'hearAll') === '끝까지 이어 듣기');
    await page.click('#hearAll');
    await page.click('#leave');
    await page.waitForTimeout(1500);
    check('듣다가 목록으로 가면 그침', await seen(page, 'start') && !(await seen(page, 'desk')));
    await close();
  },

  /** 말하기: 맞게·다르게·조용히·막혔을 때, 글 가리기 네 가지 */
  async speak() {
    const good = await open({ sound: voice('cafe', 0, '맞게.wav') });
    let { page } = good;
    for (const [en, ko] of [[true, true], [false, true], [true, false], [false, false]]) {
      await goTo(page, '카페');
      while (await page.isEnabled('#before')) await page.click('#before');
      await page.setChecked('#seeEn', en);
      await page.setChecked('#seeKo', ko);
      check(`가리기 영어 ${en} 우리말 ${ko}`, await shownEn(page) === en && await seen(page, 'ko') === ko);
      await say(page);
      check('  말한 뒤에는 둘 다 보임', await shownEn(page) && await seen(page, 'ko'));
      check('  길이를 견줌', /원래 [\d.]+초, 나 [\d.]+초/.test(await text(page, 'advice')), await text(page, 'advice'));
      if (await seen(page, 'check')) { await page.click('#check'); check('  받기 전에 크기를 알리고 물어봄', /107MB.*안 받아도/.test(await text(page, 'askHint'))); await page.click('#askGo'); await settle(page); }
      await page.waitForFunction(() => /알아들|다른 말로 들렸/.test(document.querySelector('#resultSay').textContent), null, { timeout: 60000 });
      check('  맞게 말하면 모두 알아들음', await text(page, 'resultSay') === '모든 낱말을 알아들었어요', await text(page, 'words'));
      check('  어려운 문장으로 표시하지 않음', !(await page.isChecked('#hard')));
      const drawn = await page.evaluate(() => { const c = document.querySelector('#picture'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n += 1; return n / (d.length / 4); });
      check('  그림이 그려짐', drawn > 0.05 && drawn < 0.7, String(drawn));
      await page.click('#hearMine');
      check('  나오는 단추가 칠해짐', await page.$eval('#hearMine', (el) => el.classList.contains('is-on')));
      await page.click('#hearFirst');
      check('  다른 소리를 틀면 옮겨 감', await page.$eval('#hearFirst', (el) => el.classList.contains('is-on')) && !(await page.$eval('#hearMine', (el) => el.classList.contains('is-on'))));
      await page.click('#leave');
    }
    await goTo(page, '카페');
    const spot = await text(page, 'spot');
    check('말한 다음 자리부터 이어짐', spot === '2 / 10', spot);
    await page.click('#speak');
    await page.waitForSelector('#talking:not([hidden])');
    await page.waitForTimeout(1500);
    await page.click('#spoken');
    await page.waitForSelector('#result:not([hidden])', { timeout: 20000 });
    await page.waitForFunction(() => /알아들|다른 말로 들렸/.test(document.querySelector('#resultSay').textContent), null, { timeout: 60000 });
    check('다른 문장을 말하면 다르다고 함', /중 \d+낱말|다른 말로 들렸어요/.test(await text(page, 'resultSay')), await text(page, 'resultSay'));
    check('  저절로 어려운 문장', await page.isChecked('#hard'));
    await page.click('#words button');
    check('  빨간 낱말을 누르면 그 낱말이 나옴', await page.waitForSelector('#words .is-on', { timeout: 3000 }).then(() => true, () => false));
    await page.waitForFunction(() => !document.querySelector('#words .is-on'), null, { timeout: 4000 });
    await page.click('#again');
    await page.waitForSelector('#talking:not([hidden])');
    await page.click('#leave');
    await page.waitForTimeout(800);
    check('말하는 중에 나가도 괜찮음', await seen(page, 'start'));
    await goTo(page, '카페');
    await page.click('#speak');
    await page.waitForSelector('#talking:not([hidden])');
    await page.click('#ways [data-way=write]');
    check('말하는 중에 방법을 바꾸면 적는 칸', await seen(page, 'writeBox') && !(await seen(page, 'talking')));
    await good.close();

    const quiet = await open({ sound: SILENCE() });
    ({ page } = quiet);
    await goTo(page, '카페');
    await say(page);
    check('조용하면 다시 말하라고 함', /들리지 않았어요/.test(await text(page, 'toast')) && await seen(page, 'speak'), await text(page, 'toast'));
    await quiet.close();

    const loud = await open({ sound: voice('hotel', 3, '시끄러움.wav', 'aeval=val(0)+0.012*(random(0)-0.5)') });
    ({ page } = loud);
    await goTo(page, '호텔');
    for (let i = 0; i < 3; i += 1) await page.click('#skip');
    const began = Date.now();
    await say(page);
    check('둘레가 시끄러워도 말이 끝나면 저절로 멈춤', await seen(page, 'result') && Date.now() - began < 10000, `${Date.now() - began}`);
    await loud.close();

    const blocked = await open();
    ({ page } = blocked);
    await goTo(page, '카페');
    await page.click('#speak');
    await page.waitForSelector('#toast:not([hidden])');
    check('마이크가 막히면 할 일을 알림', /마이크/.test(await text(page, 'toast')) && await page.isEnabled('#speak'), await text(page, 'toast'));
    await blocked.close();
  },

  /** 받아 적기: 맞게·틀리게·비움·다르게 적은 것 */
  async write() {
    const { page, close } = await open();
    await goTo(page, '카페');
    await page.click('#ways [data-way=write]');
    check('영어를 가림', !(await shownEn(page)) && !(await seen(page, 'seeEn')));
    await page.click('#checkTyped');
    await page.click('#leave');
    await goTo(page, '카페');
    check('한글로 읽기: 처음에는 꺼져 있고 받아 적을 때는 가림', !(await seen(page, 'seeRead')) && !(await seen(page, 'read')));
    await page.click('#ways [data-way=speak]');
    check('  처음에는 꺼져 있음', !(await page.isChecked('#seeRead')) && !(await seen(page, 'read')));
    await page.check('#seeRead');
    check('  따라 말할 때는 보임', await text(page, 'read') === '하이, 왓 캔 아이 겟 포 유?' && await seen(page, 'read'), await text(page, 'read'));
    await page.click('#ways [data-way=write]');
    check('  켜 둔 채 받아 적기로 가면 답을 안 보임', !(await seen(page, 'read')));
    await page.click('#ways [data-way=speak]');
    await page.uncheck('#seeRead');
    check('  끄면 사라짐', !(await seen(page, 'read')));
    await page.click('#ways [data-way=write]');
    await page.click('#checkTyped');
    check('비우고 누르면 알림', /적어 주세요/.test(await text(page, 'toast')));
    const tries = [['hi what can i get for you', /모두 맞았어요/, false], ['can i get an ice coffee please', /7낱말 중 6낱말/, false], ['sure', /6낱말 중 1낱말/, true], ['ㅁㄴㅇ', /어려웠네요/, true]];
    for (const [typed, want, hard] of tries) {
      await page.fill('#typed', typed);
      await page.press('#typed', 'Enter');
      check(`적기 '${typed}'`, want.test(await text(page, 'resultSay')) && await page.isChecked('#hard') === hard && await shownEn(page), `${await text(page, 'resultSay')} ${await page.isChecked('#hard')}`);
      check('  견줄 소리가 없으니 그림도 없음', !(await seen(page, 'compare')));
      await page.click('#next');
    }
    await page.fill('#typed', 'Do you want milk');
    await page.press('#typed', 'Enter');
    await page.setChecked('#hard', false);
    check('표시를 끌 수 있음', !(await kept(page)).cards['cafe:4']);
    await page.click('#again');
    check('다시 하면 칸이 빔', await page.inputValue('#typed') === '' && !(await shownEn(page)));
    await page.click('#leave');
    check('첫 화면: 오늘 한 것', /오늘 5문장/.test(await text(page, 'todayTitle')), await text(page, 'todayTitle'));
    check('첫 화면: 이어서 하기', /이어서 하기: 카페/.test(await text(page, 'go')), await text(page, 'go'));
    await page.click('#go');
    check('  마지막에 한 다음 문장부터', await text(page, 'spot') === '6 / 10', await text(page, 'spot'));
    for (let i = 0; i < 5; i += 1) await page.click('#skip');
    await page.click('#skippedAgain');
    check('  건너뛴 것만 다시', await text(page, 'spot') === '1 / 5', await text(page, 'spot'));
    for (let i = 0; i < 5; i += 1) await page.click('#skip');
    check('끝 화면: 어려운 문장은 이번에 한 것만', !(await seen(page, 'hardAgain')));
    check('  다음 대화는 다른 것', !/카페/.test(await text(page, 'onward')), await text(page, 'onward'));
    await page.click('#onward');
    check('다음 대화로', await seen(page, 'desk') && await text(page, 'title') !== '');
    await close();
  },

  /** 날이 지나면 복습이 나오고, 잘하면 뜸해짐 */
  async days() {
    const folder = fs.mkdtempSync(at('사람-'));
    const now = Date.now();
    const on = async (day, what) => {
      const context = await chromium.launchPersistentContext(folder, { viewport: { width: 1280, height: 900 }, args: ['--autoplay-policy=no-user-gesture-required'] });
      await context.addInitScript((shift) => { const real = Date.now; const Old = Date; Date.now = () => real() + shift; globalThis.Date = class extends Old { constructor(...a) { super(...(a.length ? a : [real() + shift])); } static now() { return real() + shift; } }; }, day * DAY);
      const page = context.pages()[0];
      page.on('pageerror', (e) => check('화면 오류 없음', false, e.message));
      await page.goto(url);
      await page.waitForSelector('.pt.is-ready');
      await page.waitForTimeout(400);
      await what(page);
      await context.close();
    };
    const type = async (page, typed) => { if (!(await seen(page, 'writeBox'))) await page.click('#ways [data-way=write]'); await page.fill('#typed', typed); await page.press('#typed', 'Enter'); await page.click('#next'); };
    await on(0, async (page) => { await goTo(page, '카페'); await type(page, 'hi'); await type(page, 'coffee'); await page.click('#leave'); check('그날에는 복습이 없음', !/다시 볼/.test(await text(page, 'todayTitle'))); });
    await on(1, async (page) => {
      check('다음 날 두 문장', await text(page, 'todayTitle') === '오늘 다시 볼 문장 2개', await text(page, 'todayTitle'));
      check('  며칠째인지', /복습하기/.test(await text(page, 'go')));
      await page.click('#go');
      check('  복습 화면', await text(page, 'title') === '오늘의 복습' && await text(page, 'spot') === '1 / 2');
      await type(page, 'Hi, what can I get for you?');
      await type(page, 'x');
      check('  끝 화면에 어려운 문장', await seen(page, 'hardAgain') && (await page.$$('#endList li')).length === 1);
      await page.click('#hardAgain');
      check('  어려운 문장만 한 번 더', await text(page, 'spot') === '1 / 1');
    });
    await on(2, async (page) => { check('사흘째에는 틀린 것만', await text(page, 'todayTitle') === '오늘 다시 볼 문장 1개', await text(page, 'todayTitle')); check('  이어서 한 날', /2일째/.test(await text(page, 'todaySay')), await text(page, 'todaySay')); });
    await on(40, async (page) => { check('한참 뒤에는 둘 다', await text(page, 'todayTitle') === '오늘 다시 볼 문장 2개', await text(page, 'todayTitle')); check('  이어서 한 날은 끊김', !/일째/.test(await text(page, 'todaySay'))); });
    check('시험 시각', now > 0);
  },

  /** 내 파일: 형식마다, 자막 있고 없고, 잘못 넣은 것 */
  /** 적어 넣은 글: 목소리 × 빠르기, 우리말 뜻, 너무 많은 글, 빈 글, 다시 열기 */
  async typed() {
    const { page, close } = await open();
    const TEXT = '1. I have worked in sales for five years.\n저는 5년 동안 영업을 했습니다.\nMr. Kim taught me a lot. My biggest strength is listening to people.\n- Do you have any questions for me? | 질문 있으신가요?';
    const write = async (value, voice = 'F2', speed = '0.8') => {
      await page.click('#places [data-place=own]');
      await page.click('#typeOwn');
      await page.fill('#askFields textarea', value);
      await page.selectOption('#askFields [name=voice]', voice);
      await page.selectOption('#askFields [name=speed]', speed);
      await page.evaluate(() => { document.querySelector('#toast').hidden = true; });
      await page.click('#askGo');
      await page.waitForFunction(() => !document.querySelector('#busy').open && (document.querySelector('#desk').checkVisibility() || !document.querySelector('#toast').hidden), null, { timeout: 500000 });
    };
    const length = {};
    for (const voice of ['F2', 'M3']) {
      for (const speed of ['0.7', '0.8', '0.95']) {
        await write(TEXT, voice, speed);
        check(`적은 글 ${voice} ${speed}: 네 문장`, await text(page, 'spot') === '1 / 4' && await text(page, 'title') === 'I have worked in sales…' && await text(page, 'ko') === '저는 5년 동안 영업을 했습니다.', `${await text(page, 'spot')} ${await text(page, 'title')}`);
        const score = await page.evaluate(async () => { // 만든 소리를 도로 받아써 봄
          const load = (file) => import(`/wp-content/themes/first-lab/tools/${file}`);
          const [{ loadOwn }, { listeners }, { heardAs }] = await Promise.all(['shadow/js/own.js', 'dictation/js/libs.js', 'shadow/js/match.js'].map(load));
          const id = await new Promise((ok) => { const r = indexedDB.open('fl-shadow', 1); r.onsuccess = () => { const q = r.result.transaction('kept').objectStore('kept').get('all'); q.onsuccess = () => ok(q.result.own[0].id); }; });
          const { lines, sounds } = await loadOwn(id);
          const ear = await listeners(() => {}, new AbortController().signal);
          const out = [];
          for (const [i, { wave }] of sounds.entries()) { const pad = new Float32Array(4800); out.push(heardAs(lines[i].en, (await ear.hear(Float32Array.from([...pad, ...wave, ...pad]), 'en')).map((w) => w.text).join(' ')).score); }
          return { least: Math.min(...out), seconds: sounds.reduce((n, { wave }) => n + wave.length / 16000, 0) };
        });
        check('  만든 소리가 글과 같음', score.least > 0.8, JSON.stringify(score));
        length[voice + speed] = score.seconds;
        await page.click('#leave');
      }
      check(`  ${voice} 느리게 > 보통 > 빠르게`, length[`${voice}0.7`] > length[`${voice}0.8`] && length[`${voice}0.8`] > length[`${voice}0.95`], JSON.stringify(length));
    }
    await write('   ');
    check('빈 글: 창이 그대로', /영어 글을 적어/.test(await text(page, 'toast')) && await seen(page, 'askGo'), await text(page, 'toast'));
    await page.click('#askCancel');
    await write('안녕하세요. 반갑습니다.');
    check('우리말만: 창과 적은 글이 그대로', /영어 문장이 없어요/.test(await text(page, 'toast')) && /안녕하세요/.test(await page.inputValue('#askFields textarea')), await text(page, 'toast'));
    await page.click('#askCancel');
    await write(Array.from({ length: 64 }, (_, i) => `This is number ${i + 1}.`).join(' '));
    check('60문장까지', await text(page, 'spot') === '1 / 60' && /4문장은 빠졌어요/.test(await text(page, 'cut')), `${await text(page, 'spot')} ${await text(page, 'cut')}`);
    await close();
  },

  async own() {
    const lesson = path.join(TOOL, 'sounds/hotel.mp3');
    const screen = ['-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=15:d=40'];
    const files = {
      '대화.mp3': ['-i', lesson, '-c', 'copy'], '대화.wav': ['-i', lesson], '대화.flac': ['-i', lesson], '대화.ogg': ['-i', lesson, '-c:a', 'libvorbis'], '대화.opus': ['-i', lesson, '-c:a', 'libopus'], '두줄 44100.mp3': ['-i', lesson, '-ar', '44100', '-ac', '2'],
      '영상.webm': ['-i', lesson, ...screen, '-shortest', '-c:v', 'libvpx', '-c:a', 'libopus'], '영화.mkv': ['-i', lesson, ...screen, '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'ac3'], '작은 소리 #1 (최종).mp3': ['-i', lesson, '-af', 'volume=0.08'],
      '긴 것.mp3': ['-stream_loop', '55', '-i', lesson, '-c', 'copy'], '소리 없음.webm': [...screen, '-t', '3', '-c:v', 'libvpx'], '조용함.mp3': ['-f', 'lavfi', '-i', 'anullsrc=r=24000:cl=mono', '-t', '8'],
    };
    const make = (name) => { if (!fs.existsSync(at(name)) || fs.statSync(at(name)).mtimeMs < fs.statSync(lesson).mtimeMs) ff(...files[name], at(name)); return at(name); };
    const clock = (s) => `00:00:${s.toFixed(3).padStart(6, '0').replace('.', ',')}`;
    const lines = await (async () => { fs.copyFileSync(path.join(TOOL, 'js/lessons.js'), at('lessons.mjs')); return (await import(at('lessons.mjs'))).LESSONS.find((l) => l.id === 'hotel').lines; })();
    const caption = (name, key) => { fs.writeFileSync(at(name), TIMES.hotel.at.map(([from, to], i) => `${i + 1}\n${clock(from)} --> ${clock(to)}\n${lines[i][key]}\n`).join('\n')); return at(name); };
    const [en, ko] = [caption('대화.en.srt', 'en'), caption('대화.ko.srt', 'ko')];
    fs.writeFileSync(at('깨진.mp3'), 'x'.repeat(3000));
    fs.writeFileSync(at('빈.mp3'), '');
    fs.writeFileSync(at('글.txt'), '안녕하세요');
    const { page, close } = await open();
    await page.click('#places [data-place=own]');
    const put = async (list) => { await page.evaluate(() => { document.querySelector('#toast').hidden = true; }); await page.setInputFiles('#file', list); await opened(page); if (await seen(page, 'askGo')) { await page.click('#askGo'); await opened(page); } await page.waitForTimeout(250); };
    const read = () => page.evaluate(async () => { const id = await new Promise((ok) => { const r = indexedDB.open('fl-shadow', 1); r.onsuccess = () => { const q = r.result.transaction('kept').objectStore('kept').get('all'); q.onsuccess = () => ok(q.result.own[0].id); }; }); const { loadOwn } = await import('/wp-content/themes/first-lab/tools/shadow/js/own.js'); const { lines: all, sounds } = await loadOwn(id); return { lines: all, seconds: sounds.map((s) => s.wave.length / s.rate), loud: sounds.map((s) => s.wave.reduce((a, v) => Math.max(a, Math.abs(v)), 0)) }; });
    const said = lines.map((l) => l.en).join(' ');
    // 자막과 함께: 부품을 받지 않고 바로
    await put([make('대화.mp3'), en, ko]);
    let got = await read();
    check('자막 둘과 함께: 열 문장이 그대로', got.lines.length === 10 && got.lines.every((l, i) => l.en === lines[i].en && l.ko === lines[i].ko), JSON.stringify(got.lines.slice(0, 2)));
    check('  소리 길이가 맞음', got.seconds.every((s, i) => { const [from, to] = TIMES.hotel.at[i]; return s >= to - from - 0.05 && s < to - from + 0.6; }), got.seconds.map((s) => s.toFixed(1)).join());
    check('  우리말 붙이기 단추는 없음', !(await seen(page, 'korean')) && await seen(page, 'fix'));
    await page.click('#leave');
    await put([make('대화.mp3'), en]);
    check('영어 자막만: 우리말 붙이기 단추', await seen(page, 'korean'));
    await page.click('#korean');
    await page.waitForFunction(() => /[가-힣]/.test(document.querySelector('#ko').textContent) || !document.querySelector('#toast').hidden, null, { timeout: 200000 });
    check('  우리말이 붙음', /[가-힣].*\(컴퓨터 번역\)$/.test(await text(page, 'ko')), `${await text(page, 'ko')} / ${await text(page, 'toast')}`);
    await page.click('#fix');
    await page.fill('#askFields [name=en]', 'Fixed by hand.');
    await page.fill('#askFields [name=ko]', '손으로 고침');
    await page.click('#askGo');
    check('  고친 글', await text(page, 'en') === 'Fixed by hand.' && await text(page, 'ko') === '손으로 고침', await text(page, 'ko'));
    await page.click('#leave');
    await page.click('#ownList li:first-child button');
    await page.waitForSelector('#desk:not([hidden])');
    check('  다시 열어도 고친 글', await text(page, 'en') === 'Fixed by hand.', await text(page, 'en'));
    await page.click('#leave');
    for (const name of Object.keys(files).filter((n) => !/긴 것|없음|조용함/.test(n))) {
      const heavy = await page.$$eval('#ownList li', (all) => all.length);
      await put([make(name)]);
      if (!(await seen(page, 'desk'))) { check(`${name}: 열림`, false, await text(page, 'toast')); continue; }
      got = await read();
      const score = await page.evaluate(async ([a, b]) => (await import('/wp-content/themes/first-lab/tools/shadow/js/match.js')).heardAs(a, b).score, [said, got.lines.map((l) => l.en).join(' ')]);
      check(`${name}: 받아쓴 글`, score > 0.9 && got.lines.length >= 9 && got.lines.length <= 19, `${score.toFixed(2)} ${got.lines.length}`);
      check('  문장마다 소리', got.seconds.every((s) => s > 0.3 && s < 7) && got.loud.every((v) => v > 0.004), got.seconds.map((s) => s.toFixed(1)).join());
      check('  목록에 하나 늘어남', (await page.$$eval('#ownList li', (all) => all.length)) >= heavy);
      check('  이름', await text(page, 'title') === name.replace(/\.\w+$/, ''), await text(page, 'title'));
      await page.click('#leave');
    }
    await page.setInputFiles('#file', make('긴 것.mp3'));
    await page.waitForSelector('#ask[open]', { timeout: 60000 });
    const options = await page.$$eval('#askFields option', (all) => all.map((o) => o.textContent));
    check('긴 것은 부분을 고름', options.length >= 2 && options[1].startsWith('20분부터'), options.join());
    await page.selectOption('#askFields select', '1200');
    await page.click('#askGo');
    await opened(page);
    got = await read();
    check('  고른 부분만 나눔', got.lines.length > 10 && /20분부터/.test(await text(page, 'title')) && got.seconds.every((s) => s < 12), `${got.lines.length} ${await text(page, 'title')}`);
    await page.click('#leave');
    for (const [name, list, want] of [['소리 없음', [make('소리 없음.webm')], /소리가 없는/], ['조용함', [make('조용함.mp3')], /말소리를 찾지 못/], ['깨진 것', [at('깨진.mp3')], /깨졌거나|못 여는/], ['빈 파일', [at('빈.mp3')], /빈 파일/], ['자막만', [en], /같이 골라/], ['우리말 자막', [make('대화.mp3'), ko], /영어 자막이 아니/]]) {
      await put(list);
      check(`${name}: 까닭을 알림`, want.test(await text(page, 'toast')) && await seen(page, 'start'), await text(page, 'toast'));
    }
    await page.setInputFiles('#file', at('글.txt'));
    await page.waitForSelector('#ask[open]');
    check('글 파일은 적어 넣는 칸으로', await page.inputValue('#askFields textarea') === '안녕하세요', await text(page, 'askTitle'));
    await page.click('#askCancel');
    // 잘못 나뉜 문장 빼기: 뒤의 번호와 다시 볼 표시가 같이 당겨짐
    await put([make('대화.mp3'), en, ko]);
    await page.click('#ways [data-way=write]');
    for (const typed of [lines[0].en, 'x', 'x']) { await page.fill('#typed', typed); await page.press('#typed', 'Enter'); await page.click('#next'); }
    await page.click('#before');
    await page.click('#before');
    await page.click('#fix');
    await page.check('#askFields [name=drop]');
    await page.click('#askGo');
    await page.waitForFunction(() => / 9$/.test(document.querySelector('#spot').textContent));
    got = await read();
    const all = await kept(page);
    const id = all.own[0].id;
    check('문장 빼기', got.lines.length === 9 && got.lines[1].en === lines[2].en && got.seconds.length === 9 && all.own[0].count === 9 && await text(page, 'spot') === '2 / 9', await text(page, 'spot'));
    check('  한 자리와 다시 볼 자리', all.seen[id].join() === '0,1' && Object.keys(all.cards).filter((k) => k.startsWith(id)).join() === `${id}:1`, JSON.stringify([all.seen[id], Object.keys(all.cards)]));
    await page.click('#leave');
    const count = await page.$$eval('#ownList li', (all) => all.length);
    await page.click('#ownList li:first-child button:last-child');
    check('지우기', await page.$$eval('#ownList li', (all) => all.length) === count - 1);
    await page.click('#toast button');
    check('되돌리기', await page.$$eval('#ownList li', (all) => all.length) === count);
    await page.click('#ownList li:first-child button');
    await page.waitForTimeout(700);
    check('  되돌린 것이 열림', await seen(page, 'desk'));
    await close();
  },

  /** 휴대폰 크기 */
  async phone() {
    for (const device of ['Galaxy S9+', 'iPhone SE', 'iPad Mini']) {
      const { page, close } = await open({ device, sound: voice('hello', 2, '인사.wav') });
      const fits = async (label) => { const wide = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]); check(`${device} ${label}: 옆으로 안 넘침`, wide[0] <= wide[1] + 1, wide.join()); const small = await page.$$eval('.pt button, .pt label.pt-choice', (all) => all.filter((b) => b.offsetParent && b.getBoundingClientRect().height < 40).map((b) => b.textContent)); check(`${device} ${label}: 단추가 넉넉함`, !small.length, small.join()); await page.screenshot({ path: at(`${device}-${label}.png`) }); };
      await fits('첫 화면');
      await page.click('#go');
      await page.click('#skip');
      await page.click('#skip');
      await fits('문장');
      const spot = await page.evaluate(() => { const { bottom } = document.querySelector('#speak').getBoundingClientRect(); return [bottom, innerHeight]; });
      check(`${device}: 말하기 단추가 화면 안에`, spot[0] <= spot[1], spot.join());
      await say(page);
      await page.waitForTimeout(400);
      await fits('결과');
      const next = await page.evaluate(() => { const { bottom } = document.querySelector('#next').getBoundingClientRect(); return [bottom, innerHeight]; });
      check(`${device}: 다음 단추가 화면 안에`, next[0] <= next[1] + 1, next.join());
      await page.click('#next');
      await page.click('#ways [data-way=write]');
      await fits('적기');
      for (let i = 0; i < 7; i += 1) await page.click('#skip');
      await fits('끝');
      await close();
    }
  },
};
const idOf = async (page, title) => page.evaluate(async (name) => (await import('/wp-content/themes/first-lab/tools/shadow/js/lessons.js')).LESSONS.find((l) => l.title === name).id, title);

(async () => {
  for (const [name, part] of Object.entries(PARTS)) if (!only || only === name) await part().catch((e) => check(`${name} 끝까지`, false, e.message.split('\n')[0]));
  console.log(bad ? `나쁨 ${bad}` : '모두 좋음');
  process.exit(bad ? 1 : 0);
})();
