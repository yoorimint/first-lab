// 프롬프터 도구를 실제 브라우저로 모두 해 봄: LC_ALL=C.UTF-8 node automation/prompter_walk.cjs <주소> <결과 폴더> [voice|again|pace|hand|film|trim|shape|result|look|keep|files|phone|trouble|real]
// voice: 우리 '글을 목소리로' 도구로 예시 대본을 읽힌 소리를 마이크 대신 들려주고, 그때 읽는 말이 화면에 있는지 봄 (빠르기·쉼·건너뜀·딴말·되풀이·시끄러운 곳 × 목소리). 실제 시간만큼 걸림
const { chromium, devices } = require('playwright');
const { execFileSync } = require('node:child_process');
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');

const [url, dir, only] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const site = new URL(url).origin;
const TOOLS = '/wp-content/themes/first-lab/tools';
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, ok && typeof more !== 'string' ? '' : JSON.stringify(more ?? null).slice(0, 600)); };
const { defaultBrowserType, ...PHONE } = devices['Galaxy S9+'];
const PC = { viewport: { width: 1280, height: 800 } };

/** 마이크·카메라 대신: window.speak('이름') 을 부르면 그 소리가 마이크로 들어옴 */
function fakeMe() {
  const context = new AudioContext();
  const out = context.createMediaStreamDestination();
  const hush = new ConstantSourceNode(context, { offset: 0 }); // 말이 없을 때도 마이크처럼 조용한 소리가 이어지게
  hush.connect(out);
  hush.start();
  window.asked = [];
  window.speak = async (name) => {
    const buffer = await context.decodeAudioData(await (await fetch(`/speech/${name}.wav`)).arrayBuffer());
    const node = new AudioBufferSourceNode(context, { buffer });
    node.connect(out);
    await context.resume();
    node.start();
    window.hush = () => node.stop();
    window.began = performance.now();
  };
  Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async (want) => {
    window.asked.push(want);
    context.resume();
    if (window.refuse) throw Object.assign(new Error('x'), { name: window.refuse });
    const tracks = out.stream.getAudioTracks().map((t) => t.clone());
    if (want.video) {
      const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 360 });
      const pen = canvas.getContext('2d');
      let n = 0;
      setInterval(() => { pen.fillStyle = `hsl(${(n += 3) % 360} 60% 50%)`; pen.fillRect(0, 0, 640, 360); }, 33);
      tracks.push(...canvas.captureStream(30).getVideoTracks());
    }
    return new MediaStream(tracks);
  } });
}
async function open(browser, look = PC, before = fakeMe) {
  const context = await browser.newContext({ ...look, acceptDownloads: true });
  if (before) await context.addInitScript(before);
  await context.route('**/speech/*.wav', (route) => route.fulfill({ body: readFileSync(path.join(dir, decodeURIComponent(path.basename(new URL(route.request().url()).pathname)))), contentType: 'audio/wav' }));
  const page = await context.newPage();
  page.on('pageerror', (e) => check('화면 오류 없음', false, e.stack));
  page.on('console', (m) => { if (m.type() === 'error' && !/google\.com/.test(m.text())) check('화면 오류 없음', false, m.text()); });
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  return page;
}
const toastText = (page) => page.evaluate(() => (document.querySelector('#toast').hidden ? '' : document.querySelector('#toast').textContent));
const spills = (page, where) => page.evaluate((w) => [...document.querySelectorAll(`${w} button, ${w} label`)].filter((el) => el.checkVisibility()).filter((el) => { const r = el.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1 || (w === '#desk' && r.bottom > innerHeight + 1) || el.scrollWidth > el.clientWidth + 2 || r.height < 40; }).map((el) => el.id || el.textContent.slice(0, 20)), where);
/** 바탕과 비슷해 안 보이는 글 (방문자 다섯이 파란 바탕의 검은 안내 글을 못 읽었음) */
const faint = (page, where) => page.evaluate((w) => {
  const rgb = (text) => text.match(/[\d.]+/g).map(Number);
  const light = (c) => { const [x, y, z] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * x + 0.7152 * y + 0.0722 * z; };
  const under = (el) => { for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c[3] !== 0) return c.slice(0, 3); } return [255, 255, 255]; };
  return [...document.querySelectorAll(`${w} *`)].filter((el) => el.checkVisibility() && !el.disabled && [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim())).filter((el) => { const [a, b] = [light(rgb(getComputedStyle(el).color).slice(0, 3)), light(under(el))].sort((x, y) => y - x); return (a + 0.05) / (b + 0.05) < 4.5; }).map((el) => el.id || el.textContent.slice(0, 20));
}, where);
/** 가운데에서 끊긴 낱말 */
const broken = (page) => page.$$eval('#sheet span:not(.is-aside)', (all) => all.filter((el) => el.getClientRects().length > 1).map((el) => el.textContent));
const shapeOf = (file) => { const { width, height } = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', file])).streams.find((v) => v.codec_type === 'video'); return width / height; };
const lengthOf = (file) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]));
async function desk(page, { way, film = false, script }) {
  if (script === undefined) { if (await page.isVisible('#sample')) await page.click('#sample'); } else await page.fill('#script', script);
  await page.click(`[data-way=${way}]`);
  await page.setChecked('#film', film);
  await page.click('#go');
  await page.waitForSelector('#desk:not([hidden])', { timeout: 300000 });
}
/** 다 읽었다는 말이 나오면 잠깐 뒤 끝내기. 저절로 닫히면 안 됨 */
async function finished(page) {
  await page.waitForFunction(() => /다 읽었어요/.test(document.querySelector('#state').textContent), null, { timeout: 40000 }).catch(() => {});
  await page.waitForTimeout(3500);
  check('저절로 안 닫힘', await page.isVisible('#desk') && await page.textContent('#run') === '끝내기', await page.textContent('#state'));
  await page.click('#run');
}
/** 지금 읽는 낱말의 번호와 자리 */
const spot = (page) => page.evaluate(() => { const all = [...document.querySelectorAll('#sheet span')]; const at = all.findIndex((el) => !el.classList.contains('is-read') && !el.classList.contains('is-aside')); return { at: at < 0 ? all.length : at, top: document.querySelector('#stage').scrollTop }; });

/* ---------- 목소리 만들기 ---------- */
const SILENCE = 0.35;
/** lines: [글 | 쉬는 초] → 소리 파일과 [{ text, from, to }] */
async function speech(page, name, lines, { voice, speed = 1, noise = 0 }) {
  const [wav, times] = [path.join(dir, `${name}.wav`), path.join(dir, `${name}.json`)];
  if (existsSync(wav) && existsSync(times)) return JSON.parse(readFileSync(times, 'utf8'));
  const raw = [];
  const out = [];
  let at = 0;
  const add = (wave) => { raw.push(wave); at += wave.length / 44100; };
  add(new Float32Array(22050));
  for (const line of lines) {
    if (typeof line === 'number') { add(new Float32Array(Math.round(line * 44100))); continue; }
    const got = await page.evaluate(async ({ tools, text, voice: who, speed: fast }) => {
      const [{ speakers }, { tidy }, { reading }] = await Promise.all(['voice/js/libs.js', 'voice/js/sound.js', 'voice/js/read.js'].map((f) => import(`${tools}/${f}`)));
      const wave = tidy(await (await speakers(() => {}, new AbortController().signal)).say(reading(text), who, { speed: fast, seed: 3 }));
      let bytes = '';
      const all = new Uint8Array(wave.buffer, wave.byteOffset, wave.byteLength);
      for (let i = 0; i < all.length; i += 32768) bytes += String.fromCharCode(...all.subarray(i, i + 32768));
      return btoa(bytes);
    }, { tools: TOOLS, text: line, voice, speed });
    const b = Buffer.from(got, 'base64');
    const wave = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    out.push({ text: line, from: at, to: at + wave.length / 44100 });
    add(wave);
    add(new Float32Array(Math.round(SILENCE * 44100)));
  }
  add(new Float32Array(44100));
  const whole = Buffer.concat(raw.map((w) => Buffer.from(w.buffer, w.byteOffset, w.byteLength)));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', '44100', '-ac', '1', '-i', '-', ...(noise ? ['-filter_complex', `anoisesrc=c=pink:a=${noise}:r=44100:d=${at}[n];[0][n]amix=inputs=2:normalize=0`] : []), wav], { input: whole });
  writeFileSync(times, JSON.stringify(out));
  return out;
}

/* ---------- 말 따라가기 ---------- */
const sentences = (text) => text.replace(/\([^)]*\)|\[[^\]]*\]/g, '').split(/\n+|(?<=[.?!]) /).map((s) => s.trim()).filter(Boolean);
async function readAloud(page, label, spoken, { script, late = 0.05 } = {}) {
  await desk(page, { way: 'voice', script });
  await page.click('#run');
  await page.waitForFunction(() => document.querySelector('#desk').classList.contains('is-running'), null, { timeout: 300000 });
  await page.waitForTimeout(500);
  await page.evaluate((n) => window.speak(n), label);
  const words = await page.$$eval('#sheet span', (all) => all.map((el) => (el.classList.contains('is-aside') ? '' : el.textContent)));
  // 읽은 문장마다 대본에서 시작하는 낱말
  let look = 0;
  const said = spoken.map((s) => { const first = s.text.split(' '); let at = -1; for (const from of [look, 0]) { at = words.findIndex((_, i) => i >= from && first.slice(0, 3).every((w, k) => words[i + k] === w)); if (at >= 0) break; } if (at >= 0) look = at + 1; return { ...s, at, size: first.length }; });
  const errors = [];
  let unseen = 0;
  let still = null;
  const end = spoken.at(-1).to;
  for (;;) {
    const now = await page.evaluate(() => {
      const all = [...document.querySelectorAll('#sheet span')];
      const view = document.querySelector('#stage').getBoundingClientRect();
      const at = all.findIndex((el) => !el.classList.contains('is-read') && !el.classList.contains('is-aside'));
      return { t: (performance.now() - window.began) / 1000, at: at < 0 ? all.length : at, over: !document.querySelector('#end').hidden, seen: all.map((el) => { const r = el.getBoundingClientRect(); return r.top > view.top + 2 && r.bottom < view.top + view.height * 0.8; }) };
    });
    if (now.t > end || now.over) break;
    const s = said.find((one) => now.t >= one.from && now.t < one.to);
    if (s && s.at >= 0) {
      const want = s.at + (s.size * (now.t - s.from)) / (s.to - s.from);
      errors.push(now.at - want);
      if (!now.seen[Math.min(words.length - 1, Math.floor(want))]) unseen += 1;
    } else if (!s) { // 쉬는 동안
      const gap = said.find((one, i) => now.t >= one.to + 2 && now.t < (said[i + 1]?.from ?? 0));
      if (gap) { still ??= now.at; if (Math.abs(now.at - still) > 2) check(`${label}: 쉬는 동안 안 움직임`, false, { still, now: now.at }); }
    }
    await page.waitForTimeout(300);
  }
  const sorted = errors.map(Math.abs).sort((a, b) => a - b);
  const middle = sorted[sorted.length >> 1];
  check(`${label}: 읽는 말이 화면에 보임`, unseen <= errors.length * late, `안 보인 때 ${unseen}/${errors.length}, 어긋남 가운데값 ${middle?.toFixed(1)}낱말, 가장 큼 ${sorted.at(-1)?.toFixed(0)}`);
  check(`${label}: 읽는 낱말과 가까움`, middle <= 3, `${middle}`);
}

const parts = {
  async voice(browser) {
    const maker = await open(browser);
    const text = await maker.evaluate(async (tools) => (await import(`${tools}/prompter/js/sample.js`)).SAMPLE, TOOLS);
    const all = sentences(text);
    const cases = {
      그대로: [all, { voice: 'F1' }], 빠르게: [all, { voice: 'M1', speed: 1.35 }], 천천히: [all, { voice: 'M3', speed: 0.8 }],
      쉬었다가: [[...all.slice(0, 5), 7, ...all.slice(5)], { voice: 'F3' }],
      건너뜀: [[...all.slice(0, 4), ...all.slice(7)], { voice: 'M2' }],
      딴말: [[...all.slice(0, 4), '아 그런데 제가 어제 새로 산 주전자가 하나 있는데요 이게 정말 예쁩니다.', '나중에 따로 보여 드릴게요.', ...all.slice(4)], { voice: 'F2' }],
      되풀이: [[...all.slice(0, 5), all[3], all[4], ...all.slice(5)], { voice: 'M4' }],
      시끄러움: [all, { voice: 'F4', noise: 0.02 }],
    };
    for (const [name, [lines, how]] of Object.entries(cases)) {
      const spoken = await speech(maker, name, lines, how);
      const page = await open(browser);
      await readAloud(page, name, spoken, { late: /건너뜀|되풀이/.test(name) ? 0.12 : 0.05 }); // 멀리 옮기면 두어 마디 들은 뒤에 따라감
      if (name === '건너뜀') {
        await finished(page);
        const missed = await page.$$eval('#missedList li', (li) => li.map((el) => el.textContent));
        check('지나간 문장을 알려 줌', missed.length === 3 && all.slice(4, 7).every((s) => missed.some((m) => m.includes(s.slice(0, 12)))), missed);
      }
      if (name === '그대로') {
        await finished(page);
        check('다 읽으면 끝남', await page.isVisible('#end'), await page.textContent('#state'));
        check('빠뜨린 문장이 없음', !(await page.isVisible('#missed')), await page.textContent('#missedList'));
        check('걸린 시간과 빠르기', /동안 읽었어요.*1분에 \d+자/.test(await page.textContent('#endSay')), await page.textContent('#endSay'));
      }
      await page.context().close();
    }
    await maker.context().close();
  },
  /** 멈췄다가 다시, 말 없이 */
  async again(browser) {
    const maker = await open(browser);
    const all = sentences(await maker.evaluate(async (tools) => (await import(`${tools}/prompter/js/sample.js`)).SAMPLE, TOOLS));
    { // 읽다가 멈추고 처음부터 다시: 비슷한 뒤쪽 문장으로 튀지 않아야 함 (12/31 방문자)
      const page = await open(browser);
      const spoken = await speech(maker, '그대로', all, { voice: 'F1' });
      await desk(page, { way: 'voice' });
      await page.click('#run');
      await page.waitForFunction(() => document.querySelector('#desk').classList.contains('is-running'), null, { timeout: 300000 });
      await page.evaluate(() => window.speak('그대로'));
      await page.waitForTimeout(spoken[4].to * 1000);
      await page.evaluate(() => window.hush());
      await page.click('#run');
      const held = await spot(page);
      await page.waitForTimeout(200); // 다음 장면에 꺼짐
      check('멈추면 목소리 막대도 꺼짐', await page.$eval('#level', (el) => el.style.width) === '0%');
      await page.click('#run');
      await page.waitForFunction(() => document.querySelector('#desk').classList.contains('is-running'));
      await page.evaluate(() => window.speak('그대로'));
      let [far, found] = [held.at, null];
      for (let i = 0; i < 40; i += 1) { const { at } = await spot(page); far = Math.max(far, at); if (found === null && at < held.at / 2) found = i * 0.3; await page.waitForTimeout(300); }
      check('처음부터 다시 읽어도 뒤로 안 튐', far <= held.at + 4, { held: held.at, far });
      check('처음부터 다시 읽는 곳을 찾음', found !== null && found < 7, found);
      await page.context().close();
    }
    {
      const page = await open(browser);
      await desk(page, { way: 'voice' });
      await page.click('#run');
      await page.waitForTimeout(8000);
      check('아무 소리도 없으면 마이크를 보라고 함', /안 들려요/.test(await page.textContent('#state')), await page.textContent('#state'));
      await page.context().close();
    }
    await maker.context().close();
  },
  async pace(browser) {
    const page = await open(browser);
    await desk(page, { way: 'pace' });
    check('마이크를 안 켬', await page.evaluate(() => window.asked.length === 0));
    const first = await spot(page);
    await page.waitForTimeout(800);
    check('시작 전에는 안 움직임', (await spot(page)).top === first.top);
    await page.keyboard.press(' ');
    await page.waitForTimeout(6000);
    const later = await spot(page);
    check('저절로 올라감', later.top > first.top + 20 && later.at >= 4 && later.at <= 14, later);
    check('올라가는 동안에도 빠르기 단추', await page.isVisible('#slower') && await page.isVisible('#faster') && !(await page.isVisible('#sizeUp')));
    await page.click('#faster');
    check('올라가면서 빠르기 바꿈', await page.isEnabled('#slower') && /끝내기|멈추기/.test(await page.textContent('#run')));
    await page.mouse.move(600, 400);
    await page.mouse.wheel(0, -2000);
    await page.waitForTimeout(900);
    const back = await spot(page);
    check('올라가는 동안 바퀴로 되감음', back.at < later.at - 3, { later, back });
    await page.waitForTimeout(3000);
    check('되감은 데서 이어 감', (await spot(page)).at > back.at, back);
    await page.click('#stage', { position: { x: 5, y: 5 } });
    await page.keyboard.press(' ');
    await page.waitForTimeout(400);
    const held = await spot(page);
    await page.waitForTimeout(1200);
    check('멈추면 그대로', Math.abs((await spot(page)).top - held.top) < 2);
    const pace = await page.textContent('#pace');
    await page.click('#faster');
    check('빠르기 바꾸기', await page.textContent('#pace') !== pace, pace);
    await page.click('#run');
    await page.click('#sheet span:nth-child(3)').catch(() => {});
    await page.evaluate(() => { const all = [...document.querySelectorAll('#sheet span')]; all.at(-2).click(); });
    await finished(page);
    check('끝까지 가면 끝내기 단추로 끝남', await page.isVisible('#end'));
    await page.click('#retry');
    await page.waitForSelector('#desk:not([hidden])');
    check('다시 읽기는 처음부터', (await spot(page)).at <= 4, await spot(page));
    await page.context().close();
  },
  async hand(browser) {
    const page = await open(browser);
    await desk(page, { way: 'hand' });
    const first = await spot(page);
    await page.keyboard.press('PageDown');
    await page.waitForTimeout(900);
    const second = await spot(page);
    check('리모컨으로 넘김', second.top > first.top + 60, [first, second]);
    await page.keyboard.press('PageUp');
    await page.waitForTimeout(900);
    check('도로 올라감', (await spot(page)).top < second.top - 60);
    await page.mouse.move(600, 400);
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(1000);
    const third = await spot(page);
    check('바퀴로 민 자리에 머무름', third.top > 300, third);
    check('읽은 데까지 흐려짐', third.at > first.at + 5, third);
    await page.keyboard.press('Escape');
    check('나가기 자판', await page.isVisible('#start'));
    await page.context().close();
  },
  async film(browser) {
    for (const way of ['pace', 'hand', 'voice']) {
      const page = await open(browser);
      await desk(page, { way, film: true });
      check(`${way} 찍기: 카메라가 보임`, await page.isVisible('#me'));
      check(`${way} 찍기: 단추`, await page.textContent('#run') === '촬영 시작');
      if (way === 'pace') await page.screenshot({ path: path.join(dir, 'film.png') });
      await page.click('#run');
      await page.waitForTimeout(600);
      check(`${way} 찍기: 셋을 셈`, await page.isVisible('#count'));
      await page.waitForFunction(() => document.querySelector('#desk').classList.contains('is-running'), null, { timeout: 60000 });
      check(`${way} 찍기: 녹화 중 표시와 나가기`, await page.isVisible('#rec') && await page.isVisible('#home'));
      await page.waitForTimeout(4000);
      await page.click({ pace: '#home', hand: '#run', voice: '#run' }[way]); // 나가기를 눌러도 영상은 남음
      await page.waitForSelector('#done[open]', { timeout: 120000 });
      const [file] = await Promise.all([page.waitForEvent('download'), page.click('#doneSave')]);
      const to = path.join(dir, `${way}-${file.suggestedFilename()}`);
      await file.saveAs(to);
      if (way === 'voice') check('말 없이 찍으면 0초라고 안 함', /재지 못했어요/.test(await page.textContent('#endSay')), await page.textContent('#endSay'));
      const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', to]));
      check(`${way} 찍기: MP4 와 길이`, /\.mp4$/.test(to) && info.streams.map((s) => s.codec_name).sort().join() === 'aac,h264' && Math.abs(info.format.duration - 4.2) < 1.5, { to, streams: info.streams.map((s) => s.codec_name), 길이: info.format.duration });
      await page.context().close();
    }
  },
  /** 말하며 찍기: 첫말 앞과 끝말 뒤를 덜어 냄 */
  async trim(browser) {
    const maker = await open(browser);
    const line = '안녕하세요 여러분. 오늘은 커피 내리는 법을 알려 드리겠습니다.';
    const spoken = await speech(maker, '찍을말', [4, line, 8], { voice: 'F1' });
    const words = spoken[0].to - spoken[0].from;
    await maker.context().close(); // 목소리 부품이 메모리를 많이 씀
    for (const [name, script, least, most] of [['그냥', line, words + 1, words + 3], ['몸짓', `(손 흔들며) ${line} (고개 숙임)`, words + 6, words + 10]]) {
      const page = await open(browser);
      await desk(page, { way: 'voice', film: true, script });
      await page.click('#run');
      await page.waitForFunction(() => document.querySelector('#desk').classList.contains('is-running'), null, { timeout: 300000 });
      await page.evaluate(() => window.speak('찍을말'));
      await page.waitForSelector('#done[open]', { timeout: 120000 });
      const [file] = await Promise.all([page.waitForEvent('download'), page.click('#doneSave')]);
      const to = path.join(dir, `${name}-말.mp4`);
      await file.saveAs(to);
      check(`${name}: 말만 남김 (말 ${words.toFixed(1)}초)`, lengthOf(to) >= least && lengthOf(to) <= most, lengthOf(to));
      await page.context().close();
    }
  },
  /** 찍히는 모양, 저절로 끝나기, 저장 안 한 영상 */
  async shape(browser) {
    for (const [name, screen, isTall, want] of [['컴퓨터 가로', PC, false, 16 / 9], ['컴퓨터 세로', PC, true, 9 / 16], ['폰', PHONE, false, 9 / 16], ['눕힌 폰', { ...PHONE, viewport: { width: 740, height: 360 } }, false, 16 / 9]]) {
      const page = await open(browser, screen);
      await desk(page, { way: 'pace', film: true, script: '(손 흔들며)\n짧은 대본을 읽습니다.' });
      if (isTall) await page.click('#tall');
      const seen = await page.$eval('#me', (el) => { const box = el.getBoundingClientRect(); return { ratio: box.width / box.height, isIn: box.width <= innerWidth + 1 && box.height <= innerHeight + 1 }; });
      check(`${name}: 보이는 모양`, Math.abs(seen.ratio / want - 1) < 0.02 && seen.isIn, seen);
      check(`${name}: 첫머리의 읽지 않는 글이 보임`, await page.$eval('#sheet .is-aside', (el) => el.getBoundingClientRect().top >= document.querySelector('#stage').getBoundingClientRect().top));
      await page.screenshot({ path: path.join(dir, `${name}-찍기.png`) });
      await page.click('#run');
      await page.waitForSelector('#done[open]', { timeout: 120000 }); // 다 올라가면 저절로 끝남
      const [file] = await Promise.all([page.waitForEvent('download'), page.click('#doneSave')]);
      const to = path.join(dir, `${name}.mp4`);
      await file.saveAs(to);
      check(`${name}: 기다린 끝은 덜어 냄`, lengthOf(to) < 11 / (300 / 60) + 2.2, lengthOf(to)); // 읽는 데 2초 남짓 + 1초
      check(`${name}: 저장한 모양`, Math.abs(shapeOf(to) / want - 1) < 0.02, shapeOf(to));
      await page.click('#doneClose');
      await page.click('#retry');
      check(`${name}: 저장했으면 바로 다시`, await page.waitForSelector('#desk:not([hidden])', { timeout: 20000 }).then(() => true, () => false));
      await page.click('#run');
      await page.waitForSelector('#done[open]', { timeout: 120000 });
      await page.click('#doneClose');
      await page.click('#retry');
      check(`${name}: 저장 안 했으면 물어봄`, /저장하지 않았/.test(await page.textContent('#askTitle')) && await page.isVisible('#askGo'));
      await page.click('#askGo');
      check(`${name}: 지우고 계속`, await page.waitForSelector('#desk:not([hidden])', { timeout: 20000 }).then(() => true, () => false));
      await page.context().close();
    }
  },
  /** 다 읽은 뒤의 말 */
  async result(browser) {
    const page = await open(browser);
    const script = '이것은 빠르기를 재려고 적은 글입니다. '.repeat(3);
    await desk(page, { way: 'pace', script });
    await page.click('#run');
    await page.waitForTimeout(6000);
    await page.click('#run');
    check('멈추면 처음부터 단추', await page.isVisible('#top'));
    await page.click('#again');
    check('읽다 만 것', /대본의 \d+%까지 읽었어요.*끝까지 읽으면/.test(await page.textContent('#endSay')), await page.textContent('#endSay'));
    await page.click('#retry');
    await page.click('#run');
    await page.waitForTimeout(1500);
    await page.click('#run');
    await page.click('#top');
    check('처음부터', await page.textContent('#clock') === '0:00' && (await spot(page)).top === 0);
    for (const again of [false, true]) {
      await page.click('#run');
      await finished(page);
      check(again ? '지난번 기록' : '첫 기록', /지난번/.test(await page.textContent('#endSay')) === again && !/까지 읽었어요/.test(await page.textContent('#endSay')), await page.textContent('#endSay'));
      if (!again) await page.click('#retry');
    }
    await page.context().close();
  },
  async look(browser) {
    const page = await open(browser);
    await desk(page, { way: 'pace' });
    const size = () => page.$eval('#sheet', (el) => parseFloat(getComputedStyle(el).fontSize));
    const was = await size();
    await page.click('#sizeUp');
    check('글자 크게', await size() > was);
    for (let i = 0; i < 12 && await page.isEnabled('#sizeUp'); i += 1) await page.click('#sizeUp');
    check('가장 크게도 옆으로 안 넘침', await page.$eval('#stage', (el) => el.scrollWidth <= el.clientWidth + 1));
    await page.screenshot({ path: path.join(dir, 'biggest.png') });
    for (let i = 0; i < 12 && await page.isEnabled('#sizeDown'); i += 1) await page.click('#sizeDown');
    check('가장 작게', await size() === 24, await size());
    await page.click('#flip');
    check('좌우 뒤집기', /matrix\(-1/.test(await page.$eval('#stage', (el) => getComputedStyle(el).transform)));
    await page.click('#home');
    await page.reload();
    await page.waitForSelector('.pt.is-ready');
    check('고른 방법을 기억함', await page.getAttribute('[data-way=pace]', 'aria-pressed') === 'true');
    await desk(page, { way: 'pace', script: '짧은 대본 하나입니다.' });
    check('크기와 뒤집기를 기억함', await size() === 24 && await page.getAttribute('#flip', 'aria-pressed') === 'true');
    await page.context().close();
  },
  async keep(browser) {
    const page = await open(browser);
    await page.fill('#script', '첫 번째 대본입니다.\n둘째 줄입니다.');
    await page.click('#fresh');
    await page.fill('#script', '(인사) 두 번째 대본입니다.');
    await page.press('#script', 'Tab');
    await page.reload();
    await page.waitForSelector('.pt.is-ready');
    const names = () => page.$$eval('#mineList b', (all) => all.map((b) => b.textContent));
    check('새로고침해도 적던 대본이 그대로', (await page.inputValue('#script')) === '(인사) 두 번째 대본입니다.' && (await names()).join('|') === '첫 번째 대본입니다.', await names());
    check('새로고침 뒤 도구가 보임', await page.$eval('#script', (el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; }));
    await page.click('#mineList li button');
    check('두 대본이 남음', (await names()).join('|') === '두 번째 대본입니다.', await names());
    check('눌러서 다시 엶', (await page.inputValue('#script')).startsWith('첫 번째 대본입니다.\n둘째'));
    await page.click('#mineList li button:nth-child(2)');
    check('지움', !(await page.isVisible('#mine')) || (await names()).length === 0, await names());
    await page.click('#toast button');
    check('되돌림', (await names()).length === 1, await names());
    await page.context().close();
  },
  async files(browser) {
    const page = await open(browser);
    writeFileSync(path.join(dir, '메모.txt'), '메모장 대본입니다.\n두 번째 줄도 있습니다.');
    writeFileSync(path.join(dir, '옛글.txt'), Buffer.from('b0a1b3aab4d92e', 'hex')); // CP949 '가나다.'
    writeFileSync(path.join(dir, '빈.txt'), '');
    writeFileSync(path.join(dir, '이상한.docx'), Buffer.from('504b0304deadbeef', 'hex'));
    writeFileSync(path.join(dir, '글.md'), '# 제목\n\n**굵은** 글\n\n| 가 | 나 |\n|---|---|\n| 1 | 2 |\n');
    const put = async (name) => { const chooser = page.waitForEvent('filechooser'); await page.click('#openFile'); await (await chooser).setFiles(path.join(dir, name)); await page.waitForTimeout(1500); };
    await put('메모.txt');
    check('글 파일', (await page.inputValue('#script')).includes('두 번째 줄'), await page.inputValue('#script'));
    await put('옛글.txt');
    check('옛 메모장 글', (await page.inputValue('#script')).trim() === '가나다.', await page.inputValue('#script'));
    await put('글.md');
    check('표시 기호는 뺌', !/[#*|]/.test(await page.inputValue('#script')), await page.inputValue('#script'));
    for (const name of ['빈.txt', '이상한.docx']) { await put(name); check(`${name}: 까닭을 알림`, /[가-힣]/.test(await toastText(page)), await toastText(page)); }
    await page.fill('#script', '(안 읽는 글만)');
    await page.click('#go');
    check('읽을 글이 없으면 알림', /괄호 밖/.test(await page.textContent('#why')) && await page.$eval('#why', (el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), await page.textContent('#why'));
    await page.fill('#script', '😀 !!! ???');
    await page.click('#go');
    check('기호뿐이면 다른 말로 알림', /읽을 글이 없어요/.test(await page.textContent('#why')), await page.textContent('#why'));
    await page.fill('#script', '다시 적은 글입니다.');
    check('다시 적으면 알림이 사라짐', !(await page.isVisible('#why')));
    // 드문 대본: 아주 긴 것, 영어, 숫자, 한 낱말, 띄어 쓰지 않은 것, 그림 글자
    for (const [name, text] of Object.entries({ 긴것: '오늘은 날씨가 참 좋습니다. '.repeat(1500), 영어: 'Hello everyone. Welcome to my channel.', 숫자: '2026년 12월 31일 오후 3시 30분, 010-1234-5678', 한낱말: '안녕', 안띄움: '가나다라마바사'.repeat(60), 그림글자: '😀 안녕하세요 🎉🎉 반갑습니다', 꺾쇠: '<b>굵게</b> 1 < 2 & 3', 빈줄: '\n\n\n첫 줄\n\n\n\n둘째 줄\n\n' })) {
      await desk(page, { way: 'pace', script: text });
      await page.keyboard.press(' ');
      await page.waitForTimeout(700);
      const seen = await page.$eval('#stage', (el) => ({ wide: el.scrollWidth <= el.clientWidth + 1, text: el.textContent.trim().length }));
      check(`대본 ${name}`, seen.wide && (seen.text > 0), seen);
      if (await page.isVisible('#desk')) { await page.keyboard.press('Escape'); } else await page.click('#edit');
      await page.waitForSelector('#start:not([hidden])');
    }
    await page.context().close();
  },
  async phone(browser) {
    for (const [name, look] of Object.entries({ 폰: PHONE, '작은 폰': { ...PHONE, viewport: { width: 320, height: 568 } }, '눕힌 폰': { ...PHONE, viewport: { width: 740, height: 360 } } })) {
      const page = await open(browser, look);
      check(`${name} 첫 화면 넘침 없음`, !(await spills(page, '#start')).length, await spills(page, '#start'));
      await page.screenshot({ path: path.join(dir, `${name}-first.png`) });
      await page.click('#sample');
      check(`${name} 안내 글이 잘 보임`, !(await faint(page, '#start')).length, await faint(page, '#start'));
      for (const [way, film] of [['pace', false], ['hand', true]]) {
        await desk(page, { way, film });
        const say = await page.$eval('#state', (el) => { const was = el.textContent; el.textContent = '목소리가 안 들려요. 마이크가 켜져 있는지 보세요'; document.querySelector('#rec').hidden = false; const high = el.getBoundingClientRect().height; el.textContent = was; document.querySelector('#rec').hidden = true; return high; });
        check(`${name} ${way} 긴 안내도 두 줄 안쪽`, say < 45, say);
        check(`${name} ${way} 넘침 없음`, !(await spills(page, '#desk')).length, await spills(page, '#desk'));
        const tall = await page.$eval('#stage', (el) => el.clientHeight);
        check(`${name} ${way} 대본이 보이는 높이 ${tall}`, tall >= (look.viewport.height < 400 ? 110 : 230));
        await page.screenshot({ path: path.join(dir, `${name}-${way}.png`) });
        for (let i = 0; i < 12 && await page.isEnabled('#sizeUp'); i += 1) await page.click('#sizeUp');
        check(`${name} ${way} 가장 크게 해도 낱말이 안 끊김`, !(await broken(page)).length, await broken(page));
        const cut = await page.evaluate(async () => { // 읽는 낱말의 윗부분이 잘리는지: 낱말마다 옮겨 가며 봄
          const [stage, all] = [document.querySelector('#stage'), [...document.querySelectorAll('#sheet span:not(.is-aside)')]];
          const bad = [];
          for (const [i, el] of all.entries()) { el.click(); await new Promise((ok) => { setTimeout(ok, 30); }); if (el.getBoundingClientRect().top + 4 < stage.getBoundingClientRect().top) bad.push(`${i} ${el.textContent}`); }
          return bad;
        });
        check(`${name} ${way} 읽는 줄이 위에서 안 잘림`, !cut.length, cut);
        await page.screenshot({ path: path.join(dir, `${name}-${way}-크게.png`) });
        await page.click('#home');
      }
      await page.context().close();
    }
  },
  async trouble(browser) {
    for (const [name, find] of [['NotAllowedError', /막혀/], ['NotReadableError', /다른 프로그램/], ['NotFoundError', /찾지 못/]]) {
      const page = await open(browser);
      await page.evaluate((n) => { window.refuse = n; }, name);
      await page.click('#sample');
      await page.click('#go');
      await page.waitForSelector('#why:not([hidden])');
      check(`마이크 ${name}`, find.test(await page.textContent('#why')), await page.textContent('#why'));
      await page.context().close();
    }
    const page = await open(browser);
    await desk(page, { way: 'voice' });
    await page.click('#run');
    await page.waitForTimeout(9000);
    check('목소리가 안 들리면 알림', /안 들려요/.test(await page.textContent('#state')), await page.textContent('#state'));
    await page.click('#run');
    await page.click('#again');
    check('바로 끝내도 됨', await page.isVisible('#end'));
    await page.context().close();
  },
  /** 브라우저의 진짜 마이크·카메라 길 (가짜 장치) */
  async real() {
    const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
    const page = await open(browser, PC, null);
    await desk(page, { way: 'voice', film: true });
    await page.waitForTimeout(500);
    check('진짜 카메라 길', await page.$eval('#me', (el) => el.videoWidth > 0));
    await page.click('#run');
    await page.waitForFunction(() => document.querySelector('#desk').classList.contains('is-running'), null, { timeout: 60000 });
    await page.waitForTimeout(3000);
    check('소리 크기가 보임', await page.$eval('#level', (el) => parseFloat(el.style.width) > 0));
    await page.click('#run');
    await page.waitForSelector('#done[open]', { timeout: 120000 });
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#doneSave')]);
    await file.saveAs(path.join(dir, '진짜길.mp4'));
    const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path.join(dir, '진짜길.mp4')]));
    check('영상이 만들어짐', info.streams.map((s) => s.codec_name).sort().join() === 'aac,h264' && Math.abs(info.format.duration - 3) < 1.2, { streams: info.streams.map((s) => s.codec_name), 길이: info.format.duration });
    await browser.close();
  },
};

(async () => {
  const browser = await chromium.launch();
  for (const name of only ? only.split(',') : Object.keys(parts)) { console.log('—', name); await parts[name](browser); }
  await browser.close();
  console.log(bad ? `나쁨 ${bad}` : '모두 좋음');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
