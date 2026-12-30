// 암기 카드를 끝까지 눌러 봄: LC_ALL=C.UTF-8 node automation/recall_walk.cjs <주소> [사진 넣을 폴더]
// 모든 묶음 × 외우는 방법 × 먼저 보여 줄 쪽, 며칠 뒤 다시 오기, 종이 모든 선택, 링크·파일로 옮기기, 이상한 글·파일
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const [url, shots = fs.mkdtempSync(path.join(os.tmpdir(), 'recall-'))] = process.argv.slice(2);
const { defaultBrowserType, ...phone } = devices['Galaxy S9+'];
const SCREENS = { phone, pc: { viewport: { width: 1280, height: 850 } } };
const DAY = 86400000;
fs.mkdirSync(shots, { recursive: true });
const files = {
  '단어.csv': Buffer.from([0xbb, 0xe7, 0xb0, 0xfa, 0x2c, 0x61, 0x70, 0x70, 0x6c, 0x65, 0x0d, 0x0a, 0xb9, 0xb0, 0x2c, 0x77]), // 옛 한글 부호: 사과,apple / 물,w
  '메모.txt': 'apple = 사과\nsky = 하늘\n',
  '표.csv': '"to, too",~로\n"say ""hi""",인사하다\nsky,하늘\n',
  '빈것.txt': '',
  '글.txt': '그냥 적어 둔 글입니다',
  '사진.txt': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3, 0xff, 0xfe, 0]),
  '단어장.xlsx': Buffer.from('PK'),
  '다른것.json': '{"hello":1}',
  '깨진.json': '{"app":"fl-recall","decks":[{"name":"깨진","cards":[{"front":"a","back":"b","at":{"d":"x"}},{"front":"","back":"c"},null,{"front":"c","back":"d"}]}],"log":{"1":"x"}}',
};
for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(shots, name), body);

(async () => {
  const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } });
  let bad = 0;
  const check = (name, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', name, ok ? '' : more); };

  for (const [screen, view] of Object.entries(SCREENS)) {
    const context = await browser.newContext({ ...view, locale: 'ko-KR', timezoneId: 'Asia/Seoul', acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const start = new Date('2026-12-30T10:00:00+09:00').getTime();
    await page.addInitScript(() => { delete Navigator.prototype.share; }); // 공유 창 대신 복사
    await page.clock.setFixedTime(start);
    const text = async (id) => (await page.innerText(id)).replaceAll('\u00a0', ' ');
    const open = async (to = url) => { await page.goto('about:blank'); await page.goto(to); await page.waitForSelector('.pt.is-ready'); };
    const wide = async (name) => { const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); check(`${screen} 옆으로 안 넘침 ${name}`, over <= 1, over); };
    const shot = (name) => page.screenshot({ path: path.join(shots, `${screen}-${name}.png`) });
    const small = async (name) => { const list = await page.$$eval('.pt button', (all) => all.filter((b) => b.offsetParent && !b.closest('#toast') && b.getBoundingClientRect().height < 40).map((b) => b.textContent)); check(`${screen} 작은 단추 없음 ${name}`, !list.length, list.join()); };
    const write = async (body, name = '') => { if (await page.isVisible('.rc-home')) await page.click('.rc-home'); await page.click('#paste'); await page.fill('#text', body); if (name) await page.fill('#writeName', name); };
    const wipe = async () => { await page.evaluate(() => new Promise((ok) => { indexedDB.databases().then((all) => Promise.all(all.map((d) => new Promise((done) => { const q = indexedDB.deleteDatabase(d.name); q.onsuccess = q.onerror = q.onblocked = done; })))).then(ok); })); await open(); };
    /** 답을 아는 사람처럼 끝까지. wrong 번째 카드는 처음에 틀림 */
    const study = async (way, side, book, wrong = -1) => {
      const [from, to] = side === 'front' ? [0, 1] : [1, 0];
      let turns = 0;
      const seen = [];
      while (await page.isVisible('#study') && turns < 400) {
        const q = await text('#question');
        const twins = book.filter((c) => c[from] === q);
        const [card] = twins;
        if (!card) return { turns, seen, lost: q };
        const miss = seen.length === wrong && !seen.includes(q);
        if (!seen.includes(q)) seen.push(q);
        if (way === 'flip') { await page.click('#flip'); const shownAnswer = await text('#answer'); if (!twins.some((c) => c[to] === shownAnswer)) return { turns, seen, lost: `${q} → ${await text('#answer')}` }; await page.click(`[data-grade=${miss ? 'no' : 'yes'}]`); }
        if (way === 'pick') {
          const picks = await page.$$eval('#picks button', (all) => all.map((b) => b.lastElementChild.textContent));
          const at = miss ? picks.findIndex((t) => !twins.some((c) => c[to] === t)) : picks.findIndex((t) => twins.some((c) => c[to] === t));
          if (at < 0 || new Set(picks).size !== picks.length) return { turns, seen, lost: `${q}: ${picks}` };
          await page.locator('#picks button').nth(at).click();
        }
        if (way === 'type') { await page.fill('#typed', miss ? '모르는말' : card[to]); await page.keyboard.press('Enter'); }
        if (way !== 'flip') {
          const said = await text('#judge');
          if (/맞았어요/.test(said) === miss) return { turns, seen, lost: `${q} ${said}` };
          if (turns === 0 && await page.isVisible('#typeForm button >> nth=0')) return { turns, seen, lost: '채점 뒤에도 맞춰 보기가 보임' };
          await page.click('#next');
        }
        turns += 1;
      }
      return { turns, seen };
    };
    const book = () => page.evaluate(async () => { const got = await new Promise((ok) => { const q = indexedDB.open('fl-recall'); q.onsuccess = () => { const db = q.result; const name = db.objectStoreNames[0]; const r = db.transaction(name).objectStore(name).get('all'); r.onsuccess = () => { ok(r.result); db.close(); }; }; }); return got.decks[0].cards.map((c) => [c.front, c.back]); });

    await open();
    await shot('0');
    await wide('첫 화면');
    await small('첫 화면');

    /* 1. 모든 묶음 × 방법 × 먼저 보여 줄 쪽 */
    const DECKS = ['english', 'hanja', 'capitals', 'spelling', 'kana', 'katakana', 'elements', 'times'];
    for (const key of DECKS) {
      for (const way of ['flip', 'pick', 'type']) for (const side of ['front', 'back']) {
        await wipe();
        await page.click(`[data-ready=${key === 'katakana' ? 'kana' : key}]`);
        if (/^k/.test(key)) { await page.check(`#askFields input[value=${key}]`); await page.click('#askGo'); }
        await page.waitForSelector('#deck:not([hidden])');
        const cards = await book();
        await page.check(`[name=side][value=${side}]`, { force: true });
        const count = Number((await text('#go')).match(/\d+/)[0]);
        await page.check(`[name=way][value=${way}]`, { force: true });
        await page.click('#go');
        const twin = cards.filter((c, i) => cards.some((d, j) => j !== i && d[side === 'front' ? 0 : 1] === c[side === 'front' ? 0 : 1])).length;
        const got = await study(way, side, cards, 1);
        const kinds = got.seen.length; // 같은 물음은 하나로 셈
        const said = got.lost ? '' : `${await text('#endTitle')} ${await text('#endSay')} ${await text('#endNext')}`;
        check(`${screen} ${key} ${way} ${side} ${count}장${twin ? ` (겹침 ${twin})` : ''}`, !got.lost && (twin ? kinds <= count : kinds === count) && got.turns === count + 1 && said.includes('오늘 카드를 다 했어요') && said.includes(`${count}장 가운데 ${count - 1}장`), JSON.stringify([got.lost, got.turns, got.seen.length, said]));
        if (way !== 'flip' || side === 'back') continue;
        await wide(`${key} 끝`);
      }
    }
    await shot('end');

    /* 2. 며칠 뒤 다시 오기 */
    await wipe();
    await page.click('[data-ready=hanja]');
    const hanja = await book();
    await page.check('[name=way][value=flip]', { force: true });
    const plan = [];
    for (let d = 0; d < 40; d += 1) {
      await page.clock.setFixedTime(start + d * DAY);
      await open();
      const today = Number((await text('#mineSay')).match(/카드 (\d+)장/)?.[1] ?? 0);
      plan.push(today);
      if (!today) continue;
      await page.click('#mineList button');
      await page.click('#go');
      const got = await study('flip', 'front', hanja);
      if (got.lost || got.seen.length !== today) { check(`${screen} ${d}일째`, false, JSON.stringify([got, today])); break; }
      if (d === 5) check(`${screen} 이어서 한 날을 셈`, /6일째 이어서/.test(await text('#endSay')), await text('#endSay'));
    }
    check(`${screen} 40일 동안 하루 몫이 몰리지 않음`, plan.length === 40 && Math.max(...plan) <= 40 && plan[0] === 10 && plan[3] >= 10, plan.join());
    await open();
    check(`${screen} 40일 뒤 외운 카드가 쌓임`, Number((await text('#mineList')).match(/배운 카드 (\d+)/)[1]) >= 40, await text('#mineList'));
    await page.clock.setFixedTime(start + 400 * DAY); // 1년 쉬고 옴
    await open();
    check(`${screen} 오래 쉬어도 다시 볼 것이 나옴`, /오늘 외울 카드 50장/.test(await text('#mineSay')), await text('#mineSay'));
    await page.clock.setFixedTime(start);

    /* 3. 그만하기·연습·새 카드 더·처음부터·지우기·되돌리기 */
    await wipe();
    await write('a = 1\nb = 2\nc = 3\nd = 4\ne = 5\nf = 6\ng = 7', '짧은 것');
    await shot('write');
    await page.click('#writeGo');
    check(`${screen} 이름과 장수`, /짧은 것/.test(await text('#deckName')) && /7장 외우기/.test(await text('#go')));
    await page.click('.rc-more >> nth=0');
    await page.selectOption('#daily', '5');
    check(`${screen} 하루 몫을 줄임`, /5장 외우기/.test(await text('#go')));
    await page.check('[name=way][value=pick]', { force: true });
    await page.click('#go');
    await page.click('#stop');
    check(`${screen} 하나도 안 하고 그만하면 묶음으로`, await page.isVisible('#deck'));
    await page.click('#go');
    await page.click('#picks button >> nth=0');
    await page.click('#stop');
    check(`${screen} 채점까지 보고 그만하면 그 카드는 셈`, /1장 가운데/.test(await text('#endSay')) && /4장 남았어요/.test(await text('#endNext')), `${await text('#endSay')} ${await text('#endNext')}`);
    check(`${screen} 남았으면 이어서 하는 단추`, (await text('#endDeck')) === '남은 카드 이어서 외우기');
    await page.click('#endDeck');
    const seven = 'abcdefg'.split('').map((c, i) => [c, String(i + 1)]);
    let got = await study('pick', 'front', seven);
    check(`${screen} 이어서 남은 넷`, got.seen.length === 4, JSON.stringify(got));
    check(`${screen} 새 카드 더 하기가 보임`, /새 카드 2장 더/.test(await text('#moreNew')));
    await page.click('#moreNew');
    got = await study('pick', 'front', seven);
    check(`${screen} 새 카드 둘 더`, got.seen.length === 2 && !(await page.isVisible('#moreNew')), JSON.stringify(got));
    await page.click('#endDeck');
    await page.click('#mineList button');
    const before = await text('#deckCount');
    await page.click('#go');
    got = await study('pick', 'front', seven, 0);
    check(`${screen} 연습은 날짜를 안 바꿈`, got.seen.length === 7 && /연습을 마쳤어요/.test(await text('#endTitle')), JSON.stringify(got));
    await page.click('#missAgain');
    got = await study('pick', 'front', seven);
    check(`${screen} 틀린 것만 다시`, got.seen.length === 1, JSON.stringify(got));
    await page.click('#endDeck');
    await page.click('#mineList button');
    check(`${screen} 연습 뒤에도 그대로`, before === await text('#deckCount'), await text('#deckCount'));
    if (!(await page.isVisible('#forget'))) await page.click('.rc-more >> nth=0');
    await page.click('#forget');
    check(`${screen} 처음부터 다시`, /새 카드 7장/.test(await text('#deckCount')));
    await page.click('#toast button');
    check(`${screen} 되돌리기`, before === await text('#deckCount'), await text('#deckCount'));
    await page.click('#rename'); await page.fill('#askFields input', '바꾼 이름'); await page.click('#askGo');
    check(`${screen} 이름 바꾸기`, /바꾼 이름/.test(await text('#deckName')));
    await page.click('#edit');
    await page.fill('#text', `${await page.inputValue('#text')}\nh = 8`.replace('a = 1', 'a = 하나'));
    await page.click('#writeGo');
    check(`${screen} 고쳐도 외운 기록이 남음`, /새 카드 1장/.test(await text('#deckCount')), await text('#deckCount'));
    await page.click('#cardsTitle');
    await page.waitForSelector('#cards li');
    check(`${screen} 카드 목록`, (await page.locator('#cards li').count()) === 8 && /하나/.test(await text('#cards')));
    await wide('묶음');
    await small('묶음');
    await shot('deck');

    /* 4. 종이: 모든 선택 */
    for (const kind of ['test', 'list', 'cut']) for (const ask of kind === 'test' ? ['back', 'front', 'mix'] : ['back']) for (const answers of kind === 'test' ? [true, false] : [true]) {
      await page.click('#sheet');
      await page.check(`#askFields input[value=${kind}]`);
      if (kind === 'test') { await page.check(`#askFields input[value=${ask}]`); await page.locator('#askFields input[type=checkbox]').nth(1).setChecked(answers); }
      const [d] = await Promise.all([page.waitForEvent('download'), page.click('#askGo')]);
      const to = path.join(shots, `${screen}-${kind}-${ask}-${answers}.pdf`);
      await d.saveAs(to);
      const raw = fs.readFileSync(to, 'latin1');
      check(`${screen} 종이 ${kind} ${ask} ${answers}`, raw.startsWith('%PDF') && !/NaN|undefined/.test(raw) && (raw.match(/\/Type ?\/Page\b/g) ?? []).length === (kind === 'test' && answers ? 2 : 1), raw.length);
      await page.click('#done .pt-main');
    }

    await page.click('#sheet');
    await page.selectOption('#askFields select[name=copies]', '3');
    const [three] = await Promise.all([page.waitForEvent('download'), page.click('#askGo')]);
    const threeAt = path.join(shots, `${screen}-세벌.pdf`);
    await three.saveAs(threeAt);
    check(`${screen} A형 B형 C형`, (fs.readFileSync(threeAt, 'latin1').match(/\/Type ?\/Page\b/g) ?? []).length === 6);
    await page.click('#done .pt-main');

    /* 5. 링크로 나누기: 받은 사람은 기록 없이 같은 카드 */
    await page.click('#link');
    await page.waitForFunction(() => /복사했어요/.test(document.querySelector('#toast')?.textContent ?? ''));
    const link = await page.evaluate(() => navigator.clipboard.readText());
    const other = await (await browser.newContext({ ...view, locale: 'ko-KR' })).newPage();
    await other.goto(link);
    await other.waitForSelector('.pt.is-ready');
    check(`${screen} 링크로 받은 카드`, /바꾼 이름/.test(await other.innerText('#deckName')) && /새 카드 8장/.test(await other.innerText('#deckCount')) && !other.url().includes('#'), other.url().slice(0, 80));
    await other.goto(link.slice(0, -30));
    await other.waitForFunction(() => /잘렸어요/.test(document.querySelector('#toast')?.textContent ?? ''));
    check(`${screen} 잘린 링크는 까닭을 말함`, true);
    /* 6. 파일로 옮기기 */
    await page.click('.rc-home');
    await page.click('#saveAll');
    const [moved] = await Promise.all([page.waitForEvent('download'), page.click('#done .pt-main')]);
    const all = path.join(shots, `${screen}-옮김.json`);
    await moved.saveAs(all);
    const count = await text('#mineList');
    await wipe();
    check(`${screen} 지우면 빈 첫 화면`, !(await page.isVisible('#mine')));
    await page.setInputFiles('#file', all);
    await page.waitForSelector('#mine:not([hidden])');
    check(`${screen} 옮긴 뒤 기록까지 같음`, count === await text('#mineList'), `${count} / ${await text('#mineList')}`);
    await page.setInputFiles('#file', all);
    await page.waitForTimeout(300);
    check(`${screen} 두 번 가져와도 안 겹침`, (await page.locator('#mineList li').count()) === 1);
    /* 7. 여러 파일 */
    const FILES = [['단어.csv', '사과|apple'], ['메모.txt', 'apple|사과'], ['표.csv', 'to, too|~로']];
    for (const [name, want] of FILES) {
      await page.setInputFiles('#file', path.join(shots, name));
      await page.waitForSelector('#write[open]');
      await page.click('#writeGo');
      const [[a, b]] = await book();
      check(`${screen} 파일 ${name}`, `${a}|${b}` === want, `${a}|${b}`);
      await page.click('.rc-home');
    }
    for (const name of ['빈것.txt', '글.txt']) {
      await page.setInputFiles('#file', path.join(shots, name));
      await page.waitForSelector('#write[open]');
      await page.click('#writeGo');
      check(`${screen} 파일 ${name} 은 못 만든다고 말함`, await page.isVisible('#write') && /적어 주세요|넣어 주세요/.test(`${await text('#writeSay')} ${await page.textContent('#toast')}`));
      await page.click('#writeClose');
    }
    await page.setInputFiles('#file', path.join(shots, '단어장.xlsx'));
    await page.waitForFunction(() => /복사한 뒤 붙여/.test(document.querySelector('#toast')?.textContent ?? ''));
    await page.setInputFiles('#file', path.join(shots, '사진.txt'));
    await page.waitForFunction(() => /파일이 아니에요/.test(document.querySelector('#toast')?.textContent ?? ''));
    await write('a = 1\n짝 없는 줄\nb = 2\nc = 3');
    await page.click('#swap');
    check(`${screen} 앞뒤를 바꿔도 짝 없는 줄이 남음`, /1 = a/.test(await page.inputValue('#text')) && /짝 없는 줄/.test(await page.inputValue('#text')));
    await page.click('#writeClose');
    await page.setInputFiles('#file', path.join(shots, '다른것.json'));
    await page.waitForFunction(() => /만든 파일이 아니에요/.test(document.querySelector('#toast')?.textContent ?? ''));
    await page.setInputFiles('#file', path.join(shots, '깨진.json'));
    await page.waitForFunction(() => /가져왔어요/.test(document.querySelector('#toast')?.textContent ?? ''));
    check(`${screen} 깨진 옮김 파일은 성한 카드만`, /깨진/.test(await text('#mineList')) && /0 \/ 2/.test(await text('#mineList')), await text('#mineList'));
    /* 8. 묶음 지우기와 되돌리기, 아주 많은 카드, 한 장, 아주 긴 글 */
    const had = await page.locator('#mineList li').count();
    await page.click('#mineList button >> nth=0');
    if (!(await page.isVisible('#remove'))) await page.click('.rc-more >> nth=0');
    await page.click('#remove');
    check(`${screen} 묶음 지움`, (await page.locator('#mineList li').count()) === had - 1);
    await page.click('#toast button');
    check(`${screen} 지운 묶음 되살림`, (await page.locator('#mineList li').count()) === had);
    await write('', '많은 것');
    await page.evaluate((t) => navigator.clipboard.writeText(t), Array.from({ length: 3000 }, (_, i) => `word${i}\t뜻${i}`).join('\n'));
    await page.focus('#text');
    await page.keyboard.press('Control+V');
    await page.waitForFunction(() => /카드 3000장/.test(document.querySelector('#writeSay').textContent));
    await page.click('#writeGo');
    check(`${screen} 3,000장`, /3000장|3,000장/.test(await text('#cardsTitle')), await text('#cardsTitle'));
    await page.click('#link');
    await page.waitForSelector('#done[open]');
    check(`${screen} 많으면 링크 대신 파일`, /파일로 만들었어요/.test(await page.textContent('#toast')));
    await page.click('#doneClose');
    await write('한 장 = 뿐', '하나');
    await page.click('#writeGo');
    await page.check('[name=way][value=pick]', { force: true });
    await page.click('#go');
    check(`${screen} 한 장이면 고르기 대신 넘기기`, await page.isVisible('#flip'));
    await page.click('#stop');
    await write(`${'긴문제'.repeat(60)} = ${'https://example.com/'.repeat(8)}`, '아주아주아주아주아주아주아주아주아주아주아주아주긴이름');
    await page.click('#writeGo');
    await page.check('[name=way][value=flip]', { force: true });
    await page.click('#go'); await page.click('#flip');
    await wide('아주 긴 카드');
    await small('외우기');
    await shot('long');
    await page.click('[data-grade=hard]');
    await page.click('#endDeck');
    if (await page.isVisible('#study')) { await page.click('#stop'); await page.click('#deck .rc-home'); }
    await wide('묶음 여럿');
    /* 9. 자판으로 */
    if (screen === 'pc') {
      await write('a = 1\nb = 2\nc = 3\nd = 4', '자판');
      await page.click('#writeGo');
      await page.check('[name=way][value=flip]', { force: true });
      await page.click('#go');
      for (const key of ['Space', 'Space', 'Space', '1', 'Enter', '2', 'Space', '3', 'Space', '3']) await page.keyboard.press(key);
      check('pc 자판으로 끝까지', await page.isVisible('#result') && /4장 가운데 3장/.test(await text('#endSay')), await text('#endSay').catch(() => ''));
    }
    check(`${screen} 화면 오류 없음`, !errors.length, errors.join(' / '));
    await context.close();
  }
  await browser.close();
  console.log(bad ? `나쁨 ${bad}` : '모두 좋음', shots);
  process.exit(bad ? 1 : 0);
})();
