// 녹음 잡음 없애기를 실제 브라우저로 모두 눌러 봄: LC_ALL=C.UTF-8 node automation/hush_walk.cjs <주소> <결과 폴더> [files|ways|steps|phone 가운데 하나만]
// 도구의 예시(직접 만든 말소리+찻길 소리)를 여러 형식으로 바꿔 넣고, 저장한 파일이 원본과 같은 때에 같은 말이 나오는지·쉬는 곳이 조용한지·화면이 그대로인지 봄
const { chromium, devices } = require('playwright');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { download } = require('./download.cjs');

const [url, dir, only] = process.argv.slice(2);
fs.mkdirSync(dir, { recursive: true });
const at = (name) => path.join(dir, name);
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, ok ? '' : more); };
const run = (tool, args) => execFileSync(tool, args, { maxBuffer: 1e9 });
const ff = (...args) => run('ffmpeg', ['-v', 'error', '-y', ...args]);
const SAMPLE = path.join(__dirname, '../wordpress/themes/first-lab/tools/hush/images/sample.m4a');

/* ---------- 시험 파일: 이름 → [ffmpeg 인자, 원본과 달라도 되는 시작 어긋남(초)] ---------- */
const SOUND = ['-i', SAMPLE];
const SCREEN = ['-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=14.6'];
const X264 = ['-c:v', 'libx264', '-g', '60', '-pix_fmt', 'yuv420p'];
const FILES = {
  '보통.m4a': [...SOUND, '-c', 'copy'], '보통.mp3': [...SOUND, '-b:a', '128k'], '보통.wav': SOUND, '무손실.flac': SOUND, '보통.ogg': [...SOUND, '-c:a', 'libvorbis'], '보통.opus': [...SOUND, '-c:a', 'libopus'],
  '두줄.mp3': [...SOUND, '-af', 'pan=stereo|c0=c0|c1=0.5*c0'], '전화 8000.wav': [...SOUND, '-ar', '8000'], '낮은 11025.mp3': [...SOUND, '-ar', '11025'], '녹음기 16000.wav': [...SOUND, '-ar', '16000'], '시디 44100.wav': [...SOUND, '-ar', '44100'],
  '높은 96000.wav': [...SOUND, '-ar', '96000', '-c:a', 'pcm_s24le'], '여섯줄.flac': [...SOUND, '-af', 'pan=5.1|c0=0.1*c0|c1=0.1*c0|c2=c0|c3=0*c0|c4=0.1*c0|c5=0.1*c0'],
  '작은 소리.wav': [...SOUND, '-af', 'volume=0.06'], '큰 소리.wav': [...SOUND, '-af', 'volume=6'],
  '동영상.mp4': [...SOUND, ...SCREEN, ...X264, '-c:a', 'aac'], '동영상 44100.mov': [...SOUND, ...SCREEN, ...X264, '-ar', '44100', '-c:a', 'aac'], '동영상.webm': [...SOUND, ...SCREEN, '-t', '5', '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-c:a', 'libopus'],
  '영화.mkv': [...SOUND, ...SCREEN, ...X264, '-c:a', 'ac3'], '이름 #1 (최종).mp4': [...SOUND, ...SCREEN, ...X264, '-c:a', 'aac'],
};
const make = (name, args) => { if (!fs.existsSync(at(name))) ff(...args, at(name)); return at(name); };
const OLD = ['call.amr', 'quiet.amr', 'wide.awb', 'call.3ga', 'film.3gp'].map((name) => path.join(__dirname, '../tests/fixtures/old-phone', name)); // 옛 휴대폰의 녹음. 예시를 AMR 로 담은 것
const isMovie = (name) => /\.(mp4|mov|webm|mkv)$/.test(name);
const turned = () => { const [from, to] = [make('동영상.mp4', FILES['동영상.mp4']), at('눕힌 동영상.mov')]; if (!fs.existsSync(to)) ff('-display_rotation', '90', '-i', from, '-c', 'copy', to); return to; };
const late = () => { const to = at('소리가 늦게.mp4'); if (!fs.existsSync(to)) ff(...SCREEN, '-itsoffset', '1.5', ...SOUND, ...X264, '-c:a', 'aac', '-map', '0:v', '-map', '1:a', to); return to; };

/* ---------- 재기 ---------- */
const RATE = 16000;
const hear = (file) => { const raw = run('ffmpeg', ['-v', 'error', '-i', file, '-af', 'aresample=async=1:first_pts=0', '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-']); return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)); };
const loud = (wave) => Array.from({ length: Math.floor(wave.length / 800) }, (_, k) => 10 * Math.log10(wave.subarray(k * 800, (k + 1) * 800).reduce((s, v) => s + v * v, 0) / 800 + 1e-10));
const part = (list, share) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * share)];
/** 두 소리가 가장 잘 맞는 어긋남(초). 앞뒤 0.2초까지 */
function shift(a, b) {
  let [best, where] = [-1, 0];
  for (let d = -RATE / 5; d <= RATE / 5; d += 8) { let sum = 0; for (let i = RATE / 2; i < Math.min(a.length, b.length) - RATE / 5; i += 5) sum += a[i] * b[i + d]; if (sum > best) [best, where] = [sum, d / RATE]; }
  return where;
}
const probe = (file, what) => run('ffprobe', ['-v', 'error', '-select_streams', what, '-show_entries', 'stream=codec_name,channels,width,height,nb_frames:stream_side_data=rotation', '-of', 'default=nw=1', file]).toString();
const picture = (file) => run('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:v', '-c', 'copy', '-f', 'streamhash', '-hash', 'md5', '-']).toString();

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const open = async (options = { viewport: { width: 1280, height: 860 } }) => {
    const { defaultBrowserType, ...rest } = options;
    const page = await (await browser.newContext({ ...rest, acceptDownloads: true })).newPage();
    page.on('pageerror', (e) => check('화면 오류 없음', false, e.message));
    page.on('dialog', (d) => d.accept());
    await page.goto(url);
    await page.waitForSelector('.pt.is-ready');
    return page;
  };
  const quiet = (page) => page.waitForFunction(() => !document.querySelector('#busy').open, null, { timeout: 600000 });
  const load = async (page, file) => { await page.setInputFiles('#file', file); await page.waitForTimeout(150); await quiet(page); await page.waitForTimeout(100); await quiet(page); await page.waitForTimeout(100); await quiet(page); };
  const save = async (page, kind, stay = false) => {
    await page.click('#save');
    await page.check(`#askFields input[value=${kind}]`);
    const got = await download(page, () => page.click('#askGo'), 600000); // 만들어지는 대로 바로 저장됨
    const to = at(`나온-${Date.now()}-${got.suggestedFilename().normalize('NFC')}`);
    await got.saveAs(to);
    if (!stay) await page.click('#doneClose');
    return to;
  };
  /** 원본과 견줌. drop: 쉬는 곳이 적어도 몇 dB 조용해져야 하는지 */
  function compare(label, from, to, { drop = 20, most = 200 } = {}) {
    const [a, b] = [hear(from), hear(to)];
    check(`${label}: 길이가 같음`, Math.abs(a.length - b.length) / RATE < 0.2, `${a.length / RATE} ${b.length / RATE}`);
    const off = shift(a, b);
    check(`${label}: 말하는 때가 같음`, Math.abs(off) < (/8000|11025|\.mp3|opus/.test(from + to) || OLD.some((file) => to.endsWith(`${path.basename(file).split('.')[0]}_잡음제거${path.extname(to)}`)) ? 0.16 : 0.03), String(off));
    const [x, y] = [loud(a), loud(b)];
    const [talk, rest] = [0.95, 0.12].map((share) => part(x, share) - part(y, share));
    check(`${label}: 쉬는 곳이 말보다 더 조용해짐`, rest - talk > drop && rest - talk < most, `말 ${talk.toFixed(1)} 쉬는 곳 ${rest.toFixed(1)}`);
  }
  const wants = (name) => !only || only === name;

  if (wants('files')) { // 형식마다 × 저장할 수 있는 종류 모두
    const page = await open();
    for (const [name, file] of [...Object.entries(FILES).map(([n, args]) => [n, make(n, args)]), ['눕힌 동영상.mov', turned()], ['소리가 늦게.mp4', late()]]) {
      await load(page, file);
      if (!(await page.isVisible('#work'))) { check(`${name}: 열림`, false, await page.textContent('#why')); await page.reload(); continue; }
      check(`${name}: 이름`, (await page.textContent('#name')) === name.replace(/\.\w+$/, ''));
      check(`${name}: 작은 소리만 키우기가 켜짐`, (await page.isChecked('#louder')) === (name === '작은 소리.wav'));
      await page.uncheck('#louder');
      check(`${name}: 동영상으로 저장은 동영상일 때만`, await page.click('#save').then(() => page.locator('#askFields input[value=movie]').count()) === Number(isMovie(name)));
      await page.click('#askCancel');
      for (const kind of [...(isMovie(name) ? ['movie'] : []), 'mp3', 'm4a', 'wav']) {
        const got = await save(page, kind);
        compare(`${name} → ${kind}`, file, got, { drop: name.startsWith('소리가') ? 10 : 20 });
        if (kind !== 'movie') continue;
        if (/webm/.test(name)) check(`${name}: 어디서나 열리는 모양으로`, /h264/.test(probe(got, 'v')), probe(got, 'v'));
        else check(`${name}: 화면이 그대로`, picture(got) === picture(file) && probe(got, 'v') === probe(file, 'v').replace(/nb_frames=N\/A/, probe(got, 'v').match(/nb_frames=\d+/)?.[0]), probe(got, 'v'));
      }
      if (name === '두줄.mp3') { const [l, r] = [0, 1].map((c) => { const to = at(`쪽${c}.wav`); ff('-i', fs.readdirSync(dir).filter((n) => /두줄.*wav$/.test(n)).map(at).at(-1), '-af', `pan=mono|c0=c${c}`, to); return part(loud(hear(to)), 0.95); }); check('두 줄: 양쪽 크기 차이가 남음', Math.abs(l - r - 6) < 1.5, `${l} ${r}`); }
    }
    await page.close();
  }
  if (wants('files')) {
    const page = await open();
    for (const file of OLD) {
      const name = path.basename(file);
      await load(page, file);
      if (!(await page.isVisible('#work'))) { check(`${name}: 열림`, false, await page.textContent('#why')); await page.reload(); continue; }
      check(`${name}: 이름`, (await page.textContent('#name')) === name.replace(/\.\w+$/, ''));
      check(`${name}: 화면을 못 쓰는 영상이면 알림`, /소리만/.test(await page.textContent('#note')) === (name === 'film.3gp'));
      await page.uncheck('#louder');
      check(`${name}: 동영상으로 저장은 없음`, await page.click('#save').then(() => page.locator('#askFields input[value=movie]').count()) === 0);
      await page.click('#askCancel');
      for (const kind of ['mp3', 'm4a', 'wav']) compare(`${name} → ${kind}`, SAMPLE, await save(page, kind), { drop: 15 });
    }
    await page.close();
  }
  if (wants('ways')) { // 없애는 정도 × 키우기 × 저장 종류
    const page = await open();
    const file = make('작은 소리.wav', FILES['작은 소리.wav']);
    await load(page, file);
    const seen = {};
    for (const leave of ['all', 'some', 'half']) for (const louder of [false, true]) for (const kind of ['mp3', 'm4a', 'wav']) {
      await page.check(`[name=leave][value=${leave}]`);
      await page.setChecked('#louder', louder);
      const got = await save(page, kind);
      const wave = loud(hear(got));
      seen[`${leave}${louder}`] = [part(wave, 0.95), part(wave, 0.12)];
      check(`${leave}~키우기 ${louder}~${kind}: 넘치지 않음`, hear(got).every((v) => Math.abs(v) <= 1.02));
    }
    console.log('    ', JSON.stringify(seen));
    check('남기는 만큼 쉬는 곳의 소리가 커짐', seen.allfalse[1] < seen.somefalse[1] - 5 && seen.somefalse[1] < seen.halffalse[1] - 5);
    check('키우기를 켜면 말소리가 또렷한 크기로', ['all', 'some', 'half'].every((leave) => seen[`${leave}true`][0] > seen[`${leave}false`][0] + 10 && seen[`${leave}true`][0] > -26));
    await page.close();
  }
  if (wants('steps')) { // 예시·듣기·옮기기·그만두기·다른 파일·못 여는 파일
    const page = await open();
    const put = (name, body) => { fs.writeFileSync(at(name), body); return at(name); };
    for (const [name, file, say] of [['빈 파일', put('빈.mp3', ''), /빈 파일/], ['사진', put('사진.jpg', Buffer.from([255, 216, 255, 224, 0, 16])), /사진/], ['깨진 소리', put('깨짐.mp3', Buffer.from('ID3 이건 소리가 아님')), /[가-힣]{4}/], ['글', put('글.txt', '안녕'), /녹음이나 영상/], ['깨진 옛 통화 녹음', put('통화.amr', '#!AMR\n'), /[가-힣]{4}/], ['소리 없는 영상', make('무성.mp4', [...SCREEN, ...X264]), /소리가 없는/]]) {
      await load(page, file);
      const why = await page.textContent('#why');
      check(`${name}: 까닭을 우리말로 알림`, say.test(why) && !(await page.isVisible('#work')), why);
    }
    ff('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', '3', at('조용.wav'));
    ff('-f', 'lavfi', '-i', 'sine=f=440:d=8', '-af', 'tremolo=f=3', at('삐.wav'));
    ff('-i', SAMPLE, '-t', '0.3', at('짧음.wav'));
    for (const name of ['조용.wav', '짧음.wav']) { await load(page, at(name)); check(`${name}: 소리가 없다고 알리고 열지 않음`, /소리가 들어 있지 않은/.test(await page.textContent('#why')) && !(await page.isVisible('#work')), await page.textContent('#why')); }
    for (const [name, say] of [['삐.wav', /말소리를 거의 찾지/]]) { await load(page, at(name)); check(`${name}: 알림`, say.test(await page.textContent('#note')) && await page.isVisible('#note'), await page.textContent('#note')); }
    // 고른 것은 다음 파일에도, 못 여는 파일은 앞의 것을 둔 채 이름을 적어 알림
    await load(page, make('보통.mp3', FILES['보통.mp3']));
    await page.check('[name=leave][value=some]');
    await page.check('#louder');
    await load(page, make('보통.wav', FILES['보통.wav']));
    check('고른 정도와 키우기가 다음 파일에도 남음', await page.isChecked('[name=leave][value=some]') && await page.isChecked('#louder'));
    await load(page, at('글.txt'));
    check('못 여는 파일: 앞의 것을 두고 이름과 까닭을 알림', /글\.txt.*보통/.test(await page.textContent('#note')) && await page.isVisible('#note'), await page.textContent('#note'));
    // 받아쓰기로 넘기기: 원본이 그대로 넘어가 바로 적힘
    await save(page, 'mp3', true);
    check('글로 바꾸기: 처음 받는 크기를 미리 알림', /107MB/.test(await page.textContent('#doneNext')), await page.textContent('#doneNext'));
    await page.click('#doneNext');
    await page.waitForURL(/speech-to-text/);
    await page.waitForFunction(() => document.querySelector('#work') && !document.querySelector('#work').hidden, null, { timeout: 200000 });
    check('글로 바꾸기: 넘어가서 바로 적기 시작', new URL(page.url()).hash === '' && (await page.evaluate(() => document.querySelector('.pt').textContent)).includes('적'));
    await page.goto(url);
    await page.waitForSelector('.pt.is-ready');
    await page.click('#trySample');
    await page.waitForSelector('#work:not([hidden])', { timeout: 60000 });
    await quiet(page);
    check('예시: 알림 없음', !(await page.isVisible('#note')));
    await page.check('[name=leave][value=half]');
    await load(page, make('보통.wav', FILES['보통.wav']));
    check('예시에서 고른 정도는 내 파일에 안 따라옴', await page.isChecked('[name=leave][value=all]'));
    await page.reload();
    await page.waitForSelector('.pt.is-ready');
    await page.click('#trySample');
    await page.waitForSelector('#work:not([hidden])', { timeout: 60000 });
    await quiet(page);
    const word = () => page.textContent('#play');
    const now = () => page.inputValue('#seek').then(Number);
    await page.click('#play');
    await page.waitForFunction(() => Number(document.querySelector('#seek').value) > 0.5, null, { timeout: 10000 });
    check('듣는 중에는 멈추기', (await word()) === '멈추기');
    const before = await now();
    await page.check('[name=ear][value=before]');
    await page.waitForTimeout(500);
    check('듣던 자리에서 바로 바뀜', (await now()) >= before - 0.3 && (await word()) === '멈추기', `${before} ${await now()}`);
    await page.click('#play');
    check('멈추면 고른 소리 이름', (await word()) === '원래 소리 듣기', await word());
    await page.check('[name=leave][value=half]');
    check('정도를 바꾸면 깨끗한 소리로 돌아옴', await page.isChecked('[name=ear][value=after]') && (await word()) === '깨끗한 소리 듣기');
    await page.evaluate(() => { const seek = document.querySelector('#seek'); seek.value = 13.8; seek.dispatchEvent(new Event('input')); });
    await page.click('#play');
    await page.waitForFunction(() => /듣기/.test(document.querySelector('#play').textContent), null, { timeout: 10000 }).then(() => check('끝까지 들으면 처음으로', true), () => check('끝까지 들으면 처음으로', false));
    check('자리도 처음으로', (await now()) === 0);
    const long = at('긴 것.wav');
    if (!fs.existsSync(long)) ff('-stream_loop', '19', '-i', SAMPLE, long);
    await page.setInputFiles('#file', long);
    await page.waitForFunction(() => /없애는 중 [1-9]/.test(document.querySelector('#busyText').textContent), null, { timeout: 120000 });
    await page.click('#busyStop');
    await quiet(page);
    check('그만두면 앞의 것이 남음', (await page.textContent('#name')) === '예시' && await page.isVisible('#work'));
    await load(page, long);
    check('그만둔 것을 다시 하면 끝까지', (await page.textContent('#name')) === '긴 것', await page.textContent('#name'));
    await page.click('#ahead');
    await page.click('#ahead');
    await page.click('#back');
    check('긴 녹음은 10초씩 옮김', /^0:10 /.test(await page.textContent('#clock')), await page.textContent('#clock'));
    await page.check('[name=leave][value=all]'); // 앞에서 고른 것이 남아 있음
    compare('긴 것 (토막 이음매)', long, await save(page, 'wav'));
    await page.close();
  }
  if (wants('phone')) {
    for (const [name, options] of [['320', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true }], ['갤럭시', devices['Galaxy S9+']], ['아이폰', devices['iPhone 13']]]) {
      const page = await open(options);
      await page.tap('#trySample');
      await page.waitForSelector('#work:not([hidden])', { timeout: 90000 });
      await quiet(page);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      check(`휴대폰 ${name}: 옆으로 안 넘침`, wide <= 0, String(wide));
      const small = await page.evaluate(() => [...document.querySelectorAll('.pt button,.pt label')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 43).map((b) => b.textContent.trim()));
      check(`휴대폰 ${name}: 누를 곳이 작지 않음`, !small.length, small.join(' | '));
      await page.screenshot({ path: at(`휴대폰-${name}.png`) });
      compare(`휴대폰 ${name}`, SAMPLE, await save(page, 'mp3'));
      await page.close();
    }
  }
  await browser.close();
  console.log(bad ? `나쁨 ${bad}` : '모두 좋음');
  process.exit(bad ? 1 : 0);
})();
