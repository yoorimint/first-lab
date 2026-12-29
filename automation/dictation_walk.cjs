// 녹음을 글로 도구를 실제 브라우저로 끝까지 눌러 봄: LC_ALL=C.UTF-8 node automation/dictation_walk.cjs <주소> [둘 폴더] [pc|phone|odd|mic]
// pc·phone: 예시 → 듣기 → 고치기 → 한꺼번에 바꾸기 → 복사 → 글·워드·자막 저장 → 다른 파일, 가로·세로 영상에 자막 (모양×크기×자리 전부)
// odd: 드문 파일마다 끝까지 되거나 까닭을 알려 주는지. mic: 가짜 마이크로 녹음. 하나라도 이상하면 '나쁨'과 종료코드 1. ffmpeg 가 있어야 함
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const [url, dir = path.join(os.tmpdir(), 'dictation-walk'), only] = process.argv.slice(2);
const SAMPLE = path.join(__dirname, '../wordpress/themes/first-lab/tools/dictation/images/sample.m4a');
const SCREENS = { pc: { viewport: { width: 1280, height: 800 } }, phone: devices['Galaxy S9+'] };
fs.mkdirSync(dir, { recursive: true });
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, more); };
const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);
const at = (name) => path.join(dir, name);
const film = (name, size, ...more) => { ff('-f', 'lavfi', '-i', `testsrc2=s=${size}:r=24`, '-i', SAMPLE, '-shortest', '-pix_fmt', 'yuv420p', ...more, at(name)); return at(name); };

async function open(browser, option, errors) {
  const page = await (await browser.newContext({ locale: 'ko-KR', permissions: ['clipboard-read', 'clipboard-write', 'microphone'], ...option })).newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  return page;
}
const isOver = () => (document.querySelector('#work').hidden ? !document.querySelector('#why').hidden : /다 적었|까지 적/.test(document.querySelector('#state').textContent));
const heard = (page) => page.waitForFunction(isOver, null, { timeout: 240000 });

/** 단추를 누르면 저절로 저장되는 파일 */
async function take(page, press) {
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 240000 }), press()]);
  const to = at(file.suggestedFilename());
  await file.saveAs(to);
  await page.waitForSelector('#done[open]');
  await page.keyboard.press('Escape');
  return to;
}
/** 저장하기 창에서 고르고 파일 받기 */
async function save(page, type, option) {
  await page.click('#save');
  await page.click(`#ask label:has(input[value=${type}])`);
  await option?.();
  return take(page, () => page.click('#askGo'));
}

async function walk(browser, name, option) {
  const errors = [];
  const page = await open(browser, option, errors);
  const shot = (step) => page.screenshot({ path: at(`${name}-${step}.png`) });
  check(`${name} 처음 받는 크기를 미리 알림`, (await page.innerText('#load')).includes('107MB'));
  await shot('1');
  const began = Date.now();
  await page.click('#trySample');
  await heard(page);
  const all = await page.innerText('#list');
  check(`${name} 예시 받아쓰기`, ['인테리어입니다.', '150만 원에서 200만 원', '1월 5일 오후 3시', '010-1234-5678'].every((t) => all.includes(t)), `${((Date.now() - began) / 1000).toFixed(1)}초`);
  await shot('2');
  await page.locator('#list button').nth(3).click();
  await page.waitForFunction(() => document.querySelector('#player').currentTime > 5);
  await page.waitForTimeout(400);
  check(`${name} 시각을 누르면 그때부터 들림`, await page.locator('#list li').nth(3).evaluate((li) => li.classList.contains('is-now')));
  await page.locator('#list button').nth(3).click();
  check(`${name} 다시 누르면 멈춤`, await page.$eval('#player', (p) => p.paused));
  const second = page.locator('#list p').nth(2);
  await second.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('고친 글 <b>하나</b> 인테리어 퍼스트 퍼스트');
  await page.keyboard.press('Enter');
  check(`${name} 엔터는 다음 줄로`, await page.locator('#list p').nth(3).evaluate((p) => p === document.activeElement));
  await page.click('#swap');
  await page.fill('#ask input[name=from]', '퍼스트');
  await page.fill('#ask input[name=to]', '첫 번째');
  await page.click('#askGo');
  check(`${name} 한꺼번에 바꾸기`, (await page.innerText('#toast')).includes('3곳') && (await second.innerText()).includes('첫 번째'));
  await page.click('#toast button').catch(() => {});
  check(`${name} 되돌리기`, (await second.innerText()).includes('퍼스트'));
  await page.click('#copy');
  check(`${name} 복사`, (await page.evaluate(() => navigator.clipboard.readText())).includes('고친 글 <b>하나</b>'));
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('막힘')); });
  await page.click('#copy');
  check(`${name} 복사가 막히면 글을 띄움`, (await page.inputValue('#doneText')).includes('고친 글 <b>하나</b>'));
  await page.keyboard.press('Escape');
  const txt = fs.readFileSync(await save(page, 'txt', async () => { await page.click('#ask label:has(input[name=times])'); await shot('3'); }), 'utf8');
  check(`${name} 글 저장`, txt.startsWith('\ufeff') && txt.includes('0:00') && txt.includes('<b>하나</b>'));
  const doc = execFileSync('unzip', ['-p', await save(page, 'docx'), 'word/document.xml'], { encoding: 'utf8' });
  check(`${name} 워드 저장`, doc.includes('&lt;b&gt;하나&lt;/b&gt;') && doc.includes('예시 메시지'));
  for (const letters of ['normal', 'short']) {
    const srt = fs.readFileSync(await save(page, 'srt', () => page.selectOption('#ask select[name=letters]', letters)), 'utf8');
    const times = [...srt.matchAll(/(\d\d):(\d\d):(\d\d),(\d{3})/g)].map(([, h, m, s, ms]) => h * 3600 + m * 60 + Number(s) + ms / 1000);
    check(`${name} 자막 ${letters}`, times.length > 10 && times.every((t, i) => !i || t >= times[i - 1]) && times.at(-1) <= 21, `${times.length / 2}장`);
  }
  await page.locator('#list p').last().fill('');
  page.once('dialog', (d) => d.dismiss());
  await page.click('#other');
  check(`${name} 저장 안 했으면 물어봄`, await page.isVisible('#work'));
  page.once('dialog', (d) => d.accept());
  await page.click('#other');
  check(`${name} 다른 파일`, await page.isVisible('#start') && !(await page.isVisible('#work')));

  await page.setInputFiles('#file', SAMPLE);
  await heard(page);
  await page.locator('#list p').first().fill('나갔다 와도 남을 글');
  await page.waitForTimeout(1500);
  await page.reload();
  await page.click('#last');
  const back = await page.waitForFunction(() => document.getElementById('list').innerText.includes('나갔다 와도 남을 글') && document.getElementById('player').readyState > 0, null, { timeout: 15000 }).catch(() => null);
  check(`${name} 나갔다 와도 이어서 고침`, Boolean(back));
  await page.click('#other');
  await page.click('#forget');
  await page.waitForFunction(() => document.getElementById('last').hidden);
  for (const [shape, size] of [['가로', '640x360'], ['세로', '360x640']]) {
    await page.setInputFiles('#file', film(`${shape}.mp4`, size, '-t', name === 'pc' ? '20' : '8'));
    await heard(page);
    await page.click('#save');
    await page.click('#askGo');
    await page.waitForSelector('#burn[open]');
    const pictures = new Set();
    for (const look of ['edge', 'yellow', 'band']) for (const big of ['0.8', '1', '1.3']) for (const place of ['low', 'middle', 'high']) {
      await page.selectOption('#burn [name=look]', look);
      await page.selectOption('#burn [name=size]', big);
      await page.selectOption('#burn [name=place]', place);
      pictures.add(await page.$eval('#burnView', (c) => c.toDataURL()));
    }
    check(`${name} ${shape} 영상 자막 모양이 모두 다르게 보임`, pictures.size === 27, `${pictures.size}가지`);
    for (const [k, v] of [['look', 'yellow'], ['size', '1'], ['place', 'low']]) await page.selectOption(`#burn [name=${k}]`, v);
    await shot(`4-${shape}`);
    const from = Date.now();
    const out = await take(page, () => page.click('#burn .pt-main'));
    const [w, h, sec] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height:format=duration', '-of', 'csv=p=0', out], { encoding: 'utf8' }).split(/[,\n]/).map(Number);
    const sound = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', out], { encoding: 'utf8' }).trim();
    ff('-ss', '1', '-i', out, '-frames:v', '1', at(`${name}-${shape}-자막.png`));
    check(`${name} ${shape} 영상에 자막 넣기`, `${w}x${h}` === size && sec > 7 && sound, `${((Date.now() - from) / 1000).toFixed(1)}초, ${sec}초짜리, 소리 ${sound}`);
    await page.click('#other');
  }
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(`${name} 옆으로 안 넘침`, wide <= 0, `${wide}`);
  check(`${name} 오류 없음`, !errors.length, errors.join(' / '));
}

/** 드문 파일. 글이 나오거나, 까닭을 우리말로 알려 주어야 함 */
async function odd(browser) {
  const errors = [];
  const page = await open(browser, SCREENS.pc, errors);
  page.on('dialog', (d) => d.accept());
  const audio = (name, ...more) => { ff('-i', SAMPLE, ...more, at(name)); return at(name); };
  const text = (name, body) => { fs.writeFileSync(at(name), body); return at(name); };
  ff('-f', 'lavfi', '-i', 'testsrc2=s=320x240:r=10:d=3', '-pix_fmt', 'yuv420p', at('소리없는.mp4'));
  const files = [
    ['글', audio('통화.mp3', '-b:a', '48k')], ['글', audio('전화음질.wav', '-ar', '8000')], ['글', audio('두귀.wav', '-ac', '2', '-ar', '48000')],
    ['글', audio('넓은소리.flac', '-ar', '96000')], ['글', audio('카톡.ogg', '-c:a', 'libopus', '-b:a', '24k')], ['글', audio('녹음.webm', '-c:a', 'libopus')],
    ['글', audio('날것.aac', '-c:a', 'aac')], ['글', audio('작은소리.m4a', '-af', 'volume=0.02')], ['글', audio('찢어진소리.mp3', '-af', 'volume=6')],
    ['글', film('아이폰.mov', '320x240', '-c:a', 'aac')], ['글', film('화면.webm', '320x240', '-c:v', 'libvpx', '-c:a', 'libvorbis')], ['글', film('녹화.mkv', '320x240', '-c:a', 'libmp3lame')],
    ['까닭', film('옛날.avi', '320x240', '-c:v', 'mpeg4')], ['까닭', text('옛전화.amr', `#!AMR\n${'<'.repeat(9000)}`)],
    ['까닭', at('소리없는.mp4')], ['까닭', text('빈파일.mp3', '')], ['까닭', text('글.mp3', '이건 소리가 아닙니다'.repeat(50))],
    ['까닭', audio('아주짧은.wav', '-t', '0.05')], ['까닭', (ff('-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono', '-t', '9', at('조용.wav')), at('조용.wav'))],
    ['까닭', (ff('-f', 'lavfi', '-i', 'anoisesrc=r=16000:a=0.1', '-t', '9', at('잡음.wav')), at('잡음.wav'))],
    ['까닭', (ff('-f', 'lavfi', '-i', 'sine=440:r=16000', '-t', '9', at('삐소리.wav')), at('삐소리.wav'))],
    ['앞만', text('잘린.m4a', fs.readFileSync(SAMPLE).subarray(0, 60000))],
  ];
  for (const [want, file] of files) {
    await page.setInputFiles('#file', file);
    await page.waitForFunction(() => document.querySelector('#why').hidden, null, { timeout: 5000 }).catch(() => {});
    await heard(page).catch(() => {});
    const why = await page.isVisible('#why') ? await page.innerText('#why') : '';
    const got = why ? '' : (await page.innerText('#list')).replace(/\s+/g, ' ');
    const okay = want === '앞만' ? got.includes('인테리어') && (await page.innerText('#state')).includes('8초 분량') : want === '글' ? got.includes('인테리어') && got.includes('200만 원') : /[가-힣]/.test(why) && !/[a-z]{4,}/.test(why);
    check(`${path.basename(file)} → ${want}`, okay, (why || got).slice(0, 90));
    if (!why) await page.click('#other');
  }
  check('드문 파일에서 오류 없음', !errors.length, errors.join(' / '));
}

async function mic() {
  ff('-i', SAMPLE, '-ar', '48000', at('마이크.wav'));
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${at('마이크.wav')}`] });
  const errors = [];
  const page = await open(browser, SCREENS.phone, errors);
  await page.click('#openMic');
  await page.waitForTimeout(1500);
  await page.click('#micCancel');
  check('녹음 취소', await page.isVisible('#start'));
  await page.click('#openMic');
  await page.waitForTimeout(9000);
  check('녹음 시간이 감', /0:0[89]/.test(await page.innerText('#micTime')), await page.innerText('#micTime'));
  await page.screenshot({ path: at('mic.png') });
  await page.click('#micDone');
  await heard(page);
  check('녹음한 말을 적음', (await page.innerText('#list')).length > 20, (await page.innerText('#list')).replace(/\s+/g, ' ').slice(0, 120));
  check('녹음에서 오류 없음', !errors.length, errors.join(' / '));
  await browser.close();
}

(async () => {
  const browser = await chromium.launch();
  for (const [name, option] of Object.entries(SCREENS)) if (!only || only === name) await walk(browser, name, option);
  if (!only || only === 'odd') await odd(browser);
  if (!only || only === 'mic') await mic();
  await browser.close();
  console.log(bad ? `나쁨 ${bad}` : '모두 좋음');
  process.exit(bad ? 1 : 0);
})();
