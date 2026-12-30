// 그래프 만들기를 실제 브라우저로 모두 눌러 봄: LC_ALL=C.UTF-8 node automation/chart_walk.cjs <주소> <결과 폴더> [every|saves|paste|files|edit|phone]
// every: 드문 표 × 종류 7 × 모양 4 × 글씨 3 × 숫자 3 × 색 쓰는 법 을 모두 그려 글이 잘리거나 겹치지 않는지 셈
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
const run = (tool, args) => execFileSync(tool, args, { maxBuffer: 1e9, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
const KINDS = ['bar', 'side', 'stack', 'share', 'line', 'pie', 'race'];
const SHAPES = { wide: 16 / 9, box: 4 / 3, square: 1, tall: 9 / 16 };

async function open(browser, options = { viewport: { width: 1366, height: 860 } }) {
  const { defaultBrowserType, ...rest } = options;
  const context = await browser.newContext({ ...rest, acceptDownloads: true, locale: 'ko-KR' });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(url).origin }).catch(() => {});
  const page = await context.newPage();
  page.touch = Boolean(rest.hasTouch);
  page.on('pageerror', (e) => check('화면 오류', false, e.message));
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  return page;
}
const quiet = (page) => page.waitForFunction(() => !document.querySelector('#busy').open, null, { timeout: 240000 });
const start = async (page, kind) => { if (await page.isHidden('#start')) await page.click('#home'); await page.click(`.gr-kinds [data-kind=${kind === 'share' ? 'stack' : kind}]`); if (kind === 'share') await page.click('#kinds [data-kind=share]'); await page.waitForTimeout(80); };
const openLooks = async (page) => { if (!(await page.evaluate(() => document.querySelector('#looks').open))) await page.click('#looks summary'); };
/** 진짜 붙여 넣기처럼 */
const paste = (page, text, html = '', target = 'body') => page.evaluate(([t, h, q]) => { const d = new DataTransfer(); d.setData('text/plain', t); if (h) d.setData('text/html', h); document.querySelector(q).dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, [text, html, target]);
const grid = (page) => page.evaluate(() => [...document.querySelectorAll('#sheet tr')].map((r) => [...r.querySelectorAll('input')].map((i) => i.value)).filter((r) => r.some(Boolean)));
const kindNow = (page) => page.evaluate(() => document.querySelector('#kinds [aria-pressed=true]')?.dataset.kind);
const look = (page) => page.evaluate(() => { const c = document.querySelector('#view'); return `${c.width}x${c.height}:${c.getContext('2d').getImageData(0, 0, c.width, c.height).data.reduce((a, v, i) => (a * 31 + v * (i % 7 + 1)) >>> 0, 7)}`; });
const settled = (page) => page.waitForTimeout(450);
const LONG = ['움직이는 영상', '움짤']; // 다 된 뒤 창을 띄우는 것. 나머지는 컴퓨터면 바로 저장
async function save(page, name) {
  await page.click('#save');
  const pick = async () => { await page.click(`#howList button:has(b:text-is("${name}"))`); await quiet(page); };
  let got;
  if (LONG.includes(name) || page.touch) got = await download(page, pick, 240000);
  else { const wait = page.waitForEvent('download', { timeout: 60000 }); await pick(); got = await wait; } // 창 없이 바로 저장
  const file = at(got.suggestedFilename().normalize('NFC'));
  await got.saveAs(file);
  if (await page.isVisible('#done')) await page.click('#doneClose'); else check(`${name} 바로 저장하고 알려 줌`, /저장했어요/.test(await page.textContent('#toast')));
  return file;
}

/* ---------- 모든 조합을 그려 봄 ---------- */
async function every(browser) {
  const page = await open(browser);
  const result = await page.evaluate(async ([kinds, shapes]) => {
    const base = new URL([...document.scripts].find((s) => /tools\/chart\/js\/app\.js/.test(s.src)).src);
    const load = (f) => import(new URL(`${f}${base.search}`, base));
    const [d, s, w] = await Promise.all(['data.js', 'shape.js', 'draw.js'].map(load));
    const rows = (names, heads, f) => [['', ...heads], ...names.map((n, i) => [n, ...heads.map((_, k) => { const v = f(i, k); return v === null ? '' : String(v); })])];
    const N = (n, word) => Array.from({ length: n }, (_, i) => `${word}${i + 1}`);
    const months = Array.from({ length: 12 }, (_, i) => `${i + 1}월`);
    const TABLES = {
      하나: rows(['가'], ['값'], () => 7), 둘: rows(['가', '나'], ['값'], (i) => i + 1), 모두영: rows(N(4, '가'), ['값'], () => 0), 음수만: rows(N(5, '항목'), ['값'], (i) => -5 - i * 7),
      섞임: rows(N(6, '항목'), ['올해', '작년'], (i, k) => (i % 2 ? -1 : 1) * (i + 1) * (k + 3.5)), 빈칸: rows(N(6, '항목'), ['ㄱ', 'ㄴ', 'ㄷ'], (i, k) => ((i + k) % 3 ? i * 10 + k : null)), 첫칸만: rows(N(5, '항목'), ['ㄱ', 'ㄴ'], (i, k) => (i || k ? null : 3)),
      큰수: rows(N(5, '지역'), ['예산'], (i) => 123456789012 * (i + 1)), 조: rows(N(4, '나라'), ['빚'], (i) => 1.2e15 * (i + 1)), 작은수: rows(N(5, '시료'), ['농도'], (i) => 0.00012 * (i + 1)), 소수: rows(N(5, '과목'), ['평균', '편차'], (i, k) => (71.234 + i * 3.1) / (k * 6 + 1)), 하나만큼: rows(N(6, '팀'), ['값'], (i) => (i ? 3 : 98000)),
      긴이름: rows(['우리 동네에서 가장 오래된 전통 시장', '아주아주아주아주아주아주긴한낱말로된이름', 'International Business Machines', '짧음', '서울특별시 강남구 테헤란로 일대'], ['응답'], (i) => 12 + i * 9), 긴갈래: rows(['1분기', '2분기', '3분기'], ['가격이 부담스럽지 않아서', '주차장이 넓고 편해서', '직원이 친절하고 설명을 잘해서', '아이와 함께 오기 좋아서', '기타'], (i, k) => 10 + i * 3 + k * 5),
      월한줄: rows(months, ['방문'], (i) => 1200 + i * 230 + (i % 3) * 400), 월셋: rows(months, ['서울', '부산', '대구'], (i, k) => Math.round(300 + 200 * Math.sin(i / 2 + k * 1.7) + k * 90)), 월여덟: rows(months, N(8, '지점'), (i, k) => 100 + ((i * 37 + k * 53) % 200)), 갈래열둘: rows(['2023', '2024', '2025'], N(12, '제품'), (i, k) => 20 + ((i * 17 + k * 29) % 60)),
      날짜육십: rows(Array.from({ length: 60 }, (_, i) => `2026-${String(1 + Math.floor(i / 30)).padStart(2, '0')}-${String((i % 30) + 1).padStart(2, '0')}`), ['걸음'], (i) => 6000 + Math.round(2500 * Math.sin(i / 5))), 줄삼십: rows(N(30, '지역 이름 '), ['값'], (i) => 900 - i * 23), 줄이백: rows(N(200, '줄'), ['값'], (i) => (i * 7919) % 997), 해스물: rows(Array.from({ length: 20 }, (_, i) => String(2006 + i)), N(15, '나라'), (i, k) => 50 + ((i * 31 + k * 47) % 300) + i * k), 같은값: rows(N(5, '가'), ['값', '둘'], () => 50), 빈표: [['', '값']], 이름없음: rows(['', '', ''], ['', ''], (i, k) => i + k + 1),
      그림글자: rows(['🍎 사과', '👨‍👩‍👧 가족', '한자 漢字', '<b>굵게</b>'], ['값 & "따옴표"'], (i) => i * 4 + 3),
    };
    const HEADS = [{}, { title: '제목', unit: '만 원', source: '통계청' }, { title: '제목이 아주 길어서 두 줄이나 세 줄로 넘어가야 하는 그래프입니다. 그래도 그림 밖으로 나가면 안 됩니다', unit: '1인당 평균 킬로그램', source: '통계청 「가계동향조사」 2026년 3분기, 우리 회사에서 다시 셈한 값이며 소수점 아래는 반올림' }];
    const wrong = [];
    const say = (what, why) => { if (wrong.length < 40) wrong.push(`${what} → ${why}`); };
    let count = 0;
    for (const [name, table] of Object.entries(TABLES)) for (const kind of kinds) {
      const data = d.toData(kind === 'race' ? d.raceGrid(table) : table);
      for (const shape of shapes) for (const big of [1, 1.25, 1.55]) for (const values of ['auto', 'on', 'off']) {
        count += 1;
        const n = (Math.imul(count, 2654435761) >>> 8) & 0xffff; // 고르는 것끼리 늘 같이 다니지 않게 섞음
        const chart = { kind, shape, big, values, paper: n % 2 ? 'light' : 'dark', tone: ['many', 'one', 'gray'][n % 3], hue: n % 8, sort: ['', 'big', 'small'][n % 3], fill: n % 2 === 0, zero: n % 5 !== 0, solid: n % 4 === 0, col: n % 3, top: [5, 8, 10, 12][n % 4], focus: n % 7 ? null : { row: data.rows[0], ...(n % 2 && { col: data.series[0]?.at }) }, ordered: kind === 'line' || d.timeLike(data.labels), ...HEADS[n % 3] };
        const what = [name, kind, shape, big, values, `제목${n % 3}`, chart.sort, chart.tone].join(' ');
        try {
          for (const t of kind === 'race' ? [0, 0.37, 1] : [0, 0.4, 1]) {
            const pic = s.layout(chart, data, w.measure, t);
            const flat = JSON.stringify(pic.ops);
            if (/null|NaN|Infinity/.test(flat.replace(/"text":"[^"]*"/g, ''))) { say(what, '셈이 깨짐(NaN)'); break; }
            const c = new OffscreenCanvas(64, Math.max(1, Math.round((64 * pic.H) / pic.W)));
            w.paint(c.getContext('2d'), pic, c.width, c.height);
            const words = pic.ops.filter((o) => o.op === 'text' && o.text && (o.alpha ?? 1) > 0.9).map((o) => { const wide = w.measure(o.text, o.size, o.bold); const x0 = o.align === 'center' ? o.x - wide / 2 : o.align === 'right' ? o.x - wide : o.x; return { t: o.text, turn: o.turn, z: o.size, x0, x1: x0 + wide, y0: o.y - o.size * 0.72, y1: o.y + o.size * 0.06 }; });
            const out = words.find((b) => !b.turn && (b.x0 < -2 || b.x1 > pic.W + 2 || b.y0 < -2 || b.y1 > pic.H + 2));
            if (out) { say(what, `그림 밖으로 나감 '${out.t}' (${Math.round(out.x0)}~${Math.round(out.x1)}/${pic.W}, ${Math.round(out.y1)}/${pic.H})`); break; }
            if (words.some((b) => b.z < Math.min(pic.W, pic.H) * 0.0095)) { say(what, `글씨가 너무 작음 ${Math.min(...words.map((b) => b.z)).toFixed(1)}`); break; }
            if (t === 1) {
              const still = kind === 'race' ? [] : words.filter((b) => !b.turn);
              const hit = still.flatMap((a, i) => still.slice(i + 1).filter((b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1.5 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1.5).map((b) => `'${a.t}'와 '${b.t}'`))[0];
              if (hit) { say(what, `글이 겹침 ${hit}`); break; }
              const svg = new DOMParser().parseFromString(w.toSvg(pic), 'image/svg+xml');
              if (svg.querySelector('parsererror')) { say(what, 'SVG 가 깨짐'); break; }
            }
          }
        } catch (e) { say(what, e.message); }
      }
    }
    return { count, wrong };
  }, [KINDS, Object.keys(SHAPES)]);
  check(`모든 조합 ${result.count.toLocaleString()}가지 (표 × 종류 × 모양 × 글씨 × 숫자)`, !result.wrong.length, `${result.wrong.length}가지+\n  ${result.wrong.join('\n  ')}`);
  await page.close();
}

/* ---------- 종류 × 저장 ---------- */
const readPpt = (file) => JSON.parse(run('python3', ['-c', `
import sys, json
from pptx import Presentation
s = Presentation(sys.argv[1]).slides[0]
c = [x.chart for x in s.shapes if x.has_chart][0]
print(json.dumps({'type': str(c.chart_type), 'cats': [str(x) for x in c.plots[0].categories], 'series': [[x.name, list(x.values)] for x in c.plots[0].series], 'text': [x.text_frame.text for x in s.shapes if x.has_text_frame]}, ensure_ascii=False))`, file]));
const RULES = '/mnt/skills/public/pptx/scripts/office/validate.py';
async function saves(browser) {
  const page = await open(browser);
  for (const kind of KINDS) for (const [shape, ratio] of Object.entries(SHAPES)) {
    await start(page, kind);
    await openLooks(page);
    await page.selectOption('#shape', shape);
    await page.fill('#title', `${kind} ${shape}`);
    const race = kind === 'race';
    const list = shape === 'wide' ? (race ? ['마지막 장면 그림', '움직이는 영상', '움짤'] : ['그림', '파워포인트', '움직이는 영상', '움짤', '바탕이 투명한 그림', '크게 늘려도 선명한 그림 (SVG)']) : race ? ['마지막 장면 그림', '움직이는 영상'] : ['그림', '크게 늘려도 선명한 그림 (SVG)', '움직이는 영상'];
    if (race) await page.selectOption('#seconds', shape === 'wide' ? '0' : '10');
    for (const name of list) {
      const label = `${kind} ${shape} ${name}`;
      const file = await save(page, name);
      if (file.endsWith('.png')) { const [w, h] = run('identify', ['-format', '%w %h', file]).split(' ').map(Number); const alpha = run('identify', ['-format', '%[opaque]', file]).trim().toLowerCase(); check(label, Math.abs(w / h - ratio) < 0.01 && Math.max(w, h) === 2560 && (name.includes('투명') === (alpha === 'false')), `${w}x${h} 불투명 ${alpha}`); }
      else if (file.endsWith('.svg')) { const text = fs.readFileSync(file, 'utf8'); check(label, text.includes(`${kind} ${shape}`) && !/NaN|undefined/.test(text), text.slice(0, 200)); }
      else if (file.endsWith('.pptx')) { const p = readPpt(file); const want = (await grid(page)); const total = want.slice(1).reduce((n, r) => n + r.slice(1).reduce((m, c) => m + Number(c), 0), 0); const got = p.series.reduce((n, [, v]) => n + v.reduce((m, c) => m + (c ?? 0), 0), 0); check(`${label} (숫자 그대로)`, Math.abs(total - got) < 1e-6 && p.text.includes(`${kind} ${shape}`), JSON.stringify(p).slice(0, 300)); if (fs.existsSync(RULES)) { let says = ''; try { says = run('python3', [RULES, file]); } catch (e) { says = String(e.stdout ?? e); } check(`${label} (파워포인트 규격)`, /PASSED/.test(says), says.slice(0, 300)); } }
      else {
        const info = JSON.parse(run('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=width,height,nb_read_frames,codec_name,pix_fmt:format=duration', '-of', 'json', file]));
        const s = info.streams[0];
        const long = Number(info.format.duration);
        check(`${label} ${s.width}x${s.height} ${long.toFixed(1)}초 ${(fs.statSync(file).size / 1e6).toFixed(1)}MB`, Math.abs(s.width / s.height - ratio) < 0.02 && long > 3 && long < 62 && s.width % 2 === 0 && s.height % 2 === 0 && Number(s.nb_read_frames) > 30, JSON.stringify(info));
        const shot = at('끝 장면.png'); run('ffmpeg', ['-y', '-v', 'error', '-sseof', '-0.3', '-i', file, '-frames:v', '1', shot]);
        check(`${label} 끝 장면이 비지 않음`, Number(run('convert', [shot, '-colorspace', 'Gray', '-format', '%[standard-deviation]', 'info:'])) > 1500, '빈 화면');
      }
    }
  }
  // 만드는 중에 그만두기
  await start(page, 'race'); await page.selectOption('#seconds', '60'); await page.click('#save'); await page.click('#howList button >> nth=0'); await page.waitForSelector('#busy[open]'); await page.waitForTimeout(700); await page.click('#busyStop'); await quiet(page);
  check('만들다 그만두기', !(await page.isVisible('#done')) && !(await page.isVisible('#busy')));
  await page.close();
}

/* ---------- 붙여 넣기 ---------- */
async function pastes(browser) {
  const page = await open(browser);
  const CASES = [
    ['엑셀에서 복사', '지점\t매출\n서울\t1,200\n부산\t900\n대구\t700', '', 'bar', [['지점', '매출'], ['서울', '1,200'], ['부산', '900'], ['대구', '700']]],
    ['달마다 두 줄', '월\t올해\t작년\n1월\t10\t8\n2월\t12\t9\n3월\t15\t11\n4월\t11\t10\n5월\t9\t12', '', 'line', null],
    ['비율은 원으로', '항목\t비율\n식비\t40%\n주거\t35%\n기타\t25%', '', 'pie', null],
    ['띄어 적은 글', '사과 120\n배 80\n감 45', '', null, null],
    ['쉼표로 나눈 글', '이름,점수\n철수,80\n영희,95', '', null, null],
    ['원·만 단위', '품목\t금액\n라면\t3,500원\n김밥\t4,000원\n떡볶이\t5,500원', '', null, null],
    ['합계 줄은 뺌', '지점\t매출\n서울\t100\n부산\t50\n합계\t150', '', null, (g) => !JSON.stringify(g).includes('합계')],
    ['제목·단위 줄', '2026년 지점별 매출\n(단위: 만원)\n지점\t매출\n서울\t100\n부산\t50', '', null, null, async () => (await page.inputValue('#title')).includes('지점별 매출') && ((await page.inputValue('#unit')) + (await page.getAttribute('#unit', 'placeholder'))).includes('만원')],
    ['가로로 놓인 달', '구분\t1월\t2월\t3월\t4월\t5월\n서울\t1\t2\t3\t4\t5\n부산\t2\t3\t4\t5\t6', '', 'line', (g) => g[1][0] === '1월'],
    ['웹 표 (합친 칸)', '지역 인구 서울 940 부산 330', '<table><tr><th rowspan="1">지역</th><th>인구</th></tr><tr><td>서울</td><td>940</td></tr><tr><td>부산</td><td>330</td></tr></table>', null, [['지역', '인구'], ['서울', '940'], ['부산', '330']]],
    ['빼기·괄호 음수', '항목\t증감\n가\t△12\n나\t(5)\n다\t-3\n라\t▲7', '', null, null],
  ];
  for (const from of ['start', 'work', 'box']) for (const [name, text, html, kind, want, more] of CASES) {
    if (await page.isHidden('#start')) await page.click('#home');
    await page.evaluate(() => localStorage.clear());
    if (from !== 'start') await start(page, 'bar');
    if (from === 'box') { await page.click('#pasteOpen'); await paste(page, text, html, '#pasteText'); if (await page.isVisible('#paste')) { await page.fill('#pasteText', text); await page.click('#pasteGo'); } } else await paste(page, text, html);
    await page.waitForSelector('#work:not([hidden])');
    await settled(page);
    const g = await grid(page);
    const ok = (typeof want === 'function' ? want(g) : !want || JSON.stringify(g) === JSON.stringify(want)) && (!kind || from !== 'start' || (await kindNow(page)) === kind) && (!more || (await more()));
    check(`붙여 넣기 ${from} ${name}`, ok && !(await page.isVisible('#example')) && !(await page.isVisible('#sheetNote')) && !(await page.isVisible('#pick')), `${await kindNow(page)} ${JSON.stringify(g)} ${await page.textContent('#sheetNote')}`);
  }
  // 긴 자료: 쓸 칸 고르기
  if (await page.isHidden('#start')) await page.click('#home');
  const people = ['날짜\t지점\t담당\t금액\t수량', ...Array.from({ length: 300 }, (_, i) => `2026-01-${String((i % 28) + 1).padStart(2, '0')}\t${['서울', '부산', '대구'][i % 3]}\t담당${i % 7}\t${1000 + i}\t${i % 5}`)].join('\n');
  await paste(page, people);
  await page.waitForSelector('#pick[open]');
  check('긴 자료는 쓸 칸을 물어봄', (await page.$$eval('#pickLabel option', (o) => o.length)) === 5);
  for (const [label, how, want] of [['지점', 'sum', 3], ['담당', 'mean', 7], ['지점', 'count', 3], ['날짜', 'sum', 28]]) {
    if (!(await page.isVisible('#pick'))) await page.click('#rePick');
    await page.selectOption('#pickLabel', { label }); await page.selectOption('#pickHow', how);
    if (how !== 'count') for (const box of await page.$$('#pickList label')) { const word = (await box.textContent()).trim(); await box.$('input').then((i) => i.setChecked(word === '금액')); }
    await page.click('#pickGo'); await settled(page);
    const g = await grid(page);
    const all = Array.from({ length: 300 }, (_, i) => ({ 지점: ['서울', '부산', '대구'][i % 3], 담당: `담당${i % 7}`, 날짜: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`, v: 1000 + i }));
    const mine = all.filter((x) => x[label] === g[1][0]);
    const sum = mine.reduce((n, x) => n + x.v, 0);
    const right = how === 'count' ? mine.length : how === 'mean' ? sum / mine.length : sum;
    check(`모으기 ${label} ${how}`, g.length === want + 1 && Math.abs(Number(g[1][1]) - right) < 0.001, `${JSON.stringify(g.slice(0, 3))} ${right}`);
  }
  for (const [name, text] of [['숫자 없는 글', '안녕\t하세요\n반갑\t습니다'], ['빈 글', '   ']]) { await page.click('#home'); await start(page, 'bar'); await page.click('#pasteOpen'); await page.fill('#pasteText', text); await page.click('#pasteGo'); check(`${name}은 까닭을 알림`, (await page.isVisible('#toast')) && (await page.isVisible('#paste')), await page.textContent('#toast')); await page.click('#pasteNo'); }
  await page.close();
}

/* ---------- 파일 ---------- */
function samples() {
  const file = at('파일'); fs.mkdirSync(file, { recursive: true });
  run('python3', ['-c', `
import sys, datetime
from openpyxl import Workbook
d = sys.argv[1]
b = Workbook(); s = b.active; s.title = '매출'
for r in [['지점', '매출', '비용'], ['서울', 1200.5, 300], ['부산', 900, 250], ['대구', 700, 200], ['합계', 2800.5, 750]]: s.append(r)
b.save(d + '/하나.xlsx')
t = b.create_sheet('달마다'); t.append(['월', '방문']); [t.append([datetime.date(2026, m, 1), m * 100]) for m in range(1, 7)]
h = b.create_sheet('숨김'); h.append(['a', 1]); h.sheet_state = 'hidden'
b.save(d + '/여러 시트.xlsx')
b = Workbook(); s = b.active; s['A1'] = '2026년 지점 실적'; s['B2'] = '(단위: 천원)'
for r in [['지점', '실적'], ['강남', 10], ['홍대', 20], ['신촌', 15]]: s.append(r)
b.save(d + '/제목 있는 표.xlsx')
b = Workbook(); s = b.active; s.append(['날짜', '지점', '담당', '금액'])
for i in range(5000): s.append([datetime.date(2026, 1, 1) + datetime.timedelta(i % 365), ['서울', '부산', '대구', '광주'][i % 4], '담당%d' % (i % 9), 1000 + i])
b.save(d + '/긴 장부.xlsx')
b = Workbook(); b.save(d + '/빈 것.xlsx')
open(d + '/옛글자.csv', 'wb').write('지역,인구\\r\\n서울,940\\r\\n부산,330\\r\\n'.encode('cp949'))
open(d + '/새글자.csv', 'wb').write('\\ufeff지역,인구\\n서울,940\\n부산,330\\n'.encode('utf8'))
open(d + '/깨진 것.xlsx', 'wb').write(b'PK\\x03\\x04 nothing')`, file]);
  try { run('soffice', [`-env:UserInstallation=file://${require('os').tmpdir()}/soffice-${process.pid}`, '--headless', '--convert-to', 'xls', '--outdir', file, path.join(file, '하나.xlsx')]); } catch { /* 없으면 넘어감 */ }
  return file;
}
async function files(browser) {
  const folder = samples();
  const page = await open(browser);
  const give = async (name) => { const [box] = await Promise.all([page.waitForEvent('filechooser'), page.click((await page.isVisible('#openFirst')) ? '#openFirst' : '#openFile')]); await box.setFiles(path.join(folder, name)); await page.waitForTimeout(200); await quiet(page); await page.waitForTimeout(300); };
  for (const from of ['start', 'work']) for (const [name, test] of [
    ['하나.xlsx', async (g) => g.length === 4 && g[1][1].replace(',', '') === '1200.5'], ['하나.xls', async (g) => g.length === 4], ['옛글자.csv', async (g) => g[1][0] === '서울' && g.length === 3], ['새글자.csv', async (g) => g[0][0] === '지역' && g.length === 3],
    ['제목 있는 표.xlsx', async (g) => g[0].join() === '지점,실적' && (await page.inputValue('#title')).includes('지점 실적')],
  ]) {
    if (!fs.existsSync(path.join(folder, name))) continue;
    if (await page.isHidden('#start')) await page.click('#home');
    if (from === 'work') await start(page, 'side');
    await give(name);
    const g = await grid(page);
    check(`파일 ${from} ${name}`, (await page.isVisible('#work')) && (await test(g)) && (from === 'start' || (await kindNow(page)) === 'side'), `${JSON.stringify(g)} 제목 ${await page.inputValue('#title')} ${await page.textContent('#toast')}`);
  }
  await page.click('#home'); await give('여러 시트.xlsx');
  check('시트 고르기 (숨긴 것은 빼고)', (await page.$$eval('#askFields option', (o) => o.map((x) => x.textContent))).join() === '매출,달마다');
  await page.selectOption('#askFields select', { label: '달마다' }); await page.click('#askGo'); await settled(page);
  check('날짜 시트는 꺾은선으로', (await kindNow(page)) === 'line' && (await grid(page)).length === 7, JSON.stringify(await grid(page)));
  await page.click('#home'); await give('긴 장부.xlsx');
  check('긴 장부는 쓸 칸을 물어봄', await page.isVisible('#pick'));
  await page.click('#pickGo'); await settled(page);
  check('긴 장부가 모임', (await grid(page)).length === 5, JSON.stringify(await grid(page)));
  for (const name of ['빈 것.xlsx', '깨진 것.xlsx']) { await page.click('#home').catch(() => {}); await give(name); check(`${name}은 까닭을 알림`, (await page.isVisible('#toast')) && /[가-힣]/.test(await page.textContent('#toast')) && (await page.isVisible('#start')), await page.textContent('#toast')); }
  await page.close();
}

/* ---------- 고치기 ---------- */
async function edits(browser) {
  const page = await open(browser);
  for (const kind of KINDS) {
    await start(page, kind);
    check(`${kind} 예시가 보임`, (await page.isVisible('#example')) && !(await page.isVisible('#notes')) && (await kindNow(page)) === kind, await page.textContent('#notes'));
    await openLooks(page);
    if (await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches) === false && kind === 'race') { await page.click('#play'); }
    // 고를 수 있는 것을 하나씩 모두 바꾸면 그림이 달라지고, 되돌리면 처음 그대로
    const same = new Set();
    for (const id of ['shape', 'big', 'tone', 'paper', 'values', 'sort', 'seconds', 'top', 'fill', 'zero', 'solid']) {
      if (!(await page.isVisible(`#${id}`))) continue;
      const before = await look(page);
      if (['fill', 'zero', 'solid'].includes(id)) await page.click(`#${id}`); else { const values = await page.$$eval(`#${id} option`, (o) => o.map((x) => x.value)); for (const v of values) await page.selectOption(`#${id}`, v); }
      const after = await look(page);
      if (after === before) same.add(id);
      while ((await page.isEnabled('#undo')) && (await look(page)) !== before) await page.click('#undo');
      if ((await look(page)) !== before) check(`${kind} ${id} 되돌리기`, false, '처음 그림과 다름');
    }
    check(`${kind} 꾸미기 하나하나`, [...same].every((id) => ['seconds', 'top', 'sort', 'values', 'tone'].includes(id)), [...same].join());
    for (const b of await page.$$('#hues button')) await b.click();
    check(`${kind} 색 여덟`, (await page.$$('#hues [aria-pressed=true]')).length === 1);
    // 눌러 강조 → 다시 눌러 풀기
    const plain = await look(page);
    const box = await (await page.$('#view')).boundingBox();
    let hit = false;
    if (kind !== 'race') for (let y = 0.25; y < 0.9 && !hit; y += 0.05) for (let x = 0.1; x < 0.95 && !hit; x += 0.04) { await page.mouse.click(box.x + box.width * x, box.y + box.height * y); if ((await look(page)) !== plain) { hit = true; await page.mouse.click(box.x + box.width * x, box.y + box.height * y); } }
    if (kind !== 'race') check(`${kind} 눌러 강조하고 풀기`, hit && (await look(page)) === plain);
    // 표 고치기
    await page.fill('#sheet input[data-r="1"][data-c="1"]', '7777'); await settled(page);
    check(`${kind} 숫자를 고치면 내 것이 됨`, !(await page.isVisible('#example')) && (kind === 'race' || (await look(page)) !== plain));
    await page.fill('#sheet input[data-r="1"][data-c="1"]', '글자'); await settled(page);
    check(`${kind} 잘못 적은 칸이 빨감`, (await page.$$('#sheet .is-wrong')).length === 1 && (await page.isVisible('#sheetNote')));
    await page.click('#undo'); await settled(page);
    const g0 = await grid(page);
    await page.click('#turn'); await settled(page); const g1 = await grid(page); await page.click('#turn'); await settled(page);
    check(`${kind} 가로세로 바꾸기 두 번이면 그대로`, g1.length === g0[0].length && JSON.stringify(await grid(page)) === JSON.stringify(g0));
    await page.click('#addCol'); await page.keyboard.type('새 칸'); await page.keyboard.press('Enter'); await page.keyboard.type('55'); await settled(page);
    const g2 = await grid(page); check(`${kind} 칸 더하기`, g2[0].at(-1) === '새 칸' && g2[1].at(-1) === '55', JSON.stringify(g2.slice(0, 2)));
    // 종류를 모두 오가도 표가 상하지 않음
    for (const next of KINDS) { await page.click(`#kinds [data-kind=${next}]`); await page.waitForTimeout(60); }
    await page.click(`#kinds [data-kind=bar]`); await settled(page);
    const nums = (g) => g.slice(1).flatMap((r) => r.slice(1)).filter(Boolean).sort().join();
    check(`${kind} 종류를 모두 오가도 숫자가 그대로`, nums(await grid(page)) === nums(g2), JSON.stringify(await grid(page)).slice(0, 200));
    await page.click('#copy'); await page.waitForTimeout(1500);
    check(`${kind} 그림 복사`, (await page.evaluate(async () => (await navigator.clipboard.read())[0].types.join())) === 'image/png', await page.textContent('#toast'));
    await page.click('#wipe'); await settled(page);
    await page.click('#save'); check(`${kind} 빈 표는 저장 안 함`, !(await page.isVisible('#how')) && (await page.isVisible('#toast')));
    await page.click('#undo'); await settled(page); check(`${kind} 비운 표 되돌리기`, nums(await grid(page)) === nums(g2) && (await page.inputValue('#title')) !== '');
    await page.click('#home');
  }
  await page.waitForTimeout(600); await page.reload(); await page.waitForSelector('.pt.is-ready');
  const kept = await page.$$('#mineList li');
  check('내 그래프가 남음', kept.length === KINDS.length, String(kept.length));
  await kept[0].$('button').then((b) => b.click()); check('이어서 하기', (await page.isVisible('#work')) && (await grid(page)).length > 2);
  await page.click('#home'); await page.click('#mineList li >> nth=0 >> button >> nth=1');
  check('지우기', (await page.$$('#mineList li')).length === KINDS.length - 1); await page.click('#toast button'); check('지운 것 되돌리기', (await page.$$('#mineList li')).length === KINDS.length);
  // 직접 적기: 글쇠만으로
  await start(page, 'bar'); await page.click('#blank');
  for (const [a, b] of [['사과', '12'], ['배', '30'], ['감', '21']]) { await page.keyboard.type(a); await page.keyboard.press('Tab'); await page.keyboard.type(b); await page.keyboard.press('Tab'); }
  await settled(page); check('글쇠만으로 직접 적기', JSON.stringify((await grid(page)).slice(1)) === JSON.stringify([['사과', '12'], ['배', '30'], ['감', '21']]), JSON.stringify(await grid(page)));
  await paste(page, '귤\t9\n감자\t8', '', '#sheet input[data-r="4"][data-c="0"]'); await settled(page); check('고른 칸부터 붙여 넣기', (await grid(page)).length === 6, JSON.stringify(await grid(page)));
  await page.close();
}

/* ---------- 휴대폰 ---------- */
async function phone(browser) {
  for (const device of ['iPhone 13', 'Galaxy S9+', 'iPhone SE']) {
    const page = await open(browser, devices[device]);
    for (const kind of KINDS) {
      await start(page, kind);
      if (device === 'iPhone 13') { const file = await save(page, kind === 'race' ? '마지막 장면 그림' : '그림'); check(`${device} ${kind} 저장`, fs.statSync(file).size > 2e4); }
      // 표에 적는 동안 표가 위에 붙은 그래프를 덮지 않고, 적는 칸이 보임
      await page.click('#sheet input[data-r="2"][data-c="1"]'); await page.waitForTimeout(350);
      const over = await page.evaluate(() => { const v = document.querySelector('.gr-view').getBoundingClientRect(); const cell = document.activeElement.getBoundingClientRect(); return { cover: [0.1, 0.5, 0.9].flatMap((x) => [0.2, 0.6, 0.95].map((y) => document.elementFromPoint(v.left + v.width * x, v.top + v.height * y))).some((e) => e?.closest('#sheet')), seen: cell.top >= v.bottom - 2 && cell.bottom < innerHeight, view: v.height / innerHeight }; });
      check(`${device} ${kind} 적는 동안`, !over.cover && over.seen && over.view < 0.4, JSON.stringify(over));
      await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(400);
      if (kind === 'bar') { // 자판의 '다음'만 눌러 이름·숫자를 차례로
        check(`${device} 직접 적기부터`, (await page.textContent('#example .pt-main')) === '직접 적기');
        const mine = [['월', '4200'], ['화', '6100'], ['수', '3900'], ['목', '7200'], ['금', '5000'], ['토', '8300'], ['일', '2500']];
        await page.click('#blank'); for (const one of mine.flat()) { await page.keyboard.type(one); await page.keyboard.press('Enter'); }
        await settled(page); check(`${device} 다음만 눌러 적기`, JSON.stringify((await grid(page)).slice(1, 8)) === JSON.stringify(mine), JSON.stringify(await grid(page)));
        await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(400);
      }
      await openLooks(page); await page.waitForTimeout(100);
      const r = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, small: [...document.querySelectorAll('.pt button, .pt select, .pt input:not([type=checkbox]):not([type=file])')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 40).map((e) => e.id || e.textContent), red: [...document.querySelectorAll('.pt .pt-main')].filter((e) => e.offsetParent && !e.closest('dialog')).length, tall: document.querySelector('.gr-view').getBoundingClientRect().height / innerHeight, bar: document.querySelector('#bar').getBoundingClientRect().height }));
      check(`${device} ${kind}`, r.over <= 0 && !r.small.length && r.red === 1 && r.tall < 0.56 && r.bar < 80, JSON.stringify(r));
      if (device === 'iPhone 13') await page.screenshot({ path: at(`폰-${kind}.png`) });
    }
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch();
  for (const [name, fn] of Object.entries({ every, paste: pastes, files, edit: edits, phone, saves })) if (!only || only.split(',').includes(name)) { try { await fn(browser); } catch (e) { check(`${name} 끝까지`, false, e.message.split('\n').slice(0, 6).join(' / ')); } }
  await browser.close();
  console.log(bad ? `나쁨 ${bad}개` : '모두 좋음');
  process.exit(bad ? 1 : 0);
})();
