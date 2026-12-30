// PPT 만들기: 드문 글 × 모든 모양 × 모든 디자인 × 모든 저장. node automation/slides_walk.cjs <주소> [폴더] [사진]
// 저장한 PPT 를 풀어 글이 빠졌는지, 파일 조각이 서로 맞는지, 리브레오피스가 있으면 정말 열리는지까지 봄
const { execFileSync } = require('node:child_process');
const { download } = require('./download.cjs');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const [url, dir = path.join(require('node:os').tmpdir(), 'slides-walk'), photo = ''] = process.argv.slice(2);
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });
let bad = 0;
const check = (name, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', name, ok ? '' : String(more).slice(0, 300)); };
const has = (tool) => { try { execFileSync('which', [tool]); return true; } catch { return false; } };

const RULES = '/mnt/skills/public/pptx/scripts/office/validate.py'; // 파워포인트 규격 검사 (있는 기계에서만). 어긋나면 진짜 파워포인트가 '복구' 창을 띄움
const TEXTS = {
  빈줄로: '봄 소풍 안내\n2026년 4월\n\n준비물\n물\n도시락\n돗자리\n\n시간표\n9시 모이기\n10시 출발',
  제목으로: '# 표지 제목\n이름\n\n## 줄\n- 가\n  - 작은 줄\n- 나 **굵게** 다\n\n## 숫자\n- 35% 줄어듦\n- 150명 손님\n\n## 차례\n1. 묻기: 직접\n2. 재기: 시간\n3. 하기: 바로\n\n## 상자\n- 하나: 설명\n- 둘: 설명\n- 셋: 설명\n\n## 견주기\n- 전\n  - 가\n- 뒤\n  - 나\n\n## 말\n> 한눈에 보여요\n손님\n메모: 천천히\n\n## 큰 제목만\n\n## 감사합니다\n질문 받습니다',
  인공지능: '물론입니다! 아래에 정리해 드릴게요.\n\n---\n\n### 슬라이드 1: 표지\n**제목:** 바다 쓰레기\n**부제:** 우리가 줄일 수 있을까\n\n---\n\n### 슬라이드 2: 얼마나 많을까\n| 해 | 수거량(톤) |\n|---|---|\n| 2022 | 126000 |\n| 2023 | 131000 |\n| 2024 | 118000 |\n\n**발표자 노트:** 숫자는 [확인 필요]\n\n---\n\n### 슬라이드 3: 할 일\n* 덜 쓰기\n* 다시 쓰기\n\n필요하시면 더 만들어 드릴까요?',
  엑셀: '# 매출\n\n## 달마다\n달\t매출(만원)\t손님\n1월\t1,200\t900\n2월\t-1,400\t1,020\n3월\t1,750.5\t1,310\n설명 한 줄\n\n## 명단\n이름\t전화\t<메모>\n김하늘\t010-1234-5678\t"따옴표" & 앤드\n이도윤\t02-123-4567\t',
  특수: '# <b>&"\'</b> 😀👨‍👩‍👧\n\n## 전각ＡＢＣ　끝\u0007\n- C:\\폴더\\파일 $& $1 {중괄호}\n- '.concat('붙여쓴긴줄'.repeat(30)),
  긴글: `# 긴 글\n\n${Array.from({ length: 12 }, (_, k) => `## ${k + 1}번째 장\n${Array.from({ length: 12 }, (_, i) => `- ${k}-${i} 이 줄은 길이가 어느 정도 되는 내용입니다 `.repeat(1 + (i % 3))).join('\n')}`).join('\n\n')}`,
  한글자: '가',
};
/** pptx → 장마다의 글, 메모, 빠진 조각 */
function openDeck(file) {
  const names = execFileSync('unzip', ['-Z1', file], { encoding: 'utf8' }).trim().split('\n');
  const read = (name) => execFileSync('unzip', ['-p', file, name.replace(/([[\]])/g, '\\$1')], { encoding: 'utf8', maxBuffer: 5e7 });
  const slides = names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => a.match(/\d+/)[0] - b.match(/\d+/)[0]);
  const words = (xml) => [...xml.matchAll(/<a:p>(.*?)<\/a:p>/gs)].map((p) => [...p[1].matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((t) => t[1]).join('')).join('\n').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');
  const lost = [];
  for (const rel of names.filter((n) => n.endsWith('.rels'))) for (const [, target] of read(rel).matchAll(/Target="([^"]+)"/g)) { const at = path.posix.join(path.posix.dirname(path.posix.dirname(rel)), target); if (!names.includes(at)) lost.push(`${rel} → ${at}`); }
  const types = read('[Content_Types].xml');
  for (const n of names) if (n.endsWith('.xml') && n !== '[Content_Types].xml' && !types.includes(`PartName="/${n}"`)) lost.push(`종류 없음 ${n}`);
  for (const n of names.filter((x) => /\.(xml|rels)$/.test(x))) { try { execFileSync('python3', ['-c', 'import sys,xml.dom.minidom as m;m.parseString(sys.stdin.buffer.read())'], { input: read(n), stdio: ['pipe', 'pipe', 'pipe'] }); } catch { lost.push(`깨진 글 ${n}`); } }
  return { text: slides.map((n) => words(read(n))), notes: names.filter((n) => /notesSlides\/notesSlide\d+\.xml$/.test(n)).map((n) => words(read(n))).join('\n'), charts: names.filter((n) => /charts\/chart\d+\.xml$/.test(n)).map(read), lost };
}
const plain = (t) => t.normalize('NFC').replace(/\*\*|\s|[\u0000-\u001f]/g, '');

(async () => {
  const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } });
  for (const [screen, device] of Object.entries({ phone: devices['Galaxy S9+'], pc: { viewport: { width: 1280, height: 860 } } })) {
    const context = await browser.newContext({ ...device, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const said = () => page.innerText('#toast').catch(() => '');
    page.on('dialog', (d) => d.accept());
    const open = async () => { await page.goto(url, { waitUntil: 'networkidle' }); };
    const count = () => page.locator('#strip button').count();
    const where = () => page.innerText('#where');
    const settle = () => page.waitForTimeout(260);
    const wide = async (name) => { const [a, b] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); check(`${screen} ${name} 옆으로 안 넘침`, a <= b, `${a} > ${b}`); };
    const put = async (text) => { if (await page.isVisible('#home')) await page.click('#home'); await page.click('#paste'); await page.fill('#text', text); await settle(); };
    /** 단추를 눌러 받은 파일 → 경로 */
    const take = async (press) => {
      const file = await download(page, press);
      const to = path.join(dir, `${screen}-${Date.now()}-${file.suggestedFilename()}`);
      await file.saveAs(to);
      await page.click('#doneClose');
      return to;
    };
    const saveOther = (type, which) => take(async () => { await page.click('#other'); await page.check(`#askFields input[value=${type}]`); await page.check(`#askFields input[value=${which}]`); await page.click('#askGo'); });

    await open();
    await wide('첫 화면');

    /* 1. 글마다: 장 수, 모든 모양 × 모든 디자인이 그려짐, PPT 에 글이 다 있음 */
    for (const [name, text] of Object.entries(TEXTS)) {
      await put(text);
      const pages = await count();
      check(`${screen} ${name} 장 ${pages}`, pages > 0);
      await wide(name);
      const kinds = [];
      for (let i = 0; i < Math.min(pages, 9); i += 1) {
        await page.locator('#strip button').nth(i).click();
        for (const kind of await page.$$eval('#kind option', (all) => all.map((o) => o.value))) {
          await page.selectOption('#kind', kind);
          kinds.push(kind);
          const blank = await page.evaluate(() => { const c = document.querySelector('#view'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const seen = new Set(); for (let p = 0; p < d.length; p += 4 * 97) seen.add((d[p] << 16) | (d[p + 1] << 8) | d[p + 2]); return seen.size < 3; });
          if (blank) check(`${screen} ${name} ${i + 1}장 ${kind} 그려짐`, false, '빈 그림');
        }
        await page.selectOption('#kind', { index: 0 });
      }
      check(`${screen} ${name} 모양 ${kinds.length}번 모두 그려짐`, true);
      const file = await take(() => page.click('#save'));
      const deck = openDeck(file);
      check(`${screen} ${name} PPT 조각이 맞음`, !deck.lost.length, deck.lost.join(' | '));
      if (fs.existsSync(RULES)) { let out = ''; try { out = execFileSync('python3', [RULES, file], { encoding: 'utf8' }); } catch (e) { out = `${e.stdout}`; } check(`${screen} ${name} 파워포인트 규격`, /PASSED/.test(out), out); }
      check(`${screen} ${name} PPT 장 수`, deck.text.length === pages, `${deck.text.length} ≠ ${pages}`);
      const all = plain(`${deck.text.join('')}${deck.notes}${deck.charts.map((c) => [...c.matchAll(/<c:v>([^<]*)</g)].map((m) => m[1]).join(' ')).join('')}`);
      // 본문의 낱말이 하나도 빠지지 않아야 함 (표시·인사말·장 번호는 빼고 봄). 그래프의 숫자는 쉼표를 뗀 값
      const words = text.replace(/^(물론|필요하시면).*$/gm, '').replace(/^#+\s*(?:슬라이드 \d+:)?|^---$|\|?-{3,}\|?/gm, ' ').replace(/\*\*(제목|부제|발표자 노트):\*\*|^메모:|표지\n/gm, ' ').replace(/^\s*(?:[-*>]|\d\.)\s/gm, ' ').replace(/[|:]/g, ' ').split(/\s+/).map((w) => plain(w)).filter((w) => w && !(name === '인공지능' && ['표지', '해'].includes(w))); // '해'는 그래프에 딸린 엑셀 자료의 첫 칸에만
      const missing = words.filter((w) => !all.includes(w) && !all.includes(w.replace(/,/g, '')));
      check(`${screen} ${name} 글이 모두 들어감`, !missing.length, missing.slice(0, 6).join(' / '));
      if (screen === 'pc' && has('soffice')) {
        execFileSync('soffice', [`-env:UserInstallation=file://${require('os').tmpdir()}/soffice-${process.pid}`, '--headless', '--convert-to', 'pdf', '--outdir', dir, file], { stdio: 'ignore', timeout: 120000 });
        const info = execFileSync('pdfinfo', [file.replace(/\.pptx$/, '.pdf')], { encoding: 'utf8' });
        check(`${name} 다른 프로그램에서 열림`, Number(info.match(/Pages:\s+(\d+)/)?.[1]) === pages, info);
      }
    }
    /* 2. 디자인 × PDF·그림 × 모든 장·지금 장 */
    await put(TEXTS.제목으로);
    const pages = await count();
    for (let i = 0; i < await page.locator('#looks button').count(); i += 1) {
      await page.locator('#looks button').nth(i).click();
      await settle();
      const name = await page.locator('#looks button').nth(i).innerText();
      const pdf = await saveOther('pdf', 'all');
      const text = execFileSync('pdftotext', [pdf, '-'], { encoding: 'utf8' });
      check(`${screen} ${name} PDF ${pages}쪽, 글이 골라짐`, Number(execFileSync('pdfinfo', [pdf], { encoding: 'utf8' }).match(/Pages:\s+(\d+)/)[1]) === pages && ['표지제목', '굵게', '150명', '감사합니다'].every((w) => plain(text).includes(w)), plain(text).slice(0, 200));
    }
    const one = await saveOther('pdf', 'this');
    check(`${screen} 지금 장만 PDF`, /Pages:\s+1\b/.test(execFileSync('pdfinfo', [one], { encoding: 'utf8' })));
    const pics = await saveOther('png', 'all');
    check(`${screen} 그림 ${pages}장`, execFileSync('unzip', ['-Z1', pics], { encoding: 'utf8' }).trim().split('\n').length === pages);
    const pic = fs.readFileSync(await saveOther('png', 'this'));
    check(`${screen} 그림 크기 1920×1080`, pic.readUInt32BE(16) === 1920 && pic.readUInt32BE(20) === 1080);

    const paper = await saveOther('paper', 'all');
    const printed = plain(execFileSync('pdftotext', [paper, '-'], { encoding: 'utf8' }));
    check(`${screen} 인쇄물: 두 장씩, 할 말도`, Number(execFileSync('pdfinfo', [paper], { encoding: 'utf8' }).match(/Pages:\s+(\d+)/)[1]) === Math.ceil(pages / 2) && ['천천히', '감사합니다', '150명'].every((w) => printed.includes(w)), printed.slice(0, 200));
    for (const size of ['1.3', '1.6', '1']) { await page.selectOption('#big', size); await settle(); const deck = openDeck(await take(() => page.click('#save'))); check(`${screen} 글씨 ${size}`, !deck.lost.length && deck.text.length === pages); }

    /* 되돌리기·지우기·예전 것 */
    const whole = await page.inputValue('#text');
    await page.click('#text'); check(`${screen} 보기 글을 눌러도 전체 선택 안 됨`, await page.$eval('#text', (e) => e.selectionStart === e.selectionEnd));
    await page.click('#clear'); check(`${screen} 지우고 내 글 넣기`, (await page.inputValue('#text')) === '');
    await page.keyboard.type('새 글'); await page.waitForTimeout(100);
    for (let i = 0; i < 3 && (await page.inputValue('#text')) !== whole; i += 1) await page.click('#undo');
    check(`${screen} 여러 번 되돌리기`, (await page.inputValue('#text')) === whole);

    /* 3. 장 다루기: 넣기·옮기기·지우기·되돌리기, 고른 모양이 따라감 */
    await put(TEXTS.제목으로);
    await page.locator('#strip button').nth(1).click();
    await page.selectOption('#kind', 'cards');
    await settle();
    await page.click('#down');
    await settle();
    check(`${screen} 옮긴 장을 따라가고 모양도 그대로`, (await where()).startsWith('3 /') && (await page.inputValue('#kind')) === 'cards', `${await where()} ${await page.inputValue('#kind')}`);
    await page.click('#up'); await settle();
    check(`${screen} 다시 앞으로`, (await where()).startsWith('2 /') && (await page.inputValue('#kind')) === 'cards', await where());
    await page.click('#add'); await settle();
    check(`${screen} 새 장`, (await count()) === pages + 1 && (await where()).startsWith('3 /'), `${await count()} ${await where()}`);
    await page.click('#remove'); await settle();
    check(`${screen} 지우기`, (await count()) === pages, await count());
    await page.click('#toast button'); await settle();
    check(`${screen} 되돌리기`, (await count()) === pages + 1, await count());
    for (let i = 0; i < pages + 1; i += 1) await page.click('#remove');
    await settle();
    check(`${screen} 다 지워도 멈추지 않음`, (await count()) === 0 && (await page.isDisabled('#save')), await count());
    await page.fill('#text', '다시\n쓰기'); await settle();
    check(`${screen} 다시 쓰면 살아남`, (await count()) === 1 && (await page.isEnabled('#save')));

    /* 4. 사진: 어느 장에 넣어도 보이고, PPT 에 들어감 */
    if (photo) {
      await put(TEXTS.제목으로);
      for (let i = 0; i < pages; i += 1) { await page.locator('#strip button').nth(i).click(); await page.setInputFiles('#photoFile', photo); await page.waitForFunction(() => !document.querySelector('#dropPhoto').hidden && !document.querySelector('#busy').open); await settle(); check(`${screen} ${i + 1}장 사진 자리`, await page.isVisible('#photoTip'), await page.inputValue('#kind')); }
      const box = await page.locator('#view').boundingBox();
      const file = await take(() => page.click('#save'));
      const inside = execFileSync('unzip', ['-Z1', file], { encoding: 'utf8' }).split('\n').filter((n) => /media\//.test(n)).length;
      if (fs.existsSync(RULES)) check(`${screen} 사진 든 PPT 규격`, /PASSED/.test(execFileSync('python3', [RULES, file], { encoding: 'utf8' })));
      check(`${screen} PPT 에 사진 ${pages}장`, inside === pages && !openDeck(file).lost.length, inside);
      const pdf = await saveOther('pdf', 'all');
      check(`${screen} PDF 에 사진`, execFileSync('pdfimages', ['-list', pdf], { encoding: 'utf8' }).split('\n').filter((l) => /jpeg/.test(l)).length === pages);
      check(`${screen} 미리보기 비율`, Math.abs(box.width / box.height - 16 / 9) < 0.05, box.width / box.height);
      await page.click('#dropPhoto'); check(`${screen} 사진 빼기`, await page.isHidden('#dropPhoto'));
    }
    /* 5. 발표: 끝까지 가고 돌아옴 */
    await put(TEXTS.제목으로);
    for (const how of ['show', 'practice']) {
      await page.click('#show'); await page.check(`#askFields input[value=${how}]`); await page.click('#askGo');
      for (let i = 0; i < pages + 3; i += 1) await page.keyboard.press('ArrowRight');
      check(`${screen} ${how} 끝까지`, (await page.innerText('#stageWhere')) === `${pages} / ${pages}`, await page.innerText('#stageWhere'));
      for (let i = 0; i < 2; i += 1) await page.keyboard.press('ArrowLeft');
      if (how === 'practice') check(`${screen} 연습 메모`, /천천히/.test(await page.innerText('#stageText')) && (await page.isVisible('#stageNote')), await page.innerText('#stageText'));
      await page.keyboard.press('Escape');
      check(`${screen} ${how} 끝내면 그 장`, (await page.isHidden('#stage')) && (await where()).startsWith(`${pages - 2} /`), await where());
      await page.click('#prev'); // 뒤 화면이 다시 눌림
    }
    /* 6. 이어서 하기, 파일, 보기 글, AI */
    await page.waitForTimeout(700); await open();
    await page.click('#last'); await settle();
    check(`${screen} 지난번 것 이어서`, (await count()) === pages, await count());
    await page.click('#home'); await page.click('#forget'); await page.waitForTimeout(200);
    check(`${screen} 지난번 것 지우기`, await page.isHidden('#last'));
    const memo = path.join(dir, '메모.txt'); fs.writeFileSync(memo, TEXTS.빈줄로);
    await page.setInputFiles('#file', memo); await settle(); check(`${screen} 메모장 열기`, (await count()) === 3, await count());
    const junk = path.join(dir, '한글.hwp'); fs.writeFileSync(junk, Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0]));
    const kept = await page.inputValue('#text');
    await page.setInputFiles('#file', junk); await settle(); check(`${screen} 못 여는 파일은 알리고 그대로`, /워드\(docx\)/.test(await said()) && (await page.inputValue('#text')) === kept, await said());
    await page.click('#home');
    for (const key of ['school', 'report', 'lesson', 'shop']) { await page.click(`[data-sample=${key}]`); await settle(); check(`${screen} 보기 ${key}`, (await count()) > 5, await count()); await page.click('#home'); }
    await page.click('#askAi'); await page.click('#askGo'); check(`${screen} 주제를 안 적으면 알림`, /무엇을 발표/.test(await said()));
    await page.fill('#askFields input[name=topic]', '바다'); await page.click('#askGo'); await settle();
    check(`${screen} AI 창의 다음 단추`, await page.evaluate(() => document.querySelector('#aiGo').classList.contains('pt-main') && document.querySelectorAll('#aiBox .pt-main').length === 1));
    await page.click('#aiGo'); check(`${screen} 답 넣을 빈 칸`, (await page.isVisible('#text')) && (await page.inputValue('#text')) === '');
    check(`${screen} AI 에게 시킬 말`, /주제: 바다/.test(await page.evaluate(() => navigator.clipboard.readText())));
    check(`${screen} 오류 없음`, !errors.length, errors.join(' | '));
    await context.close();
  }
  await browser.close();
  console.log(bad ? `나쁨 ${bad}개` : '모두 좋음');
  process.exitCode = bad ? 1 : 0;
})();
