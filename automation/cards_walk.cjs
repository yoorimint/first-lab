// 카드뉴스·썸네일 도구를 실제 브라우저로 끝까지 눌러 봄: LC_ALL=C.UTF-8 node automation/cards_walk.cjs <주소> [둘 폴더] [pc|phone|all]
// pc·phone: 고르기 → 글 → 강조 → 사진 → 여러 장 → 저장 → 나갔다 와서 이어 하기. all: 크기 × 모양 × 색 × 글 × 사진 전부 그려 모음 그림으로 저장(눈으로 봄)
// 하나라도 이상하면 '나쁨'과 종료코드 1. 사람 오리기는 사람 사진이 있어야 해서 CARDS_PERSON=<사진> 을 주면 함께 봄
const { execFileSync } = require('node:child_process');
const { download } = require('./download.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const [url, dir = path.join(os.tmpdir(), 'cards-walk'), only] = process.argv.slice(2);
const PERSON = process.env.CARDS_PERSON;
const SCREENS = { pc: { viewport: { width: 1280, height: 860 } }, phone: devices['Galaxy S9+'] };
const SIZES = { feed: [1080, 1350], video: [1920, 1080], square: [1080, 1080], tall: [1080, 1920] };
fs.mkdirSync(dir, { recursive: true });
const at = (name) => path.join(dir, name);
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, more); };
const picture = (name, size, source = 'testsrc2') => { execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `${source}${source.includes('=') ? ':' : '='}s=${size}`, '-frames:v', '1', at(name)]); return at(name); };

async function open(browser, option, errors) {
  const page = await (await browser.newContext({ locale: 'ko-KR', ...option })).newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  return page;
}
async function save(page) {
  const file = await download(page, () => page.click('#save'));
  const to = at(file.suggestedFilename());
  await file.saveAs(to);
  await page.waitForSelector('#done[open]');
  await page.click('#doneClose');
  return to;
}
const sizeOf = (file) => execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file]).toString().trim().split(',').map(Number);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** 보이는 그림의 지문 */
const print = (page) => page.$eval('#view', (c) => c.toDataURL());

async function walk(browser, name, option) {
  const errors = [];
  const page = await open(browser, option, errors);
  const shot = (step) => page.screenshot({ path: at(`${name}-${step}.png`) });
  await shot('1');
  for (const kind of Object.keys(SIZES)) {
    await page.click(`[data-kind=${kind}]`);
    await page.waitForTimeout(1500);
    await shot(kind);
    if (kind === 'feed') { await page.click('#save'); check(`${name} 예시 그대로면 한 번 물음`, (await page.innerText('#toast')).includes('예시 글')); }
    const file = await save(page);
    if (kind === 'feed') {
      const list = execFileSync('unzip', ['-Z1', file]).toString().trim().split('\n');
      check(`${name} 카드뉴스 네 장을 한 묶음으로`, same(list, ['01.png', '02.png', '03.png', '04.png']), list.join(' '));
      execFileSync('unzip', ['-oq', file, '-d', at('feed')]);
      check(`${name} 카드 크기`, same(sizeOf(at('feed/01.png')), SIZES.feed));
    } else check(`${name} ${kind} 크기`, same(sizeOf(file), SIZES[kind]), path.basename(file));
    await page.click('#home');
  }

  await page.click('[data-kind=feed]');
  await page.click('#text');
  await page.waitForTimeout(200);
  await page.keyboard.type('첫 장 제목');
  check(`${name} 예시 글은 누르고 적으면 바뀜`, await page.inputValue('#text') === '첫 장 제목');
  await page.keyboard.press('Enter'); await page.keyboard.press('Enter');
  await page.keyboard.type('둘째 장 제목');
  await page.waitForTimeout(500);
  check(`${name} 빈 줄을 넣으면 다음 장`, await page.locator('#strip button').count() === 2 && await page.locator('#strip button').nth(1).getAttribute('aria-pressed') === 'true');
  const before = await print(page);
  await page.click('#strong');
  check(`${name} 강조`, (await page.inputValue('#text')).endsWith('둘째 장 [제목]') && await print(page) !== before);
  await page.setInputFiles('#file', picture('넓은 사진.png', '1600x900'));
  await page.waitForFunction(() => !document.getElementById('drop').hidden);
  check(`${name} 둘째 장에만 사진`, (await page.innerText('#pickPhoto')) === '다른 사진으로');
  const [was, box] = [await print(page), await page.locator('#view').boundingBox()];
  await page.evaluate(([x, y]) => { // 끌기 (손가락·마우스 공통)
    const view = document.getElementById('view');
    view.setPointerCapture = () => {};
    for (const [type, dx] of [['pointerdown', 0], ['pointermove', 40], ['pointerup', 40]]) view.dispatchEvent(new PointerEvent(type, { clientX: x + dx, clientY: y, pointerId: 1, bubbles: true }));
  }, [box.x + box.width / 2, box.y + box.height * 0.8]);
  check(`${name} 사진을 끌어 옮김`, await print(page) !== was);
  await page.click('#spreadPhoto');
  await page.locator('#strip button').first().click();
  check(`${name} 모든 장에 사진`, await page.isVisible('#drop'));
  await page.click('#drop');
  check(`${name} 이 장에서만 사진 빼기`, !(await page.isVisible('#drop')));
  await page.selectOption('#kind', 'square');
  await page.click('summary');
  await page.fill('#mark', '@first_lab');
  await page.check('#count');
  await page.waitForTimeout(1500);
  const wanted = await print(page);
  await shot('2');
  await page.reload();
  await page.waitForSelector('#last:not([hidden])');
  await shot('3');
  await page.click('#last');
  await page.waitForTimeout(1500);
  check(`${name} 나갔다 와도 그대로`, await print(page) === wanted && await page.inputValue('#mark') === '@first_lab');
  await page.locator('#strip button').nth(1).click();
  check(`${name} 둘째 장 사진도 그대로`, await page.isVisible('#drop'));
  if (PERSON) {
    await page.setInputFiles('#file', PERSON);
    await page.waitForTimeout(800);
    const full = await print(page);
    await page.click('#cut');
    await page.waitForFunction(() => document.getElementById('cut').textContent === '배경 되살리기', null, { timeout: 120000 });
    check(`${name} 사람만 오리기`, await print(page) !== full);
    await shot('4');
    await page.click('#cut');
    check(`${name} 배경 되살리기`, await print(page) === full);
  }
  await page.setInputFiles('#file', picture('빈 벽.png', '800x600', 'color=c=gray:r=1'));
  await page.waitForTimeout(800);
  await page.click('#cut');
  await page.waitForFunction(() => /찾지 못했어요/.test(document.getElementById('toast').textContent), null, { timeout: 120000 });
  check(`${name} 사람이 없으면 알려 줌`, true);
  fs.writeFileSync(at('문서.pdf'), '%PDF-1.4');
  await page.setInputFiles('#file', at('문서.pdf'));
  await page.waitForFunction(() => /사진 파일/.test(document.getElementById('toast').textContent));
  check(`${name} 사진이 아니면 알려 줌`, true);
  await page.fill('#text', '한 장');
  await page.setInputFiles('#file', at('넓은 사진.png'));
  await page.waitForTimeout(800);
  await page.click('#clear');
  check(`${name} 글만 비우고 사진은 남김`, await page.isVisible('#drop'));
  await page.click('#save');
  check(`${name} 빈 글이면 저장하지 않고 알려 줌`, (await page.innerText('#toast')).includes('글을 적어'));
  await page.fill('#text', '하나\n\n둘\n\n셋');
  await page.waitForTimeout(500);
  await page.locator('#strip button[aria-pressed=true]').focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(500);
  check(`${name} 화살표로 장 고르기`, await page.evaluate(() => document.activeElement.closest('#strip') !== null && document.activeElement.ariaPressed === 'true'));
  await page.fill('#text', `${'이것은 한 장에 담기에는 조금 긴 문장입니다. '.repeat(12)}`);
  await page.click('#spread');
  await page.waitForTimeout(400);
  check(`${name} 긴 글 나누기`, await page.locator('#strip button').count() > 3, `${await page.locator('#strip button').count()}장`);
  await shot('5');
  await page.click('#home');
  await page.waitForSelector('#forget');
  await page.click('#forget');
  await page.waitForTimeout(400);
  await page.reload();
  await page.waitForSelector('.pt.is-ready');
  await page.waitForTimeout(500);
  check(`${name} 지난번 것 지우기`, !(await page.isVisible('#last')));
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(`${name} 옆으로 안 넘침`, wide <= 0, `${wide}`);
  check(`${name} 오류 없음`, !errors.length, errors.join(' / '));
  await page.close();
}

const TEXTS = {
  short: '끝', long: '아주 긴 제목을 그대로 붙여 넣으면 어떻게 되는지 보려고 [일부러 길게 적은] 제목입니다 숫자 1,234,567원과 English words 도 섞임',
  usual: '겨울 [난방비]\n이렇게 줄였습니다', body: '보일러는 [끄지 말고] 외출 모드로\n두세 시간 나갈 때 껐다 켜면 다시 데우는 데 [가스가 더] 듭니다.\n실내 온도를 2도만 낮춰 두세요.\n· 창문에는 뽁뽁이\n· 문틈에는 문풍지',
  odd: 'https://first-lab.kr/very/long/address/without/spaces/at/all\n🔥이모지👍도 그대로\n꿹뷁쀍 드문 글자',
};
/** 크기 × 모양 × 색 × 글 × 사진 */
async function all(browser) {
  const errors = [];
  const page = await open(browser, { viewport: { width: 1600, height: 900 } }, errors);
  const photo = PERSON ? `data:image/png;base64,${fs.readFileSync(PERSON).toString('base64')}` : null;
  for (const [kind, size] of Object.entries(SIZES)) {
    const count = await page.evaluate(async ([[w, h], texts, source]) => {
      const js = [...document.querySelectorAll('script[type=module]')].map((s) => s.src).find((s) => s.includes('/cards/js/app.js'));
      const from = (name) => import(new URL(name, js).href);
      const [{ LOOKS, drawPage, readyFaces }, { toPages }] = await Promise.all([from('draw.js'), from('text.js')]);
      const whole = Object.values(texts).join('');
      await Promise.all(Object.keys(LOOKS).map((look) => readyFaces(look, `${whole}0123456789`)));
      const photo = Object.assign(document.createElement('canvas'), { width: 1200, height: 800 });
      const c = photo.getContext('2d');
      const g = c.createLinearGradient(0, 0, 1200, 800); g.addColorStop(0, '#f6d9a8'); g.addColorStop(1, '#fff'); c.fillStyle = g; c.fillRect(0, 0, 1200, 800);
      let person = photo;
      if (source) {
        const image = new Image();
        image.src = source;
        await image.decode();
        const sheet = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
        sheet.getContext('2d').drawImage(image, 0, 0);
        person = await (await from('people.js')).cutPerson(sheet);
      }
      const box = document.body;
      document.head.append(...document.querySelectorAll('body link[rel=stylesheet]')); // 글꼴은 남김
      box.replaceChildren();
      Object.assign(box.style, { display: 'flex', flexWrap: 'wrap', gap: '6px', background: '#777' });
      let n = 0;
      for (const look of Object.keys(LOOKS)) {
        const colors = LOOKS[look].colors.length;
        Object.values(texts).forEach((text, t) => {
          for (const [k, more] of [{}, { photo }, { person }].entries()) {
            for (let color = 0; color < colors; color += 1) {
              for (const place of LOOKS[look].over ? ['bottom', 'middle', 'top'] : ['bottom']) {
                const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
                drawPage(canvas, { ...toPages(text)[0], ...more }, { look, color, mark: '@first_lab', size: [0.8, 1, 1.25][(t + k) % 3], place, count: t % 2 === 0 }, { index: t % 3 });
                n += 1;
                if (color !== (t + k) % colors || place !== ['bottom', 'middle', 'top'][LOOKS[look].over ? (t + k) % 3 : 0]) continue;
                const small = Object.assign(document.createElement('canvas'), { width: Math.round((w * 230) / h), height: 230 });
                small.getContext('2d').drawImage(canvas, 0, 0, small.width, 230);
                box.append(small);
              }
            }
          }
        });
      }
      return n;
    }, [size, TEXTS, photo]);
    await page.screenshot({ path: at(`all-${kind}.png`), fullPage: true });
    check(`${kind} 전부 그려짐`, count > 400 && !errors.length, `${count}장 ${errors.join(' / ')}`);
    await page.reload();
    await page.waitForSelector('.pt.is-ready');
  }
}

(async () => {
  const browser = await chromium.launch();
  for (const [name, option] of Object.entries(SCREENS)) if (!only || only === name) await walk(browser, name, option);
  if (!only || only === 'all') await all(browser);
  await browser.close();
  console.log(bad ? `나쁨 ${bad}` : '모두 좋음');
  process.exit(bad ? 1 : 0);
})();
