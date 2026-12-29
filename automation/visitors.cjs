// 방문자 시험용 브라우저: 여러 명이 각자 화면을 갖고, 사진만 보며 누른다 (코드·요소 이름은 못 씀)
// 켜기:  node automation/visitors.cjs serve <사진 둘 폴더> &
// 쓰기:  node automation/visitors.cjs <이름> open <주소> [phone|small|pc]   ·   tap x y   ·   type 글   ·   key Enter
//        folder 폴더 (폴더 고르는 창이 떴을 때. 그 폴더의 복사본으로 하니 진짜 파일은 그대로)   ·   inside (고른 폴더 안이 지금 어떤지)
//        twice x y (두 번 누르기)   ·   paste 글파일 (여러 줄 붙여 넣기)   ·   swipe x1 y1 x2 y2 (길게 누르지 않고 바로 긋기)
//        scroll 600   ·   drag x1 y1 x2 y2   ·   files 파일1 파일2 (파일 고르는 창이 떴을 때)   ·   look
// 명령마다 화면 사진 경로와 일어난 일(파일 창·내려받기·알림)을 알려 준다. 사람 역할과 부탁할 일: automation/visitors.md
const http = require('node:http');

const PORT = 8977;
const [who, command, ...args] = process.argv.slice(2);

if (who !== 'serve') {
  const request = http.request({ port: PORT, method: 'POST' }, (res) => res.pipe(process.stdout));
  request.on('error', () => console.log('브라우저가 꺼져 있어요'));
  request.end(JSON.stringify({ who, command, args }));
} else {
  const { mkdirSync } = require('node:fs');
  const { chromium, devices } = require('playwright');
  const SCREENS = { phone: devices['iPhone 13'], small: devices['Galaxy S9+'], pc: { viewport: { width: 1280, height: 800 } } };
  const people = new Map();
  // 한글을 모르는 환경이면 크롬이 한글 이름 파일을 조용히 못 넘김 (12/29 방문자 6명이 '파일을 골라도 그대로'라고 신고 → 사이트가 아니라 이 도구 탓)
  let browser = null;
  /** 켜져 있는 브라우저. 메모리가 모자라 꺼졌으면 새로 켬 (12/29 방문자 4명이 '꺼져 있음'에 막혔음) */
  async function opened() {
    if (!browser?.isConnected()) browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } });
    return browser;
  }

  async function enter(name, url, screen = 'phone') {
    await people.get(name)?.context.close().catch(() => {});
    const { defaultBrowserType, ...device } = SCREENS[screen];
    const context = await (await opened()).newContext({ ...device, deviceScaleFactor: 1, locale: 'ko-KR', acceptDownloads: true });
    const me = { context, dir: `${command}/${name}`, shots: people.get(name)?.shots ?? 0, news: [], touch: !!device.hasTouch };
    mkdirSync(me.dir, { recursive: true });
    const watch = (page) => {
      me.page = page;
      page.on('filechooser', (chooser) => { me.chooser = chooser; me.news.push('파일 고르는 창이 떴음 → files 로 고르세요'); });
      page.on('download', async (file) => { const to = `${me.dir}/${file.suggestedFilename()}`; me.news.push(`파일을 내려받음: ${to}`); await file.saveAs(to); });
      page.on('dialog', (dialog) => { me.news.push(`알림 창: ${dialog.message() || '이 페이지를 나갈까요?'} (확인을 누름)`); dialog.accept(); });
      page.on('pageerror', (error) => me.news.push(`(화면 뒤 오류: ${error.message})`));
    };
    context.on('page', watch);
    // 폴더 고르는 창은 화면 없는 브라우저에서 안 뜸 → 브라우저 안의 비공개 폴더를 대신 건네줌
    await context.exposeFunction('visitorFolderOpened', () => { me.news.push('폴더 고르는 창이 떴음 → folder 로 고르세요'); });
    if (!device.isMobile) await context.addInitScript(() => { window.showDirectoryPicker = () => new Promise((ok) => { window.visitorFolder = ok; window.visitorFolderOpened(); }); });
    await context.newPage();
    people.set(name, me);
    await me.page.goto(url);
  }

  const DO = {
    look: () => {},
    tap: (me, x, y) => (me.touch ? me.page.touchscreen.tap(+x, +y) : me.page.mouse.click(+x, +y)),
    twice: async (me, x, y) => { if (!me.touch) { await me.page.mouse.dblclick(+x, +y); return; } await me.page.touchscreen.tap(+x, +y); await me.page.waitForTimeout(90); await me.page.touchscreen.tap(+x, +y); },
    paste: (me, file) => me.page.keyboard.insertText(require('node:fs').readFileSync(file, 'utf8')),
    type: (me, ...words) => me.page.keyboard.type(words.join(' ')),
    key: (me, key) => me.page.keyboard.press(key),
    scroll: (me, by) => me.page.mouse.wheel(0, +by),
    files: async (me, ...files) => { if (!me.chooser) throw new Error('파일 고르는 창이 안 떠 있어요'); await me.chooser.setFiles(files); me.chooser = null; },
    folder: async (me, from) => {
      const { readdirSync, readFileSync, statSync } = require('node:fs');
      const { basename, join } = require('node:path');
      const files = readdirSync(from, { recursive: true }).map(String).filter((f) => statSync(join(from, f)).isFile()).map((f) => [f, readFileSync(join(from, f)).toString('base64')]);
      me.folder = basename(from);
      await me.page.evaluate(async ([title, list]) => {
        if (!window.visitorFolder) throw new Error('폴더 고르는 창이 안 떠 있어요');
        const top = await (await navigator.storage.getDirectory()).getDirectoryHandle(title, { create: true });
        const empty = (await top.keys().next()).done; // 이미 고른 폴더면 바뀐 그대로
        for (const [name, data] of empty ? list : []) {
          let at = top;
          for (const step of name.split('/').slice(0, -1)) at = await at.getDirectoryHandle(step, { create: true });
          const out = await (await at.getFileHandle(name.split('/').at(-1), { create: true })).createWritable();
          await out.write(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
          await out.close();
        }
        window.visitorFolder(top);
      }, [me.folder, files]);
    },
    inside: async (me) => {
      const list = await me.page.evaluate(async (title) => {
        const out = [];
        const go = async (dir, up) => { for await (const h of dir.values()) if (h.kind === 'file') out.push(up + h.name); else await go(h, `${up}${h.name}/`); };
        await go(await (await navigator.storage.getDirectory()).getDirectoryHandle(title), '');
        return out.sort();
      }, me.folder);
      me.news.push(`폴더 '${me.folder}' 안 (${list.length}개):\n${list.join('\n')}`);
    },
    swipe: (me, ...spots) => DO.drag(me, ...spots, 0),
    drag: async (me, x1, y1, x2, y2, hold = 600) => {
      const { mouse } = me.page;
      if (!me.touch) { await mouse.move(+x1, +y1); await mouse.down(); await mouse.move(+x2, +y2, { steps: 12 }); await mouse.up(); return; }
      const cdp = await me.context.newCDPSession(me.page);
      const send = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
      await send('touchStart', +x1, +y1);
      await me.page.waitForTimeout(hold); // 길게 누름
      for (let i = 1; i <= 12; i++) { await send('touchMove', +x1 + ((x2 - x1) * i) / 12, +y1 + ((y2 - y1) * i) / 12); await me.page.waitForTimeout(20); }
      await send('touchEnd');
    },
  };

  async function act({ who: name, command: what, args: rest }) {
    if (what === 'open') await enter(name, ...rest);
    const me = people.get(name);
    if (!me) return '먼저 open 으로 여세요';
    if (what !== 'open') await DO[what](me, ...rest);
    await me.page.waitForTimeout({ open: 1500, files: 2500, folder: 2500 }[what] ?? 900);
    const shot = `${me.dir}/${String(++me.shots).padStart(2, '0')}.png`;
    await me.page.screenshot({ path: shot });
    return [`화면: ${shot}`, `주소: ${me.page.url()}`, ...me.news.splice(0)].join('\n');
  }

  http.createServer((req, res) => {
    let body = '';
    req.on('data', (part) => { body += part; });
    req.on('end', () => act(JSON.parse(body)).catch((error) => `안 됨: ${error.message.split('\n')[0]}`).then((text) => res.end(`${text}\n`)));
  }).listen(PORT, '127.0.0.1');
}
