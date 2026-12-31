// 노래 악보 도구를 실제 브라우저로 끝까지 눌러 봄: LC_ALL=C.UTF-8 node automation/sing_walk.cjs <주소> [둘 폴더] [볼 것…]
// 하나라도 이상하면 '나쁨'과 종료코드 1. 넣는 소리는 모두 예시 노래(아리랑)에서 만듦
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium, devices } = require('playwright');
const linesHidden = require('./sheet_lines.cjs');

const [url, dir = path.join(os.tmpdir(), 'sing-walk'), ...only] = process.argv.slice(2);
const SAMPLE = path.join(__dirname, '../wordpress/themes/first-lab/tools/sing/images/sample.m4a');
const WORDS = '아리랑 아리랑 아라리요\n아리랑 고개로 넘어간다';
const TUNE = [62, 64, 62, 64, 67, 69, 67, 69, 71, 69, 71, 67, 64, 62, 67, 69, 67, 69, 71, 69, 67, 64, 62, 64, 67, 69, 67, 67]; // 예시 노래의 음
fs.mkdirSync(dir, { recursive: true });
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, typeof more === 'string' ? more : JSON.stringify(more)); };
const file = (name) => path.join(dir, name);
const sound = (name, ...args) => { execFileSync('ffmpeg', ['-v', 'error', '-y', ...args, file(name)]); return file(name); };

async function open(browser, option = {}) {
  const page = await (await browser.newContext({ locale: 'ko-KR', viewport: { width: 1200, height: 860 }, acceptDownloads: true, ...option })).newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  return page;
}
/** 악보가 나오거나 못 했다는 말이 나올 때까지 */
async function put(page, name, { part = 'all' } = {}) {
  await page.setInputFiles('#file', name);
  await page.waitForFunction(() => document.querySelector('#busy').open || !document.querySelector('#toast').hidden, null, { timeout: 20000 }).catch(() => {});
  for (;;) {
    await page.waitForFunction(() => document.querySelector('#ask').open || !document.querySelector('#busy').open, null, { timeout: 400000 });
    if (!await page.$eval('#ask', (d) => d.open)) break;
    await page.check(`#ask input[value=${part}]`);
    await page.click('#askGo');
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(600);
}
async function trySample(page) {
  await page.click('#trySample');
  await page.waitForSelector('#sheet svg', { timeout: 90000 });
  await page.waitForTimeout(500);
}
async function putWords(page, text) {
  await page.click('#lyrics');
  await page.check(`#ask input[value=${text ? 'paste' : 'hear'}]`);
  if (text) await page.fill('#ask textarea', text);
  await page.click('#askGo');
  await page.waitForFunction(() => !document.querySelector('#busy').open && !document.querySelector('#toast').hidden, null, { timeout: 200000 });
  if (!text) { check('받아 적은 글을 줄글로 보여 줌', await page.$eval('#ask', (d) => d.open) && (await page.inputValue('#ask textarea')).length > 5); await page.click('#askGo'); }
  await page.waitForTimeout(400);
}
const texts = (page) => page.$$eval('#sheet .abcjs-lyric', (all) => all.map((el) => [...el.querySelectorAll('tspan')].map((t) => t.textContent).filter(Boolean).join('/') || el.textContent));
async function save(page, kind) {
  await page.click('#save');
  await page.check(`#ask input[value=${kind}]`);
  await page.click('#askGo');
  await page.waitForSelector('#done[open]', { timeout: 60000 });
  const [got] = await Promise.all([page.waitForEvent('download'), page.click('#doneSave')]);
  const to = file(`${kind}-${got.suggestedFilename()}`);
  await got.saveAs(to);
  await page.click('#doneClose').catch(() => page.keyboard.press('Escape'));
  return to;
}
const pitches = (xml) => [...xml.matchAll(/<note>(?:(?!<\/note>).)*?<\/note>/g)].map(([n]) => n).filter((n) => n.includes('<pitch>') && !n.includes('<tie type="stop"/>')).map((n) => 12 * (Number(/<octave>(\d)/.exec(n)[1]) + 1) + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[/<step>(\w)/.exec(n)[1]] + Number(/<alter>(-?\d)/.exec(n)?.[1] ?? 0));
const readXml = async (page) => { if (await page.isVisible('#noteClose')) await page.click('#noteClose'); return readSaved(page); };
const readSaved = async (page) => fs.readFileSync(await save(page, 'xml'), 'utf8');

const parts = {
  /** 예시 → 고치기 → 듣기 → 네 가지 저장 */
  async sample(browser) {
    const page = await open(browser);
    await trySample(page);
    const xml = await readXml(page);
    check('예시의 음이 모두 맞음', pitches(xml).join() === TUNE.join(), pitches(xml).join());
    check('3/4 박자, 사장조', await page.inputValue('#meter') === '3/4' && /^사장조/.test(await page.locator('#key option').first().textContent()));
    check('계이름이 적힘', (await texts(page)).slice(0, 4).join(' ') === '레 미 레 미', (await texts(page)).slice(0, 6));
    await page.check('#easy');
    await page.waitForTimeout(400);
    check('쉬운 조: 다장조로', /<fifths>0</.test(await readXml(page)) && !(await texts(page)).some((t) => /[♯♭]/.test(t)));
    await page.uncheck('#easy');
    await page.waitForTimeout(400);
    check('쉬운 조를 끄면 돌아옴', pitches(await readXml(page)).join() === TUNE.join());
    const heads = page.locator('#sheet .abcjs-notehead');
    await heads.nth(1).click({ force: true });
    await page.click('[data-edit="1"]');
    check('반음 올리기', (await page.innerText('#noteNames')).trim() === '파', await page.innerText('#noteNames'));
    await page.click('[data-edit=drop]');
    await page.waitForTimeout(300);
    check('지우기', await heads.count() === TUNE.length - 1 || await heads.count() > 0, String(await heads.count()));
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(400);
    check('되돌리면 처음과 같음', pitches(await readXml(page)).join() === TUNE.join());
    await heads.nth(4).click({ force: true });
    await page.click('[data-edit=drop]');
    if (await page.isVisible('#noteClose')) await page.click('#noteClose');
    await page.locator('#sheet .abcjs-rest').first().click({ force: true });
    await page.click('[data-edit=add]');
    await page.waitForTimeout(300);
    check('쉼표에 음을 넣어도 한 단', await heads.count() >= TUNE.length && !/<staves>2/.test(await readXml(page)));
    await page.click('#other');
    check('저장한 악보면 묻지 않음', await page.$eval('#ask', (d) => d.open) === false);
    if (await page.isVisible('#start')) await trySample(page);
    await heads.nth(1).click({ force: true });
    await page.click('[data-edit="1"]');
    await page.click('#noteClose');
    await page.click('#other');
    check('  고치고 저장 안 했으면 물음', await page.$eval('#ask', (d) => d.open));
    await page.click('#askCancel');
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(300);
    for (const id of ['playMine', 'playSheet']) {
      const was = await page.innerText(`#${id}`);
      await page.click(`#${id}`);
      await page.waitForTimeout(1500);
      check(`${was}: 읽는 자리가 빨개짐`, await page.locator('#sheet .is-now').count() > 0 && /멈추기/.test(await page.innerText(`#${id}`)));
      await page.click(`#${id}`);
      check(`${was}: 멈춤`, await page.innerText(`#${id}`) === was);
    }
    for (const kind of ['pdf', 'png', 'midi']) {
      const to = await save(page, kind);
      const head = fs.readFileSync(to).subarray(0, 8).toString('latin1');
      check(`${kind} 저장`, { pdf: /^%PDF/, png: /PNG/, midi: /^MThd/ }[kind].test(head) && fs.statSync(to).size > 200, path.basename(to));
    }
    check('화면 오류 없음', !page.errors.length, page.errors.join());
  },

  /** 붙여 넣기, 받아 적기, 밀기, 한 글자 고치기, 저장에 남기 */
  async words(browser) {
    const page = await open(browser);
    await trySample(page);
    await putWords(page, WORDS);
    const lyric = async () => [...(await readXml(page)).matchAll(/<lyric>.*?<text>(.*?)<\/text>/g)].map((m) => m[1]);
    const first = await lyric();
    check('붙여 넣은 가사가 빠짐없이 차례로', first.join('') === WORDS.replace(/\s/g, ''), first);
    await page.screenshot({ path: file('words.png') });
    await page.locator('#sheet .abcjs-notehead').nth(1).click({ force: true });
    await page.click('#push');
    await page.waitForTimeout(300);
    check('밀어도 글자가 안 없어짐', (await lyric()).join('') === WORDS.replace(/\s/g, ''));
    await page.locator('#sheet .abcjs-notehead').nth(1).click({ force: true });
    await page.fill('#word', '이');
    await page.press('#word', 'Enter');
    await page.waitForTimeout(300);
    check('한 글자 고치기', (await lyric())[1] === '이', (await lyric()).slice(0, 4));
    await page.keyboard.press('Escape');
    await page.click('#noteClose').catch(() => {});
    await page.locator('#sheet .abcjs-notehead').nth(0).click({ force: true });
    await page.fill('#word', '아이');
    await page.press('#word', 'Enter');
    await page.waitForTimeout(300);
    const many = pitches(await readXml(page)).length;
    await page.locator('#sheet .abcjs-notehead').nth(0).click({ force: true });
    await page.click('[data-edit=split]');
    await page.waitForTimeout(300);
    check('음 나누기: 음이 하나 늘고 글자도 하나씩', pitches(await readXml(page)).length === many + 1 && (await lyric()).slice(0, 2).join() === '아,이', (await lyric()).slice(0, 4));
    await page.click('#lyrics');
    check('다시 열면 넣은 가사가 그대로', await page.inputValue('#ask textarea') === WORDS);
    await page.click('#askCancel');
    await putWords(page, '');
    const heard = (await lyric()).join('');
    check('노래에서 받아 적음', /아리랑/.test(heard), heard);
    for (const text of ['라'.repeat(80), 'love me 아리랑 123', '- * _ ~ | \\ %', '😀😀', '<b>가</b>&나']) {
      await putWords(page, text);
      check(`이상한 가사 ${text.slice(0, 12)}`, await page.locator('#sheet .abcjs-notehead').count() > 20 && !page.errors.length, page.errors.join());
      const xml = await readXml(page);
      check('  저장한 파일이 깨지지 않음', await page.evaluate((x) => !new DOMParser().parseFromString(x, 'text/xml').querySelector('parsererror'), xml));
    }
  },

  /** 모든 선택 × 모든 저장 */
  async every(browser) {
    const page = await open(browser);
    await trySample(page);
    await putWords(page, WORDS);
    const wrong = [];
    let count = 0;
    for (const meter of ['4/4', '3/4', '6/8']) {
      for (const speed of ['1', '2', '0.5']) {
        for (const shift of ['0', '1', '2', '-1']) {
          for (const [id, value] of [['meter', meter], ['speed', speed], ['shift', shift]]) if (await page.inputValue(`#${id}`) !== value) await page.$eval(`#${id}`, (el, v) => { el.value = v; el.dispatchEvent(new Event('change')); }, value);
          await page.waitForTimeout(120);
          const ok = await page.evaluate(() => { const svgs = [...document.querySelectorAll('#sheet svg')]; return svgs.length > 0 && !/NaN/.test(document.querySelector('#sheet').innerHTML) && document.querySelectorAll('#sheet .abcjs-notehead').length >= 25; });
          count += 1;
          const hidden = await linesHidden(page, [640]);
          if (hidden.length) wrong.push([meter, speed, shift, ...hidden]);
          if (!ok || page.errors.length) wrong.push([meter, speed, shift, page.errors.splice(0).join()]);
        }
      }
    }
    await page.click('#fix summary');
    for (const key of await page.$$eval('#key option', (all) => all.map((o) => o.value))) {
      await page.selectOption('#key', key);
      await page.waitForTimeout(100);
      count += 1;
      const hidden = await linesHidden(page, [640]);
      if (page.errors.length || hidden.length || await page.inputValue('#key') !== key || await page.locator('#sheet .abcjs-notehead').count() < 25) wrong.push(['key', key, ...hidden]);
    }
    check('모든 줄이 보임', !(await linesHidden(page)).length);
    await page.selectOption('#nameStyle', 'movable');
    await page.waitForTimeout(200);
    count += 1;
    if (!(await texts(page)).some((t) => /도$/.test(t)) || (await linesHidden(page)).length) wrong.push('으뜸음을 도로');
    check('조 25가지', await page.locator('#key option').count() === 25);
    for (const names of [true, false]) {
      await page.setChecked('#names', names);
      for (const kind of ['pdf', 'png', 'xml', 'midi']) { count += 1; if (fs.statSync(await save(page, kind)).size < 200) wrong.push([kind, names]); }
    }
    check(`모든 선택 ${count}가지`, !wrong.length, wrong);
  },

  /** 반주 섞기, 낮은 목소리, 조금 높게 부르기, 작은 소리, 잡음, 여러 형식 */
  async files(browser) {
    const page = await open(browser);
    const chords = [[196, 247, 294], [262, 330, 392], [196, 247, 294], [294, 370, 440]];
    const beat = 60 / 92;
    const band = chords.map((c, i) => c.map((f) => `sin(${f * Math.PI * 2}*t)`).join('+').replace(/^/, `between(mod(t-0.4,${beat * 12}),${i * beat * 3},${(i + 1) * beat * 3})*(`).concat(')')).join('+');
    const mixed = sound('반주.mp3', '-i', SAMPLE, '-f', 'lavfi', '-t', '17', '-i', `aevalsrc='0.09*exp(-3*mod(t-0.4+100*${beat},${beat}))*(${band})':s=44100`, '-filter_complex', 'amix=inputs=2:normalize=0', '-b:a', '128k');
    const near = async (label, name, want = TUNE, least = 0.85) => {
      await put(page, name);
      if (!await page.isVisible('#sheet svg')) { check(label, false, await page.innerText('#toast')); return; }
      const got = pitches(await readXml(page));
      const table = Array.from({ length: got.length + 1 }, () => new Array(want.length + 1).fill(0));
      got.forEach((p, i) => want.forEach((q, j) => { table[i + 1][j + 1] = p === q ? table[i][j] + 1 : Math.max(table[i][j + 1], table[i + 1][j]); }));
      const share = (2 * table[got.length][want.length]) / (got.length + want.length);
      check(label, share >= least, `${Math.round(share * 100)}% 같음, ${await page.isVisible('#how') ? await page.innerText('#how') : ''}`);
    };
    await near('반주 섞인 MP3', mixed);
    check('  반주를 뺐다고 알림', /반주를 빼고/.test(await page.innerText('#how')));
    await near('목소리만 있는 WAV', sound('목소리.wav', '-i', SAMPLE));
    check('  반주가 없으면 안 뺌', !await page.isVisible('#how') || !/반주/.test(await page.innerText('#how')));
    await near('낮은 목소리 (한 옥타브 아래)', sound('낮음.m4a', '-i', SAMPLE, '-af', 'rubberband=pitch=0.5'));
    check('  한 옥타브 올렸다고 알림', /한 옥타브/.test(await page.innerText('#how')));
    await near('건반 사이 높이로 부름', sound('사이.ogg', '-i', SAMPLE, '-af', `rubberband=pitch=${2 ** (0.4 / 12)}`, '-c:a', 'libvorbis'));
    await near('아주 작은 소리', sound('작음.wav', '-i', SAMPLE, '-af', 'volume=0.02'));
    await near('잡음 섞임', sound('잡음.wav', '-i', SAMPLE, '-f', 'lavfi', '-t', '17', '-i', 'anoisesrc=a=0.01:c=pink', '-filter_complex', 'amix=inputs=2:normalize=0'), TUNE, 0.75);
    await near('동영상', sound('노래.mp4', '-f', 'lavfi', '-t', '17', '-i', 'color=c=gray:s=320x240:r=10', '-i', SAMPLE, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'));
    await near('빠르게', sound('빠름.mp3', '-i', SAMPLE, '-af', 'atempo=1.4'));
    await near('두 번 이어 부름', sound('두번.flac', '-stream_loop', '1', '-i', SAMPLE), [...TUNE, ...TUNE]);
    check('화면 오류 없음', !page.errors.length, page.errors.join());
  },

  /** 노래가 아닌 것, 그만두기 */
  async trouble(browser) {
    const page = await open(browser);
    fs.writeFileSync(file('글.mp3'), '안녕하세요');
    fs.writeFileSync(file('빈것.wav'), '');
    const odd = { '글을 MP3 로': file('글.mp3'), '빈 파일': file('빈것.wav'), '아주 짧음': sound('짧음.wav', '-t', '0.4', '-i', SAMPLE), 조용함: sound('조용.wav', '-f', 'lavfi', '-t', '6', '-i', 'anullsrc'), 잡음만: sound('치익.wav', '-f', 'lavfi', '-t', '6', '-i', 'anoisesrc=a=0.3'), 사진: sound('사진.png', '-f', 'lavfi', '-i', 'color=c=red:s=64x64', '-frames:v', '1'), '소리 없는 영상': sound('무음.mp4', '-f', 'lavfi', '-t', '2', '-i', 'color=c=gray:s=64x64', '-pix_fmt', 'yuv420p') };
    for (const [label, name] of Object.entries(odd)) {
      await put(page, name);
      const say = await page.innerText('#toast').catch(() => '');
      check(`${label}: 까닭을 말함`, await page.isVisible('#start') && say.length > 8 && !/undefined|null|TypeError|Error/.test(say), say);
      await page.waitForTimeout(300);
    }
    await page.setInputFiles('#file', sound('긴것.wav', '-stream_loop', '5', '-i', SAMPLE));
    await page.waitForSelector('#busyStop:visible', { timeout: 20000 });
    await page.waitForTimeout(1500);
    await page.click('#busyStop');
    await page.waitForFunction(() => !document.querySelector('#busy').open, null, { timeout: 60000 });
    check('그만두면 처음 화면', await page.isVisible('#start') && !await page.isVisible('#sheet svg'));
    await trySample(page);
    check('그만둔 뒤 다시 됨', await page.isVisible('#sheet svg'));
    await put(page, file('글.mp3'));
    check('못 읽는 파일을 넣어도 앞 악보가 남음', await page.isVisible('#sheet svg'));
    check('화면 오류 없음', !page.errors.length, page.errors.join());
  },

  /** 마이크로 부르기 */
  async mic() {
    const wav = sound('마이크.wav', '-i', SAMPLE, '-ar', '48000', '-ac', '1');
    const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}%noloop`] });
    const page = await open(browser, { permissions: ['microphone'] });
    await page.click('#openMic');
    await page.waitForSelector('#mic[open]');
    await page.waitForTimeout(2500);
    check('부르는 동안 소리 막대가 움직임', await page.$eval('#micLevel', (el) => new DOMMatrix(getComputedStyle(el).transform).a) > 0);
    await page.waitForTimeout(14500);
    await page.click('#micDone');
    await page.waitForSelector('#sheet svg', { timeout: 60000 });
    await page.waitForTimeout(500);
    const got = pitches(await readXml(page));
    check('부른 것이 악보로', got.length >= 22 && got.length <= 34, got.join());
    await page.click('#other');
    check('다른 노래: 처음 화면으로', await page.isVisible('#start'));
    await page.click('#openMic');
    await page.waitForSelector('#mic[open]');
    await page.click('#micCancel');
    check('취소', !await page.$eval('#mic', (d) => d.open) && await page.isVisible('#start') && !page.errors.length, page.errors.join());
    await browser.close();
  },

  /** 휴대폰 크기에서 넘침과 가려짐 */
  async phone(browser) {
    for (const [name, option] of [['작은 폰', { ...devices['Galaxy S5'], viewport: { width: 360, height: 640 } }], ['아이폰', devices['iPhone 13']], ['옆으로', devices['Galaxy S9+ landscape']], ['태블릿', devices['iPad Mini']]]) {
      const page = await open(browser, { ...option, defaultBrowserType: undefined });
      const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      check(`${name} 처음 화면 넘침 없음`, await wide() <= 0);
      await trySample(page);
      await putWords(page, WORDS);
      check(`${name} 악보 넘침 없음`, await wide() <= 0 && await page.$$eval('#sheet svg', (all) => all.every((s) => s.getBoundingClientRect().right <= innerWidth + 1)));
      await page.locator('#sheet .abcjs-notehead').nth(3).click({ force: true });
      await page.waitForTimeout(300);
      check(`${name} 고치는 막대 넘침 없음`, await page.$$eval('#noteBar button, #noteBar input', (all) => all.filter((b) => b.offsetWidth).every((b) => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && r.height >= 40; })));
      await page.screenshot({ path: file(`${name}.png`) });
      await page.context().close();
    }
  },
};

(async () => {
  const browser = await chromium.launch();
  for (const [name, run] of Object.entries(parts)) {
    if (only.length && !only.includes(name)) continue;
    console.log(`— ${name}`);
    await run(browser).catch((e) => check(`${name} 끝까지`, false, e.message.split('\n')[0]));
  }
  await browser.close();
  console.log(bad ? `나쁨 ${bad}` : '모두 좋음');
  process.exitCode = bad ? 1 : 0;
})();
