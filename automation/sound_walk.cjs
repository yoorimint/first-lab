// 소리 편집 도구를 실제 브라우저로 모두 눌러 봄: LC_ALL=C.UTF-8 node automation/sound_walk.cjs <주소> <결과 폴더> [formats|mixes|clean|steps|files|phone 가운데 하나만]
// 시험 소리는 1초마다 음 높이가 달라서, 저장한 파일의 어느 순간이 원본의 어디인지 높이로 알아냄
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
const near = (a, b, gap) => Math.abs(a - b) <= gap;
const run = (tool, args, input) => execFileSync(tool, ['-v', 'error', ...args], { maxBuffer: 1e9, input });

/* ---------- 시험용 파일 ---------- */
const RATE = 48000;
const SOURCE = { a: { base: 300, seconds: 10, loud: 0.3 }, b: { base: 1000, seconds: 6, loud: 0.05 } };
const pitch = (key, t) => SOURCE[key].base + 40 * Math.floor(t);
function tone(key, holes = []) {
  const { seconds, loud } = SOURCE[key];
  const wave = new Float32Array(seconds * 44100);
  let phase = 0;
  for (let i = 0; i < wave.length; i += 1) { const t = i / 44100; phase += (2 * Math.PI * pitch(key, t)) / 44100; wave[i] = holes.some(([x, y]) => t >= x && t < y) ? 0 : loud * Math.sin(phase); }
  return Buffer.from(wave.buffer);
}
const make = (name, input, args = []) => { if (!fs.existsSync(at(name))) run('ffmpeg', ['-y', '-f', 'f32le', '-ar', '44100', '-ac', '1', '-i', '-', ...args, at(name)], input); return at(name); };
const F = { // 이름 맨 앞 글자가 어느 소리인지
  wav: make('a.wav', tone('a')), mp3: make('a.mp3', tone('a'), ['-b:a', '192k']), flac: make('a.flac', tone('a')), stereo: make('a두줄.mp3', tone('a'), ['-af', 'pan=stereo|c0=c0|c1=c0', '-b:a', '128k']), slow: make('a.8k.wav', tone('a'), ['-ar', '8000']),
  m4a: make('b.m4a', tone('b'), ['-c:a', 'aac']), ogg: make('b.ogg', tone('b'), ['-c:a', 'libvorbis']), opus: make('b.webm', tone('b'), ['-c:a', 'libopus']), wavb: make('b.wav', tone('b')),
  movie: make('b영상.mp4', tone('b'), ['-f', 'lavfi', '-i', 'testsrc=s=320x240:d=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac']),
  holes: make('a말없음.wav', tone('a', [[0, 2], [4, 7], [9, 10]])),
};
const decode = (file) => { const raw = run('ffmpeg', ['-i', file, '-af', 'aresample=rematrix_maxval=1', '-f', 'f32le', '-ac', '1', '-ar', String(RATE), '-']); // 두 줄의 평균 (안 적으면 1.4배가 됨)
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)); };
/** 그 순간의 음 높이와 크기 (0.05초 동안) */
function hear(wave, t) {
  const from = Math.round((t - 0.025) * RATE);
  const part = wave.subarray(Math.max(0, from), from + RATE / 20);
  let [cross, first, last, power] = [0, 0, 0, 0];
  for (let i = 1; i < part.length; i += 1) { power += part[i] ** 2; if (part[i - 1] < 0 && part[i] >= 0) { const x = i - part[i] / (part[i] - part[i - 1]); if (!cross) first = x; last = x; cross += 1; } }
  return { hz: cross > 2 ? ((cross - 1) * RATE) / (last - first) : 0, loud: Math.sqrt((2 * power) / part.length) };
}

/* ---------- 화면 ---------- */
async function open(browser, options = { viewport: { width: 1280, height: 860 } }) {
  const { defaultBrowserType, ...rest } = options;
  const page = await (await browser.newContext({ ...rest, acceptDownloads: true, locale: 'ko-KR' })).newPage();
  page.on('pageerror', (e) => check('화면 오류', false, e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  return page;
}
async function choose(page, button, files) { const [box] = await Promise.all([page.waitForEvent('filechooser'), page.click(button)]); await box.setFiles(files); await page.waitForTimeout(120); await page.waitForFunction(() => !document.querySelector('#busy').open, null, { timeout: 60000 }); }
async function begin(page, files, job = 'cut') { await choose(page, `[data-start=${job}]`, files); await page.waitForSelector('#work:not([hidden])'); }
const lengthOf = (page) => page.evaluate(() => document.querySelector('#wave [data-edge=to]').getAttribute('aria-valuemax')).then(Number);
async function pickRange(page, from, to) { await page.fill('#to', String(to)); await page.press('#to', 'Enter'); await page.fill('#from', String(from)); await page.press('#from', 'Enter'); await page.fill('#to', String(to)); await page.press('#to', 'Enter'); }
let count = 0;
async function save(page, { kind = 'wav', what } = {}) {
  await page.click('#save');
  if (what) await page.check(`#ask [name=what][value=${what}]`, { force: true });
  await page.check(`#ask [name=kind][value=${kind}]`, { force: true });
  const got = await download(page, () => page.click('#askGo'), 90000);
  const file = at(`저장-${(count += 1)}.${kind}`);
  await got.saveAs(file);
  await page.click('#doneClose').catch(() => page.keyboard.press('Escape'));
  return { file, name: got.suggestedFilename() };
}

let plan;
/** 저장한 파일이 그 차례표대로인지: 길이, 순간마다의 높이, 크기 → 틀린 것들 */
function wrongs(file, work, gains = {}) {
  const wave = decode(file);
  const { spans, total } = plan.timeline(work);
  const out = [];
  if (!near(wave.length / RATE, total, 0.09)) out.push(`길이 ${(wave.length / RATE).toFixed(2)} ≠ ${total.toFixed(2)}`);
  let [miss, seen] = [0, 0];
  for (let t = 0.1; t < total - 0.1; t += 0.13) {
    const here = spans.filter((s) => t > s.start - 0.09 && t < s.end + 0.09);
    if (here.length !== 1 || t < here[0].start + 0.09 || t > here[0].end - 0.09) continue;
    const [{ part, start }] = here;
    const local = part.from + t - start;
    if (local % 1 < 0.09 || local % 1 > 0.91) continue; // 높이가 바뀌는 언저리
    const now = hear(wave, t);
    if (now.loud < 0.004) continue; // 서서히 시작·끝의 아주 작은 곳
    seen += 1;
    if (!near(now.hz, pitch(part.key, local), 6)) { miss += 1; if (miss === 1) out.push(`${t.toFixed(2)}초 높이 ${now.hz.toFixed(0)} ≠ ${pitch(part.key, local)}`); }
    const [[, a0], [ta]] = [plan.envelope(work, total)[0], plan.envelope(work, total)[1]];
    const edge = Math.min(a0 ? 1 : t / ta, work.fadeOut ? (total - t) / Math.min(work.fadeOut, total / 2) : 1, 1);
    const want = SOURCE[part.key].loud * (gains[part.key] ?? 1) * edge;
    if (!near(now.loud / want, 1, 0.16) && !out.some((x) => x.includes('크기'))) out.push(`${t.toFixed(2)}초 크기 ${now.loud.toFixed(3)} ≠ ${want.toFixed(3)}`);
  }
  if (seen < total * 2) out.push(`들린 곳이 적음 ${seen}`);
  let top = 0;
  for (const v of wave) if (Math.abs(v) > top) top = Math.abs(v);
  if (top > 1) out.push(`넘침 ${top.toFixed(2)}`);
  return out;
}
const workOf = (parts, more = {}) => ({ ...plan.NEW_WORK, ...more, parts: parts.map(([key, from = 0, to = SOURCE[key].seconds]) => ({ ...plan.newPart(key, to, from) })) });
const same = (label, file, work, gains) => { const out = wrongs(file, work, gains); check(label, !out.length, out.join(' / ')); };

/* ---------- 시험 ---------- */
const TESTS = {
  /** 넣을 수 있는 파일 × 저장 형식 */
  async formats(browser) {
    for (const [name, file] of Object.entries(F).filter(([n]) => n !== 'holes')) {
      const page = await open(browser);
      await begin(page, [file]);
      const key = path.basename(file)[0];
      check(`${name} 길이`, near(await lengthOf(page), SOURCE[key].seconds, 0.12), await lengthOf(page));
      for (const kind of ['wav', 'mp3', 'small', 'm4a', 'm4r']) same(`${name} → ${kind}`, (await save(page, { kind })).file, workOf([[key]]));
      await page.context().close();
    }
  },
  /** 크기 × 잇기 × 처음 × 끝. 크기를 고르게 하면 작은 b 가 a 만큼 커져야 함 */
  async mixes(browser) {
    const page = await open(browser);
    await begin(page, [F.wav, F.wavb], 'join');
    const equal = (level) => ({ even: -16, loud: -11 })[level];
    for (const level of ['keep', 'even', 'loud']) for (const join of ['none', 'gap', 'fade']) for (const fadeIn of ['0', '1', '3']) for (const fadeOut of ['0', '2', '5']) {
      await page.selectOption('#level', level); await page.selectOption('#join', join); await page.selectOption('#fadeIn', fadeIn); await page.selectOption('#fadeOut', fadeOut);
      const { file } = await save(page);
      const work = workOf([['a'], ['b']], { join, fadeIn: Number(fadeIn), fadeOut: Number(fadeOut) });
      if (level === 'keep') { same(`섞기 ${[level, join, fadeIn, fadeOut]}`, file, work); continue; }
      const loud = Object.fromEntries(['a', 'b'].map((k) => [k, Number(/I:\s+(-?[\d.]+) LUFS/.exec(execFileSync('bash', ['-c', `ffmpeg -hide_banner -nostats -i '${F[k === 'a' ? 'wav' : 'wavb']}' -af pan='stereo|c0=c0|c1=c0',ebur128 -f null - 2>&1 | tail -12`]).toString())[1])]));
      const gains = Object.fromEntries(Object.entries(loud).map(([k, v]) => [k, 10 ** (Math.min(24, equal(level) - v) / 20)]));
      same(`섞기 ${[level, join, fadeIn, fadeOut]}`, file, work, gains);
    }
  },
  /** 고르고 자르고 되돌리고 옮김 */
  async steps(browser) {
    const page = await open(browser);
    await begin(page, [F.wav]);
    const box = await page.locator('#picture').boundingBox();
    const x = (t, long = 10) => box.x + (t / long) * box.width;
    const drag = async (from, to, y = 60) => { await page.mouse.move(from, box.y + y); await page.mouse.down(); await page.mouse.move((from + to) / 2, box.y + y, { steps: 4 }); await page.mouse.move(to, box.y + y, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(80); };
    const value = (edge) => page.getAttribute(`#wave [data-edge=${edge}]`, 'aria-valuenow').then(Number);
    await drag(x(2), x(5));
    check('그림 위를 끌어서 고르기', near(await value('from'), 2, 0.06) && near(await value('to'), 5, 0.06), [await value('from'), await value('to')]);
    await drag(x(5) + 12, x(7) + 12);
    check('끝 손잡이 끌기', near(await value('to'), 7, 0.06), await value('to'));
    await drag(x(2) - 12, x(1) - 12);
    check('시작 손잡이 끌기', near(await value('from'), 1, 0.06), await value('from'));
    await pickRange(page, 2, 5);
    check('적어서 고르기', await value('from') === 2 && await value('to') === 5);
    await page.click('[data-step="to 0.1"]');
    check('조금 뒤로 단추', near(await value('to'), 5.1, 0.01));
    await page.click('[data-step="to -0.1"]');
    same('고른 곳만 저장', (await save(page, { what: 'part' })).file, workOf([['a', 2, 5]]));
    same('전체 저장', (await save(page, { what: 'all' })).file, workOf([['a']]));
    await page.click('#cut');
    check('고른 곳 지우기', near(await lengthOf(page), 7, 0.05), await lengthOf(page));
    same('지운 것 저장', (await save(page)).file, workOf([['a', 0, 2], ['a', 5, 10]]));
    await page.click('#undo');
    check('되돌리면 길이와 고른 곳도', near(await lengthOf(page), 10, 0.05) && await value('from') === 2 && await value('to') === 5, [await lengthOf(page), await value('from'), await value('to')]);
    await page.click('#keep');
    same('남긴 것 저장', (await save(page)).file, workOf([['a', 2, 5]]));
    await page.click('#undo');
    await page.click('#all');
    await choose(page, '#more', [F.wavb]);
    check('더 넣기', near(await lengthOf(page), 16, 0.1) && await page.locator('#soundList li').count() === 2, await lengthOf(page));
    await page.locator('#soundList li').nth(1).getByText('앞으로').click();
    same('순서 바꿔 저장', (await save(page)).file, workOf([['b'], ['a']]));
    await pickRange(page, 5, 8);
    await page.click('#cut');
    same('이은 자리에 걸쳐 지우기', (await save(page)).file, workOf([['b', 0, 5], ['a', 2, 10]]));
    await page.locator('#soundList li').nth(0).getByText('빼기').click();
    same('파일 빼기', (await save(page)).file, workOf([['a', 2, 10]]));
    let times = 0;
    while (await page.isEnabled('#undo') && times < 30) { await page.click('#undo'); times += 1; }
    check('끝까지 되돌리면 처음 그대로', near(await lengthOf(page), 10, 0.05) && await page.locator('#soundList li').count() === 1, await lengthOf(page));
    await pickRange(page, 4, 6);
    for (let i = 0; i < 3; i += 1) if (await page.isEnabled('#closer')) await page.click('#closer');
    check('크게 보기', await page.isVisible('#scroll') && await page.isVisible('#farther'));
    await page.evaluate(() => { const s = document.querySelector('#scroll'); s.value = 0; s.dispatchEvent(new Event('input')); });
    await page.screenshot({ path: at('크게.png') });
    await page.focus('#wave [data-edge=from]'); await page.keyboard.press('Tab'); // 화면 밖 손잡이는 초점이 가면 보임
    check('화면 밖 손잡이에 초점이 가면 보임', await page.locator('#wave [data-edge=to]:not(.is-out)').count() === 1);
    const seenTo = () => page.evaluate(() => Number(document.querySelector('#scroll').value));
    const before = await seenTo();
    const grip = await page.locator('#wave [data-edge=to]').boundingBox(); const area = await page.locator('#wave').boundingBox();
    if (grip) { await page.mouse.move(grip.x + 8, grip.y + 60); await page.mouse.down(); await page.mouse.move(area.x + area.width + 10, grip.y + 60, { steps: 5 }); await page.waitForTimeout(500); await page.mouse.up(); check('놓으면 손잡이가 화면 안에 있음', await page.locator('#wave [data-edge=to]:not(.is-out)').count() === 1); check('크게 본 채로 끝까지 끌면 그림이 따라감', await seenTo() > before && await value('to') > 6, `${before} ${await seenTo()} ${await value('to')}`); await page.fill('#to', '6'); await page.press('#to', 'Enter'); }
    for (let i = 0; i < 6 && await page.isVisible('#farther'); i += 1) await page.click('#farther');
    await page.fill('#to', '3'); await page.press('#to', 'Enter');
    check('끝을 시작보다 앞으로 적으면 알리고 그대로 둠', (await page.innerText('#toast')).includes('끝은 시작') && await value('to') === 6 && await value('from') === 4, `${await value('from')} ${await value('to')}`);
    check('작게 보기로 전체', !(await page.isVisible('#scroll')));
    check('보기만 바꾸면 고른 곳은 그대로', await value('from') === 4 && await value('to') === 6);
    const time = () => page.evaluate(() => parseFloat(document.querySelector('#wave').style.getPropertyValue('--now')) / 10);
    await page.click('#listen'); await page.waitForTimeout(1100);
    const now = await time();
    check('듣기: 고른 곳부터', now > 4.3 && now < 5.6, now);
    await page.waitForFunction(() => document.querySelector('#listen').textContent === '듣기', null, { timeout: 5000 });
    check('듣기: 고른 곳 끝에서 멈춤', near(await time(), 4, 0.05), await time());
    await page.click('#listen'); await page.waitForTimeout(400); await page.click('#listen'); await page.waitForTimeout(100);
    const still = await time(); await page.waitForTimeout(400);
    check('멈추기', still === await time() && (await page.textContent('#listen')) === '듣기');
    await page.click('#home'); await page.click('#back');
    check('처음으로 갔다 돌아오기', near(await lengthOf(page), 10, 0.05) && await page.isVisible('#work'));
    await page.context().close();

    const quiet = await open(browser);
    await begin(quiet, [F.holes]);
    await quiet.click('#tighten');
    check('말 없는 곳 줄이기', near(await lengthOf(quiet), 4 + 0.175 * 2 + 0.35, 0.12), await lengthOf(quiet));
    await quiet.click('#tighten');
    check('다시 눌러도 더 안 줄어듦', near(await lengthOf(quiet), 4.7, 0.12), await lengthOf(quiet));
    await quiet.context().close();

    const song = await open(browser);
    const long = make('a노래.wav', Buffer.concat(Array.from({ length: 9 }, (_, i) => { const w = new Float32Array(new Uint8Array(tone('a')).buffer); return Buffer.from(w.map((v) => v * (i >= 4 && i < 7 ? 1 : 0.2)).buffer); })));
    await begin(song, [long], 'ring');
    const ring = await song.getAttribute('#wave [data-edge=from]', 'aria-valuenow').then(Number);
    check('벨소리: 큰 곳을 고름', near(ring, 40, 1), ring);
    const got = await save(song, { kind: 'm4r', what: 'part' });
    check('벨소리 이름과 길이', /_벨소리\.m4r$/.test(got.name) && near(decode(got.file).length / RATE, 29, 0.1), got.name);
    await song.fill('#to', '1:02'); check('시간을 적는 대로 고른 곳이 바뀜', (await song.innerText('#total')).startsWith('고른 곳') && !(await song.innerText('#hint')).includes('골라 뒀어요') && (await song.innerText('#save')) === '고른 곳만 저장', await song.innerText('#total'));
    await song.click('#all'); await song.click('#save'); await song.check('#ask [name=kind][value=m4r]', { force: true }); await song.click('#askGo'); await song.waitForTimeout(300);
    check('긴 아이폰 벨소리는 까닭을 알림', /40초/.test(await song.textContent('#toast')), await song.textContent('#toast'));
    await song.context().close();
  },
  /** 잡음 줄이기: 말은 제자리에 남고 잡음은 작아짐 (말소리는 도구의 예시 녹음) */
  async clean(browser) {
    const voice = path.join(__dirname, '../wordpress/themes/first-lab/tools/dictation/images/sample.m4a');
    const clear = decode(voice).subarray(0, RATE * 12);
    const long = clear.length / RATE;
    let seed = 7;
    const hiss = Float32Array.from({ length: clear.length }, () => { seed = (seed * 16807) % 2147483647; return (seed / 1073741823.5 - 1) * 0.03; });
    const noisy = make('말잡음.wav', Buffer.from(clear.map((v, i) => v * 0.5 + hiss[i]).buffer), ['-ar', '44100']);
    fs.rmSync(noisy); run('ffmpeg', ['-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-', noisy], Buffer.from(clear.map((v, i) => v * 0.5 + hiss[i]).buffer));
    const page = await open(browser);
    await begin(page, [noisy], 'clear');
    check('또렷하게를 고르면 켜져 있음', await page.isChecked('#clean') && await page.inputValue('#level') === 'even');
    await page.selectOption('#level', 'keep');
    const loudAt = (wave, from) => { let n = 0; for (let i = from; i < from + 2400; i += 1) n += (wave[i] ?? 0) ** 2; return n / 2400; };
    const lag = (one, two) => { let [best, where] = [-1, 0]; for (let d = -1200; d <= 1200; d += 4) { let n = 0; for (let i = RATE; i < RATE * 5; i += 7) n += one[i] * (two[i + d] ?? 0); if (n > best) [best, where] = [n, d]; } return where / RATE; };
    const tests = [['통째로', null], ['가운데를 지우고', [3, 5]]];
    for (const [name, hole] of tests) {
      if (hole) { await pickRange(page, ...hole); await page.click('#cut'); }
      const cleaned = decode((await save(page)).file);
      const wanted = hole ? Float32Array.from([...clear.subarray(0, hole[0] * RATE), ...clear.subarray(hole[1] * RATE)]) : clear;
      check(`잡음 줄이기 ${name}: 길이`, near(cleaned.length / RATE, wanted.length / RATE, 0.03), cleaned.length / RATE);
      check(`잡음 줄이기 ${name}: 제자리`, Math.abs(lag(wanted, cleaned)) < 0.004, lag(wanted, cleaned));
      const [soft, talk] = [[], []];
      for (let i = RATE; i + 2400 < wanted.length; i += 2400) { const p = loudAt(wanted, i); if (p < 1e-7) soft.push(loudAt(cleaned, i)); else if (p > 1e-3) talk.push(loudAt(cleaned, i) / (p * 0.25)); }
      const mean = (l) => l.reduce((x, y) => x + y, 0) / l.length;
      if (soft.length > 3) check(`잡음 줄이기 ${name}: 조용한 곳이 20dB 넘게 작아짐`, 10 * Math.log10(mean(soft) / 3e-4) < -20, 10 * Math.log10(mean(soft) / 3e-4));
      check(`잡음 줄이기 ${name}: 말은 남음`, 10 * Math.log10(mean(talk)) > -3, 10 * Math.log10(mean(talk)));
    }
    check('말소리 길이', long > 5);
    await page.click('#raw'); await page.waitForTimeout(600);
    check('원래 소리 듣기', (await page.textContent('#listen')) === '멈추기'); await page.click('#listen');
    await page.uncheck('#clean');
    check('끄면 안내와 단추도 바뀜', await page.isHidden('#raw') && !(await page.innerText('#hint')).includes('잡음'), await page.innerText('#hint'));
    const off = await save(page); check('끄고 저장하면 이름에 또렷하게가 없음', !off.name.includes('또렷하게'), off.name);
    await page.context().close();
    // 말 뒤에 노래: 말만 잡음을 줄이면 노래는 그대로여야 함
    const two = await open(browser);
    await begin(two, [noisy, F.wav], 'join');
    await two.selectOption('#level', 'keep');
    await two.locator('#soundList li').first().getByText('잡음 줄이기').click();
    check('파일 하나만 켜면 전체 칸은 꺼져 있음', !(await two.isChecked('#clean')));
    const mixed = decode((await save(two)).file); const speech = clear.length;
    const heard = [1.5, 4.5, 8.5].map((t) => hear(mixed, speech / RATE + t));
    check('뒤의 노래는 그대로', heard.every((h, i) => near(h.hz, pitch('a', [1.5, 4.5, 8.5][i]), 6) && near(h.loud, 0.3, 0.02)), JSON.stringify(heard));
    let hush = 0; let n = 0; for (let i = RATE; i + 2400 < speech; i += 2400) if (loudAt(clear, i) < 1e-7) { hush += loudAt(mixed, i); n += 1; }
    if (n > 3) check('앞의 말은 잡음이 줄음', 10 * Math.log10(hush / n / 3e-4) < -20, 10 * Math.log10(hush / n / 3e-4));
    await two.context().close();
    const film = await open(browser);
    await begin(film, [F.movie], 'pull');
    const pulled = await save(film, { kind: 'mp3' });
    check('동영상에서 소리 꺼내기', pulled.name === 'b영상.mp3' && near(decode(pulled.file).length / RATE, 6, 0.1), pulled.name);
  },
  /** 드문 파일 */
  async files(browser) {
    const write = (name, data) => { fs.writeFileSync(at(name), data); return at(name); };
    const mp3 = fs.readFileSync(F.mp3);
    const bads = { 빈: write('빈.mp3', ''), 글: write('글.mp3', '소리가 아닌 글'), 그림: at('그림.mp4') };
    run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'testsrc=s=320x240:d=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', bads.그림]);
    for (const [name, file] of Object.entries(bads)) {
      const page = await open(browser);
      await choose(page, '[data-start=cut]', [file]);
      await page.waitForTimeout(200);
      check(`${name} 파일: 까닭을 알림`, await page.isVisible('#toast') && await page.isVisible('#start'), await page.textContent('#toast'));
      console.log('   ', await page.innerText('#toast'));
      await choose(page, '[data-start=cut]', [file, F.wavb]);
      check(`${name} 파일과 멀쩡한 파일`, await page.isVisible('#work') && near(await lengthOf(page), 6, 0.1));
      await page.context().close();
    }
    const high = Buffer.from(Float32Array.from({ length: 44100 * 4 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 16000 * i) / 44100)).buffer);
    const ring = await open(browser);
    await begin(ring, [make('높은 소리.wav', high)]);
    await ring.selectOption('#level', 'keep');
    const kept = hear(decode((await save(ring)).file), 2);
    check('아주 높은 소리도 안 깎임', near(kept.loud, 0.3, 0.01) && near(kept.hz, 16000, 20), JSON.stringify(kept));
    await ring.context().close();
    const short = await open(browser);
    await begin(short, [write('잘린.mp3', mp3.subarray(0, Math.round(mp3.length * 0.55)))]);
    check('뒤가 잘린 파일은 읽은 데까지', near(await lengthOf(short), 5.5, 0.3), await lengthOf(short));
    await short.context().close();
    const many = await open(browser);
    await begin(many, Array.from({ length: 30 }, (_, i) => (i % 2 ? F.m4a : F.mp3)), 'join');
    check('서른 개 잇기', near(await lengthOf(many), 240, 2) && await many.locator('#soundList li').count() === 30, await lengthOf(many));
    const all = await save(many, { kind: 'mp3' });
    check('서른 개 저장', near(decode(all.file).length / RATE, 240, 2));
    await many.context().close();
    const hour = make('b긴녹음.mp3', tone('b'), ['-filter_complex', 'aloop=loop=1000:size=264600', '-t', '5400', '-b:a', '64k']);
    const long = await open(browser);
    const t = Date.now();
    await begin(long, [hour]);
    check('한 시간 반 녹음 열기', near(await lengthOf(long), 5400, 2), await lengthOf(long));
    console.log('   ', `${((Date.now() - t) / 1000).toFixed(0)}초`);
    await pickRange(long, '1:20:00', '1:20:12');
    const part = decode((await save(long, { kind: 'mp3', what: 'part' })).file);
    check('긴 녹음 뒤쪽만 저장', near(part.length / RATE, 12, 0.1) && near(hear(part, 0.5).hz, 1000, 8), [part.length / RATE, hear(part, 0.5).hz]);
    await long.context().close();
  },
  async phone(browser) {
    for (const device of ['Galaxy S9+', 'iPhone 13']) {
      const page = await open(browser, devices[device]);
      await page.screenshot({ path: at(`${device}-1.png`) });
      await begin(page, [F.wav, F.wavb], 'join');
      await page.waitForTimeout(300);
      check(`${device} 옆으로 안 넘침`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: at(`${device}-2.png`) });
      await page.screenshot({ path: at(`${device}-전체.png`), fullPage: true });
      await page.selectOption('#level', 'keep');
      await pickRange(page, 2, 5);
      same(`${device} 저장`, (await save(page, { kind: 'mp3', what: 'part' })).file, workOf([['a', 2, 5]]), { a: 1, b: 1 });
      await page.context().close();
    }
  },
};

(async () => {
  plan = await import(path.join(__dirname, '../wordpress/themes/first-lab/tools/sound/js/plan.js'));
  const browser = await chromium.launch();
  for (const [name, test] of Object.entries(TESTS)) {
    if (only && only !== name) continue;
    try { await test(browser); } catch (e) { check(`${name} 끝까지`, false, e.message.split('\n').slice(0, 3).join(' ')); }
  }
  await browser.close();
  console.log(bad ? `나쁨 ${bad}` : '모두 좋음');
  process.exitCode = bad ? 1 : 0;
})();
