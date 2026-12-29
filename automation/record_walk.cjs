// 화면 녹화 도구 전체 조합 시험: 담을 것 3 × 컴퓨터 소리 × 화질 × 브라우저 갈래(합치기·기본 녹화기) + 멈춤·버리기·공유 중지·자르기·지난 녹화·막힌 권한
//   LC_ALL=C.UTF-8 node automation/record_walk.cjs <주소> [결과 폴더]   (가짜 화면·마이크·카메라를 씀. ffprobe 가 있어야 함)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');

const url = process.argv[2] ?? 'http://127.0.0.1:8899/screen-recorder/';
const out = process.argv[3] ?? fs.mkdtempSync(path.join(os.tmpdir(), 'rec-'));
fs.mkdirSync(out, { recursive: true });
let bad = 0;
const check = (ok, what, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', what, more); };
/** 파일 속: 길이, 그림·소리 흐름, 그림 장수, 소리 크기 */
function probe(file) {
  const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', file]));
  const v = j.streams.find((s) => s.codec_type === 'video');
  const a = j.streams.find((s) => s.codec_type === 'audio');
  const errors = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'null', '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return { seconds: Number(j.format.duration), type: j.format.format_name, v: v && { codec: v.codec_name, w: v.width, h: v.height, frames: Number(v.nb_read_frames), seconds: Number(v.duration) }, a: a && { codec: a.codec_name, seconds: Number(a.duration), start: Number(a.start_time) }, errors };
}

/** 첫 장면의 얼굴 테두리(흰 동그라미 꼭대기)가 있는지 */
function faceAtStart(file) {
  const { v } = probe(file);
  const r = Math.round(Math.min(v.w, v.h) * 0.13);
  const [x, y] = [Math.round(v.w - r * 1.25), Math.round(v.h - r * 2.25)];
  const dot = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', `format=rgb24,crop=1:1:${x}:${y}:exact=1`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  return [...dot].every((n) => n > 200);
}

(async () => {
  const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' }, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const open = async ({ surface = 'browser', plain = false, webm = false, mute = false, ua = '', touches = 0, view = { width: 1280, height: 800 }, before = '' } = {}) => {
    const context = await browser.newContext({ viewport: view, acceptDownloads: true, locale: 'ko-KR', ...(ua ? { userAgent: ua } : {}), ...(view.width < 500 ? { isMobile: true, hasTouch: true } : {}) });
    const page = await context.newPage();
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    page.on('request', (r) => { if (!/^(blob|data):/.test(r.url()) && new URL(r.url()).host !== new URL(url).host && !/google|gstatic/.test(r.url())) page.errors.push(`바깥 주소: ${r.url()}`); });
    await page.addInitScript(({ plain: p, webm: w, surface: s, mute: q }) => {
      const settings = MediaStreamTrack.prototype.getSettings; MediaStreamTrack.prototype.getSettings = function () { const got = settings.call(this); return got.displaySurface ? { ...got, displaySurface: s } : got; };
      if (p) delete window.MediaStreamTrackProcessor;
      if (w) { const can = MediaRecorder.isTypeSupported.bind(MediaRecorder); MediaRecorder.isTypeSupported = (t) => !/mp4/.test(t) && can(t); }
      const m = navigator.mediaDevices; if (!m?.getDisplayMedia) return;
      const ask = m.getDisplayMedia.bind(m); m.getDisplayMedia = async (o) => { window.asked = o; window.shared = await ask(o); if (q) window.shared.getAudioTracks().forEach((t) => window.shared.removeTrack(t)); return window.shared; };
    }, { plain, webm, surface, mute });
    if (touches) await page.addInitScript((n) => Object.defineProperty(navigator, 'maxTouchPoints', { get: () => n }), touches);
    if (before) await page.addInitScript(before);
    await page.goto(url);
    await page.waitForSelector('.pt.is-ready');
    return page;
  };
  const $ = (page, id) => page.locator(`#${id}`);
  const wait = (page, ms) => page.waitForTimeout(ms);
  const toast = (page) => page.evaluate(() => (document.getElementById('toast').hidden ? '' : document.getElementById('toast').textContent));
  const saveIt = async (page, name) => { const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), $(page, 'save').click()]); const to = `${out}/${name}${path.extname(file.suggestedFilename())}`; await file.saveAs(to); await $(page, 'doneClose').click(); return { to, name: file.suggestedFilename() }; };
  const fits = async (page, what) => { const r = await page.evaluate(() => { const small = []; const cut = []; for (const b of document.querySelectorAll('.pt button,.pt select')) { if (!b.offsetParent) continue; const q = b.getBoundingClientRect(); if (q.width < 34 || q.height < 40) small.push(b.textContent); if (q.right > innerWidth + 1 || q.left < -1) cut.push(b.textContent); } return { small, cut, over: document.documentElement.scrollWidth - innerWidth }; }); check(!r.small.length && !r.cut.length && r.over <= 1, `${what}: 넘침·작은 단추 없음`, JSON.stringify(r)); };

  /* 담을 것 × 컴퓨터 소리 × 화질 × 갈래 */
  for (const way of [{}, { plain: true }, { plain: true, webm: true }]) for (const job of ['screen', 'voice', 'face']) for (const sound of [true, false]) for (const side of ['1920', '1280']) {
    if (way.plain && side === '1280') continue;
    const what = `${way.webm ? '기본(webm)' : way.plain ? '기본' : '합침'} ${job} 소리${sound ? '○' : '×'} ${side}`;
    const page = await open(way);
    await page.evaluate(() => { document.getElementById('more').open = true; });
    await $(page, 'sound').setChecked(sound); await $(page, 'side').selectOption(side);
    await page.click(`[data-job=${job}]`);
    await page.waitForSelector('#live:not([hidden])', { timeout: 15000 });
    await wait(page, 2200);
    const shown = await page.evaluate(() => ({ title: document.title, focus: document.activeElement.id, heard: !document.getElementById('heard').hidden, ear: !document.getElementById('ear').hidden, where: !document.getElementById('where').hidden, warn: document.getElementById('warn').textContent, view: (() => { const c = document.getElementById('view'); if (c.hidden) return 'hidden'; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; return new Set(d).size > 3; })() }));
    if (job === 'face' && !way.plain) { for (const c of ['left', 'none', 'right']) { await page.click(`[data-corner=${c}]`); await wait(page, 300); } await page.screenshot({ path: `${out}/live.png` }); }
    if (job === 'voice') await fits(page, what);
    const secs = await $(page, 'clock').textContent();
    await $(page, 'finish').click();
    await page.waitForSelector('#cut:not([hidden])', { timeout: 30000 });
    await wait(page, 500);
    const { to, name } = await saveIt(page, what.replace(/[()○× ]/g, '-'));
    const p = probe(to);
    const wantSound = job !== 'screen' || (sound && await page.evaluate(() => window.shared.getAudioTracks().length > 0));
    const ok = p.v && (way.webm ? /webm/.test(p.type) : /mp4/.test(p.type) && (way.plain || p.v.codec === 'h264')) && p.v.frames >= 20 && Boolean(p.a) === wantSound && p.seconds > 2 && p.seconds < 6 && !p.errors && (!p.a || !p.a.seconds || Math.abs(p.a.seconds - p.seconds) < 0.4) && (side === '1920' || p.v.w <= 1280);
    check(ok, what, JSON.stringify({ ...p, 시계: secs, name }));
    if (job === 'face' && !way.plain) check(faceAtStart(to), `${what}: 첫 장면부터 얼굴이 있음`);
    check(shown.focus === 'finish' && shown.heard === await page.evaluate(() => window.shared.getAudioTracks().length > 0) && shown.ear === (job !== 'screen') && shown.where === (job === 'face' && !way.plain) && /녹화 중/.test(shown.title) && (way.plain ? shown.view === 'hidden' : shown.view === true) && (!(job === 'face' && way.plain) || /얼굴을 못 담/.test(shown.warn)), `${what}: 화면 표시`, JSON.stringify(shown));
    check(!page.errors.length, `${what}: 오류 없음`, page.errors.join(' | ').slice(0, 300));
    await page.context().close();
  }

  /* 멈춤 → 이어서, 공유 중지, 자르기, 지난 녹화 */
  let page = await open();
  await fits(page, '첫 화면');
  await page.click('[data-job=voice]'); await page.waitForSelector('#live:not([hidden])'); await wait(page, 2000);
  await $(page, 'hold').click(); const held = await $(page, 'clock').textContent(); await wait(page, 2500); check(await $(page, 'clock').textContent() === held && await $(page, 'state').textContent() === '멈춤', '멈추면 시계도 멈춤');
  await $(page, 'hold').click(); await wait(page, 4000);
  await page.evaluate(() => { const [t] = window.shared.getVideoTracks(); t.stop(); t.dispatchEvent(new Event('ended')); });
  await page.waitForSelector('#cut:not([hidden])'); check(await page.evaluate(() => document.activeElement.id) === 'save', '끝나면 초점이 저장하기에'); await wait(page, 700); await fits(page, '확인 화면');
  const whole = probe((await saveIt(page, 'held')).to);
  check(whole.seconds > 5.5 && whole.seconds < 7.6 && Math.abs(whole.a.seconds - whole.v.seconds) < 0.4, '멈춘 동안은 안 담기고, 공유 중지를 눌러도 저장됨', JSON.stringify(whole));
  await page.evaluate(() => { document.getElementById('player').currentTime = 1.5; }); await wait(page, 400); await $(page, 'from').click();
  await page.evaluate(() => { document.getElementById('player').currentTime = 4; }); await wait(page, 400); await $(page, 'to').click();
  check(/0:01\.5부터 0:04\.0까지/.test(await $(page, 'range').textContent()), '자를 곳 표시', await $(page, 'range').textContent());
  await page.screenshot({ path: `${out}/cut.png` });
  const part = probe((await saveIt(page, 'part')).to); check(/저장했어요/.test(await $(page, 'savedAt').textContent()) && await $(page, 'savedAt').isVisible(), '저장 창을 닫아도 어디 있는지 남음'); check(Math.abs(part.seconds - 2.5) < 0.15 && part.a && !part.errors, '고른 곳만 저장', JSON.stringify(part));
  await page.evaluate(() => { document.getElementById('player').currentTime = 0.2; }); await wait(page, 300); await $(page, 'to').click(); check(/시작보다 뒤쪽/.test(await toast(page)), '거꾸로 고르면 알려 줌', await toast(page));
  await $(page, 'all').click(); check(await $(page, 'all').isHidden(), '자르기 취소');
  await page.reload(); await page.waitForSelector('.pt.is-ready'); check(/지난번 녹화/.test(await $(page, 'keptName').textContent()) && await $(page, 'kept').isVisible(), '다시 열어도 지난 녹화가 있음', await $(page, 'keptName').textContent());
  await $(page, 'keptOpen').click(); await page.waitForSelector('#cut:not([hidden])'); await wait(page, 500); const again = probe((await saveIt(page, 'again')).to); check(Math.abs(again.seconds - whole.seconds) < 0.1, '지난 녹화 저장');
  await $(page, 'again').click(); await $(page, 'keptDrop').click(); await $(page, 'askGo').click(); await wait(page, 300); check(await $(page, 'kept').isHidden(), '지난 녹화 지우기');
  /* 전체 화면이면 미리보기를 끔 (거울처럼 끝없이 겹침) */
  { const full = await open({ surface: 'monitor' }); await full.click('[data-job=screen]'); await full.waitForSelector('#live:not([hidden])'); await wait(full, 500); check(await $(full, 'view').isHidden(), '전체 화면이면 미리보기를 끔'); await full.context().close(); }
  { const full = await open({ surface: 'monitor' }); await full.click('[data-job=face]'); await full.waitForSelector('#live:not([hidden])'); await wait(full, 500); check((await $(full, 'view').boundingBox())?.width <= 361, '전체 화면 + 얼굴: 얼굴 자리를 보게 작게'); await full.context().close(); }
  /* 소리가 안 담길 때: 창이면 다른 것을 고르라고, 아니면 소리를 켜라고. 다시 고르기는 짧으면 바로, 길면 물어봄 */
  for (const [surface, want] of [['window', /'창' 말고/], ['browser', /'오디오도 공유'를 켠/], ['monitor', /'오디오도 공유'를 켠/]]) {
    const quiet = await open({ surface, mute: true }); await quiet.click('[data-job=screen]'); await quiet.waitForSelector('#live:not([hidden])'); await wait(quiet, 400);
    check(want.test(await $(quiet, 'warnText').textContent()) && await $(quiet, 'repick').isVisible() && await $(quiet, 'heard').isHidden(), `${surface}: 소리가 안 담긴다고 알려 줌`, await $(quiet, 'warnText').textContent());
    await quiet.screenshot({ path: `${out}/quiet-${surface}.png` });
    const before = await quiet.evaluateHandle(() => window.shared);
    await $(quiet, 'repick').click(); await quiet.waitForFunction((old) => window.shared !== old && !document.getElementById('live').hidden, before); await wait(quiet, 600);
    check(await before.evaluate((s) => s.getTracks().every((t) => t.readyState === 'ended')), `${surface}: 다시 고르면 앞의 공유는 끝남`);
    if (surface === 'window') { await wait(quiet, 20500); await $(quiet, 'repick').click(); check(await $(quiet, 'ask').isVisible(), '오래 찍었으면 버려도 되는지 물어봄'); await $(quiet, 'askCancel').click(); check(await $(quiet, 'live').isVisible(), '취소하면 계속 녹화'); }
    await quiet.context().close();
  }
  { const off = await open({ mute: true }); await off.evaluate(() => { document.getElementById('more').open = true; }); await $(off, 'sound').uncheck(); await off.click('[data-job=screen]'); await off.waitForSelector('#live:not([hidden])'); check(await $(off, 'warn').isHidden(), '소리를 껐으면 소리 안내 없음'); await off.context().close(); }
  /* 휴대폰: 단추가 있는 척하는 안드로이드·아이패드도 가름 */
  for (const [name, ua, touches] of [['갤럭시', 'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'], ['아이폰', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'], ['아이패드', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15', 5]]) { const hand = await open({ ua, touches, view: { width: 390, height: 700 } }); check(await $(hand, 'noway').isVisible() && await $(hand, 'jobs').isHidden() && await $(hand, 'askJob').isHidden(), `${name}: 휴대폰 방법을 알려 줌`); await fits(hand, name); await hand.context().close(); }
  /* 버리기 */
  await page.click('[data-job=screen]'); await page.waitForSelector('#live:not([hidden])'); await wait(page, 800); await $(page, 'throw').click(); await $(page, 'askCancel').click(); check(await $(page, 'live').isVisible(), '버리기를 취소하면 계속'); await $(page, 'throw').click(); await $(page, 'askGo').click(); await wait(page, 500); check(/버렸어요/.test(await toast(page)), '버렸다고 알려 줌', await toast(page));
  check(await $(page, 'start').isVisible() && await $(page, 'kept').isHidden() && !/녹화 중/.test(await page.title()) && await page.evaluate(() => window.shared.getTracks().every((t) => t.readyState === 'ended')), '버리면 화면 공유도 끝남');
  /* 바로 끝내기 */
  await page.click('[data-job=face]'); await page.waitForSelector('#live:not([hidden])'); await $(page, 'finish').click(); await wait(page, 2500); check(await $(page, 'cut').isVisible() || /다시 해 주세요/.test(await toast(page)), '켜자마자 끝내도 멈추지 않음', await toast(page));
  check(!page.errors.length, '오류 없음', page.errors.join(' | ').slice(0, 300)); await page.context().close();

  /* 막힌 것들 */
  const block = (name, who, message = '') => `navigator.mediaDevices.${who} = async () => { throw Object.assign(new DOMException(${JSON.stringify(message)}, '${name}')); }`;
  for (const [what, before, job, want] of [
    ['화면 고르기를 취소', block('NotAllowedError', 'getDisplayMedia', 'Permission denied'), 'voice', /고르지 않았어요/],
    ['맥이 화면 녹화를 막음', block('NotAllowedError', 'getDisplayMedia', 'Permission denied by system'), 'screen', /시스템 설정/],
    ['마이크 막힘', block('NotAllowedError', 'getUserMedia'), 'voice', /마이크가 막혀/],
    ['카메라 없음', block('NotFoundError', 'getUserMedia'), 'face', /마이크나 카메라를 찾지/],
    ['다른 프로그램이 씀', block('NotReadableError', 'getUserMedia'), 'face', /화상 회의/],
  ]) { page = await open({ before }); await page.click(`[data-job=${job}]`); await wait(page, 600); check(want.test(await toast(page)) && await $(page, 'start').isVisible(), what, await toast(page)); await page.context().close(); }
  page = await open({ before: 'const real = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices); let n = 0; navigator.mediaDevices.getDisplayMedia = async (o) => { n += 1; if (n === 1) throw new DOMException("x", "InvalidStateError"); return real(o); }' });
  await page.click('[data-job=voice]'); await page.waitForSelector('#ask[open]'); await $(page, 'askGo').click(); await page.waitForSelector('#live:not([hidden])', { timeout: 10000 }); check(true, '늦게 허용하면 한 번 더 누르게 함'); await page.context().close();
  page = await open({ before: 'navigator.mediaDevices.getDisplayMedia = undefined', view: { width: 360, height: 640 } }); check(await $(page, 'noway').isVisible() && await $(page, 'jobs').isHidden(), '휴대폰에서는 휴대폰 방법을 알려 줌'); await fits(page, '휴대폰'); await page.screenshot({ path: `${out}/phone.png` }); await page.context().close();
  await browser.close();
  console.log(bad ? `나쁨 ${bad}개` : '모두 좋음', out);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('멈춤', e.message.slice(0, 600)); process.exit(1); });
