// 자막 싱크 맞추기를 실제 브라우저로 모두 눌러 봄: LC_ALL=C.UTF-8 node automation/subs_walk.cjs <주소> [둘 폴더] [auto|convert|edit|merge|out|burn|wrong|phone]
// auto: 영상 종류 × 어긋난 모습, convert: 자막 종류 × 글자 부호 × 저장 종류, edit: 옮기기·직접 맞추기·다듬기·되돌리기·저장,
// merge: 합치기, out: MKV 에서 꺼내기, burn: 글씨 모양 × 크기 × 자리, wrong: 엉뚱한 파일과 그만두기, phone: 휴대폰. ffmpeg 가 있어야 함
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium, devices } = require('playwright');
const { download } = require('./download.cjs');

const [url, dir = path.join(os.tmpdir(), 'subs-walk'), only] = process.argv.slice(2);
const IMAGES = path.join(__dirname, '../wordpress/themes/first-lab/tools/subs/images');
fs.mkdirSync(dir, { recursive: true });
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, more); return ok; };
const at = (name) => path.join(dir, name);
const put = (name, body) => { fs.writeFileSync(at(name), body); return at(name); };
const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);

/* ---------- 시험할 파일 ---------- */
const RIGHT = JSON.parse(fs.readFileSync(path.join(IMAGES, 'sample.json'), 'utf8')).map(([from, to, text]) => ({ from: from - 3.4, to: to - 3.4, text }));
const stamp = (t, dot = ',') => new Date(Math.max(0, Math.round(t * 1000))).toISOString().slice(11, 23).replace('.', dot);
const moved = (move) => RIGHT.map((c, i) => ({ ...c, from: move(c.from, i), to: move(c.to, i) }));
const srt = (cues) => cues.map((c, i) => `${i + 1}\r\n${stamp(c.from)} --> ${stamp(c.to)}\r\n${c.text}\r\n`).join('\r\n');
const vtt = (cues) => `WEBVTT\n\n${cues.map((c) => `${stamp(c.from, '.')} --> ${stamp(c.to, '.')}\n${c.text}\n`).join('\n')}`;
const smi = (cues) => `<SAMI><HEAD><STYLE><!-- .KRCC {Name:Korean; lang:ko-KR;} .ENCC {Name:English; lang:en-US;} --></STYLE></HEAD><BODY>\n${cues.map((c) => `<SYNC Start=${Math.round(c.from * 1000)}><P Class=KRCC>${c.text.replace('\n', '<br>')}\n<SYNC Start=${Math.round(c.to * 1000)}><P Class=KRCC>&nbsp;`).join('\n')}\n</BODY></SAMI>`;
const both = () => smi(RIGHT).replace(/<SYNC Start=(\d+)><P Class=KRCC>(?!&)/g, (all, ms, i) => `<SYNC Start=${ms}><P Class=ENCC>Line at ${ms}\n${all}`);
const ass = (cues) => `[Script Info]\nTitle: x\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n${cues.map((c) => `Dialogue: 0,${stamp(c.from, '.').slice(1, 11)},${stamp(c.to, '.').slice(1, 11)},Default,,0,0,0,,{\\an8}${c.text.replace('\n', '\\N')}`).join('\n')}`;
const sub = (cues) => `{1}{1}25\n${cues.map((c) => `{${Math.round(c.from * 25)}}{${Math.round(c.to * 25)}}${c.text.replace('\n', '|')}`).join('\n')}`;
const encode = (text, kind) => (kind === 'utf-16le' ? Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]) : kind === 'utf-8' ? Buffer.from(text) : execFileSync('iconv', ['-c', '-f', 'utf-8', '-t', 'cp949'], { input: text }));
const SAMPLE = path.join(IMAGES, 'sample.mp4');
const film = (name, ...args) => { if (!fs.existsSync(at(name))) ff('-i', SAMPLE, ...args, at(name)); return at(name); };

/* ---------- 누르는 일 ---------- */
async function open(browser, option = { viewport: { width: 1280, height: 900 } }) {
  const { defaultBrowserType, ...rest } = option;
  const page = await (await browser.newContext({ ...rest, locale: 'ko-KR', acceptDownloads: true })).newPage();
  page.on('pageerror', (e) => check('화면 오류', false, e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  return page;
}
async function give(page, press, files) { const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click(press)]); await chooser.setFiles(files); }
const quiet = (page) => page.waitForFunction(() => !document.querySelector('#busy').open, null, { timeout: 200000 });
const working = (page) => page.waitForFunction(() => !document.querySelector('#busy').open && (!document.querySelector('#work').hidden || !document.querySelector('#why').hidden), null, { timeout: 200000 });
const text = (page, id) => page.locator(`#${id}`).innerText();
async function home(page) { if (await page.isVisible('#other')) await page.click('#other'); if (await page.isVisible('#pairBack')) await page.click('#pairBack'); }
async function pair(page, job, one, two) {
  await home(page);
  await page.click(`[data-job=${job}]`);
  await give(page, '#one', one);
  await page.waitForFunction(() => !document.querySelector('#busy').open && (document.querySelector('#one').classList.contains('is-in') || !document.querySelector('#why').hidden));
  if (await page.isVisible('#why')) return;
  await give(page, '#two', two);
  await working(page);
  await page.waitForTimeout(150);
  await quiet(page);
}
async function edit(page, file) { await home(page); await give(page, '[data-job=shift]', file); await page.waitForSelector('#ask[open]'); }
/** 저장하고 받은 글 */
async function save(page, type = 'srt', code = 'utf8', title) {
  await page.click('#save');
  await page.click(`#ask label:has(input[value=${type}])`);
  if (type === 'srt' || type === 'smi') await page.selectOption('#ask [name=code]', code);
  if (title) await page.fill('#ask [name=title]', title);
  const got = await download(page, () => page.click('#askGo'), 200000);
  const to = at(`out-${got.suggestedFilename().normalize('NFC')}`);
  await got.saveAs(to);
  await page.click('#doneClose');
  return { name: got.suggestedFilename().normalize('NFC'), to, bytes: fs.readFileSync(to) };
}
const times = (raw) => [...raw.matchAll(/(\d+):(\d+):(\d+)[,.](\d+) -->/g)].map(([, h, m, s, ms]) => h * 3600 + m * 60 + +s + ms / 1000);
/** 저장한 자막이 원래 자막과 얼마나 다른지 (초) */
async function gap(page) {
  const got = times((await save(page)).bytes.toString('utf8'));
  if (got.length < RIGHT.length) return `${got.length}개뿐`;
  return Math.max(...got.map((t, i) => Math.abs(t - RIGHT[i].from)));
}

const JOBS = {
  async auto(browser) {
    const page = await open(browser);
    const films = {
      'mp4': SAMPLE,
      'mkv 돌비': film('ac3.mkv', '-c:v', 'copy', '-c:a', 'ac3'), 'mkv 돌비플러스 5.1': film('eac3.mkv', '-c:v', 'copy', '-c:a', 'eac3', '-ac', '6'),
      'webm': film('a.webm', '-c:v', 'libvpx', '-b:v', '200k', '-c:a', 'libopus'), 'mov': film('a.mov', '-c', 'copy'), 'ts': film('a.ts', '-c', 'copy'),
      'mp3만': film('a.mp3', '-vn'), 'wav 8k': film('a.wav', '-vn', '-ar', '8000'), 'flac': film('a.flac', '-vn'), 'hevc': film('h.mkv', '-c:v', 'libx265', '-x265-params', 'log-level=none', '-c:a', 'copy'),
      '늦게 시작하는 mkv': film('late.mkv', '-c:v', 'copy', '-c:a', 'aac', '-af', 'asetpts=PTS+0.0/TB', '-output_ts_offset', '0'),
    };
    const wrong = { '그대로': (t) => t, '3초 늦음': (t) => t + 3.4, '40초 빠름': (t) => t - 0.04 + 40, '빠르기 다름': (t) => (t * 24000) / 1001 / 25 + 2 };
    for (const [kind, one] of Object.entries(films)) {
      for (const [how, move] of Object.entries(wrong)) {
        if (kind !== 'mp4' && how !== '3초 늦음' && how !== '빠르기 다름') continue;
        await pair(page, 'auto', one, put(`${how}.srt`, srt(moved(move))));
        const said = await text(page, 'state').catch(() => '');
        const off = await page.isVisible('#save') ? await gap(page) : await text(page, 'why');
        check(`${kind} × ${how}`, off < 0.75, `${typeof off === 'number' ? off.toFixed(2) : off} ${said}`);
      }
    }
    await pair(page, 'auto', put('맞는 자막.vtt', vtt(RIGHT)), put('틀린 자막.smi', smi(moved((t) => t + 7))));
    check('영상 대신 맞는 자막', await gap(page) < 0.05, await text(page, 'state'));
    await edit(page, put('3초 늦음.srt', srt(moved((t) => t + 3.4))));
    await page.click('#askCancel');
    await give(page, '#addFilm', SAMPLE);
    await page.waitForFunction(() => /당겼어요/.test(document.querySelector('#state').textContent), null, { timeout: 60000 }).catch(() => {});
    check('자막 먼저 열고 영상은 나중에', await gap(page) < 0.3 && (await text(page, 'name')) === 'sample');
    for (const [name, args] of [['소리 없는 영상', ['-an', '-c:v', 'copy']], ['DTS 소리', ['-c:v', 'copy', '-c:a', 'dca', '-strict', '-2']], ['말 없는 영상', ['-c:v', 'copy', '-af', 'volume=0']]]) {
      await pair(page, 'auto', film(`${name}.mkv`, ...args), at('3초 늦음.srt'));
      check(`${name}: 까닭을 알리고 손으로 맞출 수 있게`, /직접 맞추기/.test(await text(page, 'state')) && await page.isVisible('#hand'), await text(page, 'state'));
    }
  },

  async convert(browser) {
    const page = await open(browser);
    const kinds = { smi, srt, vtt, ass, sub };
    for (const [kind, make] of Object.entries(kinds)) {
      for (const code of ['utf-8', 'cp949', 'utf-16le']) {
        for (const type of ['smi', 'srt', 'vtt', 'txt']) {
          for (const old of type === 'smi' || type === 'srt' ? ['utf8', 'euckr'] : ['utf8']) {
            await give(page, '[data-job=convert]', put(`원본 자막.${kind}`, encode(make(RIGHT), code)));
            await page.waitForSelector('#ask[open]');
            await page.click(`#ask label:has(input[value=${type}])`);
            if (type === 'smi' || type === 'srt') await page.selectOption('#ask [name=code]', old);
            const got = await download(page, () => page.click('#askGo'));
            await got.saveAs(at('바꾼 것'));
            await page.click('#doneClose');
            const raw = new TextDecoder(old === 'euckr' ? 'utf-8' : 'utf-8').decode(old === 'euckr' ? execFileSync('iconv', ['-f', 'cp949', '-t', 'utf-8', at('바꾼 것')]) : fs.readFileSync(at('바꾼 것')));
            const has = RIGHT.every((c) => c.text.split('\n').every((line) => raw.includes(line)));
            const onTime = type === 'txt' ? !/\d\d:\d\d/.test(raw) : type === 'smi' ? [...raw.matchAll(/Start=(\d+)/g)].some(([, ms]) => Math.abs(ms / 1000 - RIGHT[1].from) < 0.05) : Math.abs(times(raw)[1] - RIGHT[1].from) < 0.05;
            check(`${kind} ${code} → ${type} ${old}`, has && onTime && got.suggestedFilename().normalize('NFC') === `원본 자막.${type}`, has ? got.suggestedFilename() : raw.slice(0, 120));
          }
        }
      }
    }
    const many = [put('1화.smi', smi(RIGHT)), put('2화.smi', encode(smi(RIGHT), 'cp949')), put('두 말.smi', both()), put('엉뚱.srt', '그냥 글'), put('1화.vtt', vtt(RIGHT))];
    await give(page, '[data-job=convert]', many);
    await page.click('#askGo');
    await page.waitForSelector('#done[open]');
    const info = `${await text(page, 'doneName')} ${await text(page, 'doneInfo')}`;
    await page.click('#doneClose');
    check('여러 개: 두 말은 나누고, 안 되는 것은 알리고, 나머지는 묶음으로', /5개/.test(info) && /1개는 바꾸지 못했어요.*엉뚱\.srt/.test(await text(page, 'why')), `${info} / ${await text(page, 'why')}`);
  },

  async edit(browser) {
    const page = await open(browser);
    const base = put('고칠 자막.srt', srt(RIGHT));
    const first = async () => times((await save(page)).bytes.toString('utf8'));
    for (const way of ['late', 'early']) {
      for (const [amount, by] of [['2.5', 2.5], ['1분 20초', 80], ['1:05', 65], ['0,3초', 0.3]]) {
        await edit(page, base);
        await page.click(`#ask label:has(input[value=${way}])`);
        await page.fill('#ask [name=amount]', amount);
        await page.click('#askGo');
        if (way === 'late' && by > 70.5) { check(`당기기 ${amount}: 자막이 다 없어지면 안 바꿈`, /그대로 두었어요/.test(await text(page, 'toast'))); continue; }
        const got = await first();
        const last = got.at(-1) - RIGHT.at(-1).from;
        check(`${way} ${amount}`, Math.abs(last - (way === 'late' ? -by : by)) < 0.01, last.toFixed(2));
      }
    }
    await edit(page, base);
    for (const wrong of ['', '많이']) { await page.fill('#ask [name=amount]', wrong); await page.click('#askGo'); check(`초를 '${wrong}'로 적으면 알림`, /적어 주세요/.test(await text(page, 'toast'))); if (!(await page.isVisible('#ask'))) await page.click('#shift'); }
    await page.click('#askCancel');
    await page.locator('#list button').nth(5).click();
    await page.click('#shift');
    await page.fill('#ask [name=amount]', '2');
    await page.click('#ask label:has(input[value=early])');
    await page.selectOption('#ask [name=range]', 'since');
    await page.click('#askGo');
    let got = await first();
    check('고른 줄부터 끝까지', Math.abs(got[4] - RIGHT[4].from) < 0.01 && Math.abs(got[5] - RIGHT[5].from - 2) < 0.01 && Math.abs(got[13] - RIGHT[13].from - 2) < 0.01);
    await page.click('#undo');
    for (const by of ['-0.5', '-0.1', '0.1', '0.5']) { await page.click(`[data-by="${by}"]`); await page.click('[data-by="0.5"]'); got = await first(); check(`${by}초 단추`, Math.abs(got[5] - RIGHT[5].from - by - 0.5) < 0.02); await page.click('#undo'); await page.click('#undo'); }
    check('되돌리면 처음과 같음', Math.abs((await first())[5] - RIGHT[5].from) < 0.01 && await page.isHidden('#undo'));

    const noisy = RIGHT.map((c, i) => ({ ...c, ...(i === 0 && { text: '[음악]' }), ...(i === 1 && { text: '(한숨) 철수: <i>여기</i>요' }), ...(i === 2 && { text: '♪ 노래 ♪' }), ...(i === 3 && { to: c.from + 0.2 }) }));
    await home(page);
    await give(page, '[data-job=polish]', put('시끄러운.srt', srt(noisy)));
    await page.click('#askGo');
    check('첫 화면에서 바로 효과음 지우기', /고치고|뺐어요/.test(await text(page, 'state')), await text(page, 'state'));
    for (let n = 0; n < 16; n += 1) {
      const what = ['notes', 'names', 'looks', 'short'].filter((_, k) => n & (1 << k));
      await edit(page, put('시끄러운.srt', srt(noisy)));
      await page.click('#askCancel');
      await page.click('#polish');
      for (const name of ['notes', 'names', 'looks', 'short']) await page.setChecked(`#ask [name=${name}]`, what.includes(name));
      await page.click('#askGo');
      const raw = (await save(page)).bytes.toString('utf8');
      const right = what.includes('notes') === !raw.includes('음악') && what.includes('notes') === !raw.includes('노래') && (what.includes('names') === !raw.includes('철수:') || !what.includes('notes')) && what.includes('looks') === !raw.includes('<i>');
      check(`다듬기 ${what.join('+') || '없음'}`, right && raw.includes('여기'), raw.slice(0, 160).replace(/\r\n/g, ' '));
    }

    await pair(page, 'auto', film('말 없는 영상.mkv', '-c:v', 'copy', '-af', 'volume=0'), put('손으로.srt', srt(moved((t) => t * 0.96 + 5))));
    const pin = async (i) => { await page.evaluate((t) => new Promise((ok) => { const p = document.querySelector('#player'); p.onseeked = ok; p.currentTime = t; }), RIGHT[i].from); await page.locator('#list li').nth(i).click({ position: { x: 200, y: 20 } }); };
    await page.click('#hand');
    await page.locator('#list button').nth(5).click();
    check('직접 맞추는 중에 시각을 누르면 영상만 감', Math.abs(await page.evaluate(() => document.querySelector('#player').currentTime) - (RIGHT[5].from * 0.96 + 4.4)) < 1.5 && /시각을 누르면/.test(await text(page, 'handSay')));
    await pin(0);
    check('직접 맞추는 중에는 글 고치는 칸이 안 열림', await page.evaluate(() => document.activeElement?.tagName !== 'P'));
    check('직접 맞추기 한 곳', /이 줄에 맞춰/.test(await text(page, 'handSay')));
    await pin(13);
    await page.click('#handEnd');
    check('직접 맞추기 두 곳: 빠르기까지', await gap(page) < 0.08, await text(page, 'state'));

    await page.locator('#list p').nth(2).fill('고친 글');
    await page.locator('#list p').nth(3).fill('');
    const raw = (await save(page)).bytes.toString('utf8');
    check('글 고치기와 줄 지우기', raw.includes('고친 글') && times(raw).length === RIGHT.length - 1);
    await page.click('#undo');
    await page.click('#undo');
    check('글 고친 것도 되돌림', (await page.locator('#list p').nth(2).innerText()).includes('설탕'));
    for (const [type, code] of [['smi', 'utf8'], ['smi', 'euckr'], ['srt', 'euckr'], ['vtt', 'utf8'], ['txt', 'utf8']]) { const one = await save(page, type, code, '새/이름: 1화?'); check(`저장 ${type} ${code}`, one.name === `새_이름_ 1화_.${type}` && one.bytes.length > 300, one.name); }

    await edit(page, put('두 말.smi', both()));
    await page.click('#askCancel');
    check('두 말이 든 SMI: 한국어 먼저', (await text(page, 'list')).includes('식빵'));
    await page.click('[data-by="0.5"]');
    await page.selectOption('#tongue', '1');
    const english = (await save(page)).bytes.toString('utf8');
    check('다른 말로 바꾸고, 같이 옮겨짐', english.includes('Line at') && Math.abs(times(english)[1] - RIGHT[1].from - 0.5) < 0.01);
    await edit(page, put('긴 자막.srt', srt(Array.from({ length: 3000 }, (_, i) => ({ from: i * 2.4, to: i * 2.4 + 2, text: `${i + 1}번째 말` })))));
    await page.click('#askCancel');
    const began = Date.now();
    await page.click('[data-by="0.1"]');
    check('3000줄도 바로 움직임', Date.now() - began < 1500, `${Date.now() - began}ms`);
  },

  async merge(browser) {
    const page = await open(browser);
    const english = (move) => moved(move).map((c, i) => ({ ...c, text: `English line ${i + 1}` }));
    for (const [how, move] of Object.entries({ '같은 때': (t) => t, '9초 늦음': (t) => t + 9, '빠르기 다름': (t) => t * 0.96 })) {
      for (const [k1, k2] of [['srt', 'srt'], ['smi', 'vtt'], ['ass', 'smi']]) {
        const make = { srt, smi, vtt, ass };
        await pair(page, 'merge', put(`한글.${k1}`, make[k1](RIGHT)), put(`영어.${k2}`, make[k2](english(move))));
        const raw = (await save(page)).bytes.toString('utf8').replace(/\r/g, '');
        const good = RIGHT.filter((c, i) => raw.includes(`${c.text}\nEnglish line ${i + 1}\n`)).length;
        check(`${k1}+${k2} ${how}`, good >= RIGHT.length - 1 && times(raw).length <= RIGHT.length + 1, `${good}쌍, ${await text(page, 'state')}`);
      }
    }
  },

  async out(browser) {
    const page = await open(browser);
    const [ko, en] = [put('k.srt', srt(RIGHT)), put('e.srt', srt(RIGHT.map((c, i) => ({ ...c, text: `English ${i}` }))))];
    for (const codec of ['srt', 'ass', 'webvtt']) {
      const file = at(`안에 ${codec}.mkv`);
      ff('-i', SAMPLE, '-i', en, '-i', ko, '-map', '0', '-map', '1', '-map', '2', '-c', 'copy', '-c:s', codec, '-metadata:s:s:0', 'language=eng', '-metadata:s:s:1', 'language=kor', file);
      await home(page);
      await give(page, '[data-job=takeOut]', file);
      await working(page);
      const names = await page.locator('#tongue option').allInnerTexts();
      check(`꺼내기 ${codec}`, names[0].startsWith('한국어') && names[1].startsWith('영어') && await gap(page) < 0.05, names.join());
    }
    const one = at('하나.mkv');
    ff('-i', SAMPLE, '-i', ko, '-map', '0', '-map', '1', '-c', 'copy', '-c:s', 'srt', one);
    const cut = put('받다 만.mkv', fs.readFileSync(one).subarray(0, Math.round(fs.statSync(one).size * 0.6)));
    await home(page);
    await give(page, '[data-job=takeOut]', cut);
    await working(page);
    check('받다 만 영상은 있는 데까지', await page.locator('#list li').count() > 4);
    for (const [name, file, why] of [['자막 없는 mkv', film('none.mkv', '-c', 'copy'), '따로 든 자막이 없어요'], ['mp4', SAMPLE, 'MKV 영상에서만'], ['자막 파일', ko, 'MKV 영상에서만']]) {
      await home(page);
      await give(page, '[data-job=takeOut]', file);
      await working(page);
      check(`꺼낼 수 없음: ${name}`, await page.isVisible('#why') && (await text(page, 'why')).includes(why));
    }
  },

  async burn(browser) {
    const page = await open(browser);
    await pair(page, 'burn', SAMPLE, put('좋은.srt', srt(RIGHT)));
    check('첫 화면에서 새기기: 바로 글씨 모양을 고름', await page.isChecked('#ask input[value=mp4]') && await page.isVisible('#ask [name=look]') && await text(page, 'state').then((s) => !/맞췄|당겼|늦췄/.test(s)));
    await page.click('#askCancel');
    await page.click('#save');
    check('저장하기는 자막 파일부터', await page.isChecked('#ask input[value=srt]'));
    await page.click('#askCancel');
    await home(page);
    await page.click('[data-job=burn]');
    await give(page, '#one', put('좋은.srt', srt(RIGHT)));
    await page.waitForSelector('#why:not([hidden])');
    check('영상 칸에 자막', /영상을 넣어/.test(await text(page, 'why')), await text(page, 'why'));
    const short = [film('wide.mp4', '-t', '6', '-vf', 'scale=640:360', '-c:a', 'copy'), film('tall.mp4', '-t', '6', '-vf', 'scale=640:360,crop=202:360', '-c:a', 'copy')];
    const file = put('짧은.srt', srt([{ from: 0.2, to: 5, text: '자막을 입힌 <i>모습</i>\n둘째 줄' }]));
    for (const movie of short) {
      const [w] = [path.basename(movie, '.mp4')];
      await edit(page, file);
      await page.click('#askCancel');
      await give(page, '#addFilm', movie);
      await page.waitForFunction(() => document.querySelector('#player').videoWidth > 0, null, { timeout: 60000 });
      await quiet(page);
      for (const look of ['edge', 'yellow', 'band']) {
        for (const size of ['0.8', '1', '1.3']) {
          for (const place of ['low', 'middle', 'high']) {
            await page.click('#save');
            await page.click('#ask label:has(input[value=mp4])');
            for (const [key, value] of Object.entries({ look, size, place })) await page.selectOption(`#ask [name=${key}]`, value);
            const got = await download(page, () => page.click('#askGo'), 200000);
            const to = at(`새김-${w}-${look}-${size}-${place}.mp4`);
            await got.saveAs(to);
            await page.click('#doneClose');
            const pixels = execFileSync('ffmpeg', ['-v', 'error', '-ss', '2', '-i', to, '-frames:v', '1', '-vf', 'scale=20:30,format=gray', '-f', 'rawvideo', '-']);
            const plain = execFileSync('ffmpeg', ['-v', 'error', '-ss', '2', '-i', movie, '-frames:v', '1', '-vf', 'scale=20:30,format=gray', '-f', 'rawvideo', '-']);
            const rows = Array.from({ length: 30 }, (_, y) => Array.from({ length: 20 }, (__, x) => Math.abs(pixels[y * 20 + x] - plain[y * 20 + x])).reduce((a, b) => a + b));
            const spot = rows.indexOf(Math.max(...rows)) / 30;
            const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type:format=duration', '-of', 'csv=p=0', to], { encoding: 'utf8' });
            check(`새기기 ${w} ${look} ${size} ${place}`, Math.max(...rows) > 60 && { low: spot > 0.55, middle: spot > 0.3 && spot < 0.7, high: spot < 0.45 }[place] && /audio/.test(probe) && Math.abs(Number(probe.trim().split('\n').at(-1)) - 6) < 0.3, `${spot.toFixed(2)} ${Math.max(...rows)}`);
          }
        }
      }
    }
  },

  async wrong(browser) {
    const page = await open(browser);
    const good = put('좋은.srt', srt(RIGHT));
    const files = { '빈.srt': ['', '빈 파일'], '글.txt': ['그냥 글입니다', '자막 시각을 찾지 못했어요'], '사진.srt': [Buffer.from([0x89, 0x50, 0, 1, 2, 3]), '자막 파일이 아니에요'], '묶음.zip': ['PK', '압축 파일'], '그림.sup': ['PG', '그림으로 된'], '그림.sub': [Buffer.from([0, 0, 1, 0xba, 0]), '그림으로 된'] };
    for (const [name, [body, why]] of Object.entries(files)) {
      for (const job of ['shift', 'auto', 'merge', 'convert']) {
        await home(page);
        if (job === 'shift') { await give(page, '[data-job=shift]', put(name, body)); await working(page); } else if (job === 'convert') { await give(page, '[data-job=convert]', put(name, body)); await page.click('#askGo'); await page.waitForSelector('#why:not([hidden])'); } else { await page.click(`[data-job=${job}]`); await give(page, '#two', put(name, body)); await page.waitForSelector('#why:not([hidden])'); }
        check(`${name} → ${job}`, (await text(page, 'why')).includes(why), await text(page, 'why'));
      }
    }
    await home(page);
    await give(page, '[data-job=shift]', SAMPLE);
    await working(page);
    check('자막 자리에 영상', /영상이나 소리 파일/.test(await text(page, 'why')));
    await pair(page, 'auto', put('깨진.mp4', fs.readFileSync(SAMPLE).subarray(0, 90000)), good);
    check('중간에 끊긴 영상: 까닭을 알림', /중간에 끝나서|깨졌/.test(`${await text(page, 'state').catch(() => '')}${await text(page, 'why').catch(() => '')}`), await text(page, 'state').catch(() => ''));
    const long = at('긴.mp4');
    if (!fs.existsSync(long)) ff('-stream_loop', '60', '-i', SAMPLE, '-c', 'copy', long);
    await home(page);
    await page.click('[data-job=auto]');
    await give(page, '#two', good);
    await page.waitForFunction(() => document.querySelector('#two').classList.contains('is-in'));
    await give(page, '#one', long);
    await page.waitForFunction(() => /듣는 중 [1-9]/.test(document.querySelector('#busyText').textContent), null, { timeout: 60000 });
    await page.click('#busyStop');
    await quiet(page);
    check('듣다가 그만두면 고르던 화면으로, 다시 시작할 단추', await page.isVisible('#pairGo') && await page.isHidden('#work'));
    await give(page, '#one', [SAMPLE, good]);
    await working(page);
    check('그만둔 뒤 둘을 한꺼번에 골라도 됨', await page.isVisible('#work'));
  },

  async phone(browser) {
    for (const [name, option] of [['phone', devices['Galaxy S9+']], ['small', { ...devices['Galaxy S9+'], viewport: { width: 320, height: 568 } }], ['pc', undefined]]) {
      const page = await open(browser, option);
      const shot = (step) => page.screenshot({ path: at(`${name}-${step}.png`) });
      const wide = async (step) => check(`${name} ${step}: 옆으로 안 넘침`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await shot('1'); await wide('첫 화면');
      await page.click('[data-job=auto]'); await shot('2'); await wide('고르기'); await page.click('#pairBack');
      await page.click('[data-job=burn]');
      check(`${name} 아래쪽 칸을 눌러도 첫 칸이 보임`, await page.evaluate(() => { const r = document.querySelector('#one').getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight - 60; }));
      await page.click('#pairBack');
      await page.click('#trySample');
      await page.waitForFunction(() => /당겼어요/.test(document.querySelector('#state').textContent), null, { timeout: 60000 });
      await page.waitForTimeout(400); await shot('3'); await wide('맞춘 뒤');
      await page.locator('#list button').nth(1).click();
      await page.mouse.wheel(0, 300);
      const before = await page.evaluate(() => scrollY);
      await page.waitForTimeout(1500);
      check(`${name} 목록을 넘기는 동안 저절로 안 움직임`, await page.evaluate(() => scrollY) >= before);
      await page.locator('#list button').nth(6).click();
      await page.waitForFunction(() => document.querySelector('#over').textContent.includes('얇은 막'), null, { timeout: 8000 }).catch(() => {});
      check(`${name} 누른 줄의 자막이 영상 위에`, (await text(page, 'over').catch(() => '')).includes('얇은 막'));
      check(`${name} 누른 줄이 보임`, await page.evaluate(() => { const r = document.querySelector('.is-now')?.getBoundingClientRect(); const top = document.querySelector('.sy-top').getBoundingClientRect().bottom; return r && r.top >= top - 4 && r.bottom < innerHeight; }));
      await shot('4');
      check(`${name} 저장`, await gap(page) < 0.3);
      await page.click('#save'); await shot('5'); await wide('저장 창');
    }
  },
};

(async () => {
  const browser = await chromium.launch();
  for (const [name, job] of Object.entries(JOBS)) {
    if (only && !only.split(',').includes(name)) continue;
    console.log('---', name);
    try { await job(browser); } catch (e) { check(`${name} 끝까지`, false, e.message.slice(0, 600)); }
  }
  await browser.close();
  console.log(bad ? `${bad}개 나쁨` : '모두 좋음');
  process.exit(bad ? 1 : 0);
})();
