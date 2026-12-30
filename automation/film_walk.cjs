// 영상 합치기 도구를 실제 브라우저로 모두 눌러 봄: LC_ALL=C.UTF-8 node automation/film_walk.cjs <주소> <결과 폴더> [shapes|words|sounds|steps|files|phone 가운데 하나만]
// 저장한 영상을 풀어 미리보기와 같은 순간을 견줌 (본 대로 저장되는지). 시험 영상은 ffmpeg 로 그 자리에서 만듦
const { chromium, devices } = require('playwright');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const [url, dir, only] = process.argv.slice(2);
fs.mkdirSync(dir, { recursive: true });
const at = (name) => path.join(dir, name);
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, ok ? '' : more); };
const run = (tool, args) => execFileSync(tool, ['-v', 'error', ...args], { maxBuffer: 1e9 });

/* ---------- 시험용 파일 ---------- */
/** 표본. 만드는 법이 바뀌면 새로 만듦 */
const make = (name, args) => {
  const [how, note] = [JSON.stringify(args), at(`${name}.how`)];
  if (!fs.existsSync(at(name)) || !fs.existsSync(note) || fs.readFileSync(note, 'utf8') !== how) { run('ffmpeg', ['-y', ...args, at(name)]); fs.writeFileSync(note, how); }
  return at(name);
};
const COLOR = ['-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv']; // 색 표시가 없는 작은 영상은 브라우저가 볼 때와 풀 때 색을 조금 다르게 어림함
const MOVIE = [...COLOR, '-c:v', 'libx264', '-preset', 'veryfast'];
const tone = (hz, long) => ['-f', 'lavfi', '-i', `sine=frequency=${hz}:sample_rate=48000:duration=${long},volume=4`];
const F = {
  wide: make('가로.mp4', ['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=2', ...tone(440, 2), ...MOVIE, '-c:a', 'aac', '-shortest']),
  tall: make('세로.mp4', ['-f', 'lavfi', '-i', 'smptebars=size=360x640:rate=24:duration=2', ...tone(660, 2), ...MOVIE, '-c:a', 'aac', '-shortest']),
  mute: make('소리없음.webm', ['-f', 'lavfi', '-i', 'color=c=orange:size=320x240:rate=15:duration=2', ...COLOR, '-c:v', 'libvpx', '-b:v', '300k']),
  photo: make('사진.jpg', ['-f', 'lavfi', '-i', 'gradients=size=900x1200:c0=skyblue:c1=darkgreen:x0=0:y0=0:x1=0:y1=1200:duration=0.04', '-frames:v', '1']),
  music: make('음악.mp3', [...tone(880, 3), '-c:a', 'libmp3lame']),
};
const probe = (file) => JSON.parse(run('ffprobe', ['-show_streams', '-show_format', '-of', 'json', file]));
const GRID = 24;
/** 칸마다 평균 색 (미리보기와 저장한 것을 같은 셈으로 줄여 견줌) */
function average(data, width, height, step) {
  const sum = new Float64Array(GRID * GRID * 3);
  const n = new Float64Array(GRID * GRID);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const cell = Math.floor((y * GRID) / height) * GRID + Math.floor((x * GRID) / width);
    n[cell] += 1;
    for (let c = 0; c < 3; c += 1) sum[cell * 3 + c] += data[(y * width + x) * step + c];
  }
  return sum.map((v, k) => v / n[Math.floor(k / 3)]);
}
function frameAt(file, t, { width, height }) { return average(run('ffmpeg', ['-ss', String(t), '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']), width, height, 3); }
/** 소리 → 0.1초마다의 세기 */
function levels(file) {
  const raw = run('ffmpeg', ['-i', file, '-ac', '1', '-ar', '8000', '-f', 's16le', '-']);
  const wave = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length - (raw.length % 2)));
  const out = [];
  for (let i = 0; i + 800 <= wave.length; i += 800) out.push(Math.sqrt(wave.subarray(i, i + 800).reduce((n, v) => n + v * v, 0) / 800) / 32768);
  return { all: out, wave };
}
/** 0 을 지나는 수로 잰 높이(Hz) */
const pitch = (wave) => { const part = wave.subarray(2000, wave.length - 2000); let n = 0; for (let i = 1; i < part.length; i += 1) if (part[i - 1] < 0 !== part[i] < 0) n += 1; return (n / 2 / part.length) * 8000; };

/* ---------- 화면 다루기 ---------- */
const PC = { viewport: { width: 1280, height: 900 } };
async function open(browser, option = PC) {
  const { defaultBrowserType, ...rest } = option;
  const context = await browser.newContext({ locale: 'ko-KR', ...rest, acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => check('화면 오류 없음', false, `${e.message} ${e.stack?.split('\n')[1]}`));
  page.on('dialog', (d) => d.accept());
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  return page;
}
const quiet = (page) => page.waitForFunction(() => !document.querySelector('#busy').open);
async function choose(page, button, files, input = '#files') {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click(button)]);
  await chooser.setFiles(files);
  await page.waitForTimeout(80);
  await quiet(page);
}
async function begin(page, files, button = '[data-start=both]') { await choose(page, button, files); await page.waitForSelector('#work:not([hidden])'); }
/** 글 화면 넣기 */
async function card(page, text, where = 'last') { await page.click('#card'); await page.fill('#ask [name=text]', text); await page.check(`#ask [name=where][value=${where}]`, { force: true }); await page.click('#askGo'); await page.waitForTimeout(300); }
const show = (page) => page.evaluate(() => { for (const d of document.querySelectorAll('.fm details')) d.open = true; });
const pickClip = (page, n) => page.click(`#clips button >> nth=${n}`);
async function seek(page, t) { await page.evaluate((v) => { const s = document.querySelector('#seek'); s.value = v; s.dispatchEvent(new Event('input')); }, t); await page.waitForTimeout(250); }
const screen = (page, small) => page.evaluate((n) => { const c = Object.assign(document.createElement('canvas'), { width: n, height: n }); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(document.querySelector('#view'), 0, 0, n, n); return [...x.getImageData(0, 0, n, n).data].filter((_, i) => i % 4 < 3); }, small);
async function preview(page) {
  const { width, height, data } = await page.evaluate(() => { const v = document.querySelector('#view'); const all = v.getContext('2d').getImageData(0, 0, v.width, v.height).data; let text = ''; for (let i = 0; i < all.length; i += 32768) text += String.fromCharCode(...all.subarray(i, i + 32768)); return { width: v.width, height: v.height, data: btoa(text) }; });
  return average(Buffer.from(data, 'base64'), width, height, 4);
}
const gap = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 1) n += Math.abs(a[i] - b[i]); return n / a.length; };
const totalOf = (page) => page.evaluate(() => Number(document.querySelector('#seek').max));
const count = (page) => page.locator('#clips button').count();
let serial = 0;
async function save(page, side = '720') {
  await page.click('#save');
  await page.check(`#ask input[value="${side}"]`, { force: true });
  await page.click('#askGo');
  await page.waitForSelector('#done[open]', { timeout: 240000 });
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#doneSave')]);
  const to = at(`${(serial += 1)}-${file.suggestedFilename()}`);
  await file.saveAs(to);
  await page.click('#doneClose');
  return to;
}
/** 저장한 것이 미리보기와 같은지: 길이, 크기, 여러 순간의 그림 */
async function same(page, label, spots = 4) {
  const total = await totalOf(page);
  const file = await save(page);
  const { streams, format } = probe(file);
  const picture = streams.find((s) => s.codec_type === 'video');
  const ratio = await page.evaluate(() => document.querySelector('#view').width / document.querySelector('#view').height);
  const wrong = [];
  if (Math.abs(format.duration - total) > 0.15) wrong.push(`길이 ${format.duration} ≠ ${total}`);
  if (Math.abs(picture.width / picture.height - ratio) > 0.01) wrong.push(`모양 ${picture.width}×${picture.height}`);
  if (Math.abs(picture.nb_frames - total * 30) > 2) wrong.push(`장 수 ${picture.nb_frames}`);
  for (let i = 0; i < spots; i += 1) {
    const t = total * ((i + 0.37) / spots);
    await seek(page, t);
    const want = frameAt(file, t, picture);
    let far = gap(await preview(page), want);
    for (let more = 0; far > 6 && more < 4; more += 1) { await page.waitForTimeout(500); far = gap(await preview(page), want); } // 기계가 바쁘면 미리보기가 늦게 그려짐
    if (far > 6) { wrong.push(`${t.toFixed(2)}초 그림이 ${far.toFixed(1)}만큼 다름`); await page.locator('#view').screenshot({ path: at(`다름-${serial}-${i}.png`) }); }
  }
  check(label, !wrong.length, `${wrong.join(', ')} ${file}`);
  return { file, streams };
}

/* ---------- 시험들 ---------- */
const TESTS = {
  /** 화면 모양 × 빈 곳 × 넘어가는 모양 */
  async shapes(browser) {
    const page = await open(browser);
    await begin(page, [F.wide, F.tall, F.photo, F.mute]);
    await show(page);
    await card(page, '끝까지 봐 주셔서 고맙습니다');
    for (const shape of ['first', 'wide', 'tall', 'square', 'feed']) for (const fill of ['blur', 'crop', 'black']) for (const join of ['cut', 'fade']) {
      await page.selectOption('#shape', shape); await page.selectOption('#fill', fill); await page.selectOption('#join', join);
      const { streams } = await same(page, `모양 ${shape} ${fill} ${join}`, 5);
      if (streams.length !== 2) check(`모양 ${shape} 소리도 있음`, false);
    }
    for (const turn of [1, 2, 3, 4]) { await pickClip(page, 0); await page.click('#turn'); await pickClip(page, 2); await page.click('#turn'); await same(page, `돌리기 ${turn}번`, 5); }
    await page.uncheck('#motion');
    await same(page, '사진을 가만히 두기', 5);
  },
  /** 글 자리 × 크기 × 모양 × 화면 모양: 화면 밖으로 안 나가고, 고른 자리에 있음 */
  async words(browser) {
    const page = await open(browser);
    await begin(page, [F.mute]);
    await show(page);
    for (const shape of ['wide', 'tall', 'square', 'feed']) {
      await page.selectOption('#shape', shape);
      await page.fill('#words', '');
      await page.waitForTimeout(200);
      const plain = await screen(page, 200);
      for (const text of ['첫째 날', '바닷가에서 하루 종일 놀다가 해 지는 것까지 보고 온 날\n다음에 또 가자', '아주긴낱말이띄어쓰기없이이어지는경우도있음😀ABCDEFG']) {
        await page.fill('#words', text);
        const wrong = [];
        for (const place of ['low', 'middle', 'high']) for (const size of ['0.8', '1', '1.5', '2']) for (const look of ['edge', 'band', 'yellow', 'plain']) {
          await page.selectOption('#place', place); await page.selectOption('#size', size); await page.selectOption('#look', look);
          await page.waitForTimeout(60);
          const now = await screen(page, 200);
          const rows = []; let edge = 0;
          for (let y = 0; y < 200; y += 1) for (let x = 0; x < 200; x += 1) { const i = (y * 200 + x) * 3; if (Math.abs(now[i] - plain[i]) + Math.abs(now[i + 1] - plain[i + 1]) + Math.abs(now[i + 2] - plain[i + 2]) > 60) { rows.push(y); if (x < 2 || x > 197 || y < 2 || y > 197) edge += 1; } }
          const [top, bottom] = [Math.min(...rows), Math.max(...rows)];
          const middle = (top + bottom) / 2;
          const right = { low: bottom > 145, middle: Math.abs(middle - 100) < 25, high: top < 55 }[place];
          if (rows.length < 40 || edge || !right) wrong.push(`${place} ${size} ${look} (${rows.length}점, 가장자리 ${edge}, 가운데 ${middle})`);
        }
        check(`글 ${shape} '${text.slice(0, 6)}' 48가지`, !wrong.length, wrong.slice(0, 6).join(' / '));
      }
    }
  },
  /** 빠르기 × 소리 크기, 배경 음악 */
  async sounds(browser) {
    const page = await open(browser);
    await begin(page, [F.wide]);
    await show(page);
    const strength = {};
    for (const speed of ['0.5', '1', '1.5', '2', '4']) for (const volume of ['0', '0.4', '1', '1.8']) {
      await page.selectOption('#speed', speed); await page.selectOption('#volume', volume);
      const { file, streams } = await same(page, `빠르기 ${speed} 소리 ${volume}`, 2);
      const has = streams.some((s) => s.codec_type === 'audio');
      if (volume === '0') { check('소리를 끄면 소리가 없음', !has); continue; }
      const { all, wave } = levels(file);
      strength[volume] = all[Math.floor(all.length / 2)];
      const hz = pitch(wave);
      check(`빠르기 ${speed} 소리 ${volume}: 높이는 그대로`, Math.abs(hz - 440) < 25 && all.slice(1, -2).every((v) => v > 0.01), `${hz.toFixed(0)}Hz ${all.map((v) => v.toFixed(2))}`);
    }
    check('소리 크기 순서', strength[0.4] < strength[1] && strength[1] < strength[1.8], JSON.stringify(strength));
    await page.selectOption('#speed', '0.5'); await page.selectOption('#volume', '0');
    await choose(page, '#pickTune', F.music);
    for (const volume of ['0.15', '0.4', '1', '1.8']) {
      await page.selectOption('#tuneVolume', volume);
      const { file } = await same(page, `음악 ${volume}`, 2);
      const { all, wave } = levels(file);
      check(`음악 ${volume}: 짧은 음악이 되풀이되고 끝에서 사라짐`, all.length > 38 && all.slice(1, 25).every((v) => v > 0.005) && all.at(-1) < all[10] / 3 && Math.abs(pitch(wave) - 880) < 40, all.map((v) => v.toFixed(3)).join());
    }
    await page.click('#dropTune');
    check('음악 빼기', await page.isHidden('#tuneBox'));
  },
  /** 자르기·나누기·옮기기·지우기·되돌리기·이어서 하기 */
  async steps(browser) {
    const page = await open(browser);
    await begin(page, [F.wide, F.photo, F.tall], '[data-start=video]');
    check('셋을 넣으면 세 장면', await count(page) === 3);
    check('길이 2+4+2', Math.abs(await totalOf(page) - 8) < 0.1, await totalOf(page));
    await show(page);
    await pickClip(page, 0);
    await page.waitForTimeout(600);
    const box = await page.locator('#strip').boundingBox();
    const grip = await page.locator('#strip [data-edge=to]').boundingBox();
    await page.mouse.move(grip.x + grip.width / 2, grip.y + 20); await page.mouse.down(); await page.mouse.move(box.x + box.width / 2, grip.y + 20, { steps: 8 }); await page.mouse.up();
    await page.waitForTimeout(500);
    const cut = await totalOf(page);
    check('손잡이로 자르기', cut < 7.3 && cut > 6.7, cut);
    await same(page, '자른 것 저장', 6);
    await page.click('#undo');
    check('자르기 되돌리기는 한 번에', Math.abs(await totalOf(page) - 8) < 0.1, await totalOf(page));
    await page.fill('#to', '0:01.5'); await page.press('#to', 'Enter');
    check('시간을 적어 자르기', Math.abs(await totalOf(page) - 7.5) < 0.05, await totalOf(page));
    await page.click('[data-step="to 0.1"]');
    check('조금 뒤로 단추', Math.abs(await totalOf(page) - 7.6) < 0.05, await totalOf(page));
    while (Math.abs(await totalOf(page) - 8) > 0.05 && await page.isEnabled('#undo')) await page.click('#undo');
    await seek(page, 1);
    await page.click('#split');
    check('둘로 나누기', await count(page) === 4 && Math.abs(await totalOf(page) - 8) < 0.1);
    await page.click('#drop');
    await page.waitForTimeout(400);
    await page.click('#undo');
    check('되돌리면 지난 되돌리기 알림이 닫힘', await page.isHidden('#toast') && await count(page) === 4);
    await page.click('#drop');
    check('이 장면 지우기', await count(page) === 3 && Math.abs(await totalOf(page) - 7) < 0.1, await totalOf(page));
    await pickClip(page, 0);
    for (let i = 0; i < 2; i += 1) await page.click('#right');
    check('맨 뒤로 옮기면 더 못 옮김', await page.isDisabled('#right') && (await page.innerText('#clipName')).startsWith('3번째'));
    await page.click('#left');
    await same(page, '옮긴 것 저장', 6);
    const orderOf = () => page.$$eval('#clips small', (all) => all.map((x) => x.textContent).join(' '));
    const was = await orderOf();
    await page.locator('#clips button').nth(2).dragTo(page.locator('#clips button').nth(0));
    check('장면을 끌어서 맨 앞으로', await orderOf() !== was && (await page.innerText('#clipName')).startsWith('1번째'), `${was} → ${await orderOf()}`);
    await seek(page, await totalOf(page) - 0.2);
    await page.click('#undo');
    await page.click('#split');
    check('되돌린 뒤 나누기는 고른 장면에', /나눌 곳까지/.test(await page.textContent('#toast')), await page.textContent('#toast'));
    check('끌어 옮긴 것 되돌리기', await orderOf() === was);
    await pickClip(page, 0);
    await page.selectOption('#size', '1.5'); await page.selectOption('#look', 'yellow'); await page.click('#wordAll'); await pickClip(page, 2);
    check('모든 장면 글을 같은 모양으로', await page.inputValue('#size') === '1.5' && await page.inputValue('#look') === 'yellow');
    await page.fill('#words', '전화 000-0000'); await page.click('#textAll');
    await pickClip(page, 0);
    check('이 글을 모든 장면에', await page.inputValue('#words') === '전화 000-0000');
    await page.click('#undo');
    await pickClip(page, 0);
    check('모든 장면 글 되돌리기', await page.inputValue('#words') === '');
    await page.selectOption('#own', '0');
    await pickClip(page, 2);
    check('영상 원래 소리 모두 끄기', await page.inputValue('#volume') === '0');
    await page.click('#undo');
    await page.selectOption('#join', 'fade');
    check('겹쳐서 짧아진 까닭이 보임', await page.isVisible('#overlap'), await page.textContent('#overlap'));
    await page.selectOption('#join', 'cut');
    check('바로 바뀌면 안내가 없음', !(await page.isVisible('#overlap')));
    await pickClip(page, 0);
    await page.selectOption('#stay', '7');
    check('사진 시간', Math.abs(await totalOf(page) - 10) < 0.1, await totalOf(page));
    await choose(page, '#more', [F.photo, F.photo]);
    check('더 넣기', await count(page) === 5);
    await pickClip(page, 0);
    await page.click('#stayAll');
    check('모든 사진에 똑같이', Math.abs(await totalOf(page) - (7 * 3 + 3)) < 0.1, await totalOf(page));
    await card(page, '우리 여행');
    await page.selectOption('#color', '#24523f');
    await page.waitForTimeout(700);
    check('글 화면 넣기', await count(page) === 6);
    await same(page, '글 화면까지 저장', 6);
    const before = await totalOf(page);
    let times = 0;
    while (await page.isEnabled('#undo') && times < 40) { await page.click('#undo'); times += 1; }
    check('끝까지 되돌리면 처음 넣은 그대로', await count(page) === 3 && Math.abs(await totalOf(page) - 8) < 0.1, `${times}번 ${await count(page)}`);
    await card(page, '다시 열어도 남음');
    await choose(page, '#pickTune', F.music);
    await page.waitForTimeout(2500);
    await page.click('#home');
    await page.waitForTimeout(300); check('첫 화면에 지난번 것', await page.isVisible('#last'));
    await page.click('#last');
    check('방금 하던 것 그대로', await count(page) === 4);
    await page.reload();
    await page.waitForSelector('#last:not([hidden])');
    await page.click('#last');
    await page.waitForSelector('#work:not([hidden])');
    await quiet(page);
    check('창을 닫았다 열어도 그대로', await count(page) === 4 && await page.isVisible('#tuneBox'), `${before}`);
    await same(page, '이어서 연 것 저장', 6);
    await page.click('#play'); await page.waitForTimeout(1500);
    const playing = await page.evaluate(() => Number(document.querySelector('#seek').value));
    check('재생', playing > 0.6, playing);
    await page.click('#play');
    await page.click('#home'); await page.click('#forget');
    await page.waitForTimeout(300); check('지난번 것 지우기', await page.isHidden('#last'));
    await choose(page, '[data-start=both]', F.music);
    check('음악만으로는 시작 안 함', await page.isHidden('#work') && (await page.innerText('#toast')).includes('사진이나 영상'));
  },
  /** 드문 파일마다 열리거나, 못 여는 까닭을 말함 */
  async files(browser) {
    const only = process.env.ONLY; // 하나만 다시 볼 때: ONLY='홀수 크기.mkv'
    const odd = {
      '아주 짧음.mp4': ['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=0.2', ...MOVIE],
      '홀수 크기.mkv': ['-f', 'lavfi', '-i', 'testsrc2=size=641x361:rate=30:duration=1.5', '-vf', 'scale=out_color_matrix=bt709', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-pix_fmt', 'yuv444p'], // 색 표시가 없는 4:4:4 는 브라우저가 미리보기와 저장에서 색을 조금 다르게 봄 (아주 드묾)
      '느린 1초 1장.mp4': ['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=1:duration=4', ...MOVIE],
      '60프레임.mov': ['-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=60:duration=1.5', ...tone(440, 1.5), ...MOVIE, '-c:a', 'aac'],
      '다섯 소리.mp4': ['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=1.5', '-f', 'lavfi', '-i', 'sine=duration=1.5', ...MOVIE, '-c:a', 'aac', '-ac', '6'],
      '전화 소리.mp4': ['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=1.5', '-f', 'lavfi', '-i', 'sine=duration=1.5', ...MOVIE, '-c:a', 'aac', '-ar', '16000', '-ac', '1'],
      '4K.mp4': ['-f', 'lavfi', '-i', 'testsrc2=size=3840x2160:rate=30:duration=1', ...MOVIE],
      '아주 길쭉.png': ['-f', 'lavfi', '-i', 'testsrc2=size=300x3000:duration=0.04', '-frames:v', '1'],
      '아주 작은.png': ['-f', 'lavfi', '-i', 'testsrc2=size=16x16:duration=0.04', '-frames:v', '1'],
      '움직이는.gif': ['-f', 'lavfi', '-i', 'testsrc2=size=200x200:rate=10:duration=1'],
      '옛날.avi': ['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=25:duration=1', '-c:v', 'mpeg4'],
    };
    const list = Object.entries(odd).map(([name, args]) => make(name, args));
    fs.writeFileSync(at('가짜.mp4'), '가짜'); fs.writeFileSync(at('빈.mp4'), ''); fs.writeFileSync(at('가짜.jpg'), '가짜');
    fs.writeFileSync(at('잘린.mp4'), fs.readFileSync(F.wide).subarray(0, 30000)); fs.copyFileSync(F.wide, at('이름만.txt'));
    for (const file of (only ? [at(only)] : [...list, ...['가짜.mp4', '빈.mp4', '가짜.jpg', '잘린.mp4', '이름만.txt'].map(at)])) {
      const page = await open(browser);
      const name = path.basename(file);
      await choose(page, '[data-start=both]', file);
      if (await page.isHidden('#work')) { const says = await page.innerText('#toast'); check(`${name}: 못 여는 까닭을 말함`, says.length > 12 && !says.includes('처리하지 못했어요'), says); console.log('   ', says); } else await same(page, `${name}: 열어서 저장`, 3);
      await page.context().close();
    }
    if (only) return;
    const page = await open(browser);
    await begin(page, [at('가짜.mp4'), F.wide, at('빈.mp4'), F.photo]);
    check('못 여는 것이 섞여도 나머지는 들어감', await count(page) === 2 && (await page.innerText('#toast')).startsWith('2개는'), await page.innerText('#toast'));
    await begin2(page);
  },
  /** 휴대폰: 넘침 없음, 끝까지 */
  async phone(browser) {
    const page = await open(browser, devices['Galaxy S9+']);
    await page.screenshot({ path: at('phone-1.png') });
    await begin(page, [F.wide, F.photo], '[data-start=photo]');
    await show(page);
    check('휴대폰에서 옆으로 안 넘침', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.fill('#words', '휴대폰에서');
    await page.waitForTimeout(300);
    await page.screenshot({ path: at('phone-2.png') });
    const [view, words] = [await page.locator('#play').boundingBox(), await page.locator('#words').boundingBox()];
    check('글을 적는 동안 미리보기가 보임', view.y >= -1 && view.y + view.height < words.y, JSON.stringify([view, words]));
    await same(page, '휴대폰에서 저장', 3);
  },
};
/** 여럿 넣기: 100개가 넘으면 100개까지 */
async function begin2(page) {
  await choose(page, '#more', Array.from({ length: 105 }, () => F.photo));
  check('100장면까지', await count(page) === 100, await count(page));
}

(async () => {
  const browser = await chromium.launch();
  for (const [name, test] of Object.entries(TESTS)) {
    if (only && only !== name) continue;
    try { await test(browser); } catch (e) { check(`${name} 끝까지`, false, e.message.split('\n').slice(0, 3).join(' ')); }
  }
  await browser.close();
  console.log(bad ? `나쁨 ${bad}` : '모두 좋음');
  process.exitCode = bad ? 1 : 0;
})();
