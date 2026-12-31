// 방문자 시험용 브라우저: 여러 명이 각자 화면을 갖고, 사진만 보며 누른다 (코드·요소 이름은 못 씀)
// 켜기:  node automation/visitors.cjs serve <사진 둘 폴더> &
// 쓰기:  node automation/visitors.cjs <이름> open <주소> [phone|small|pc]   ·   tap x y   ·   type 글   ·   key Enter
//        folder 폴더 (폴더 고르는 창이 떴을 때. 그 폴더의 복사본으로 하니 진짜 파일은 그대로)   ·   inside (고른 폴더 안이 지금 어떤지)
//        twice x y (두 번 누르기)   ·   paste 글파일 (여러 줄 붙여 넣기)   ·   copy 글파일 (다른 앱에서 복사해 둔 셈)   ·   swipe x1 y1 x2 y2 (길게 누르지 않고 바로 긋기)
//        speak x y 소리파일 (그 자리 단추를 누르고 바로 마이크에 대고 그 소리로 말함)
//        share tab|window|screen|cancel (화면 고르는 창이 떴을 때. 지어낸 화면이 나옴)
//        scan 이름 (이 휴대폰 카메라로 그 사람 화면의 QR 을 비춤. 한 사람이 기기 둘을 쓰면 이름을 둘로: kim, kim-pc)
//        write 200 글 (1분 200타로 한 글쇠씩. '/' 는 엔터)
//        scroll 600   ·   drag x1 y1 x2 y2   ·   files 파일1 파일2 (파일 고르는 창이 떴을 때)   ·   look
// 명령마다 화면 사진 경로와 일어난 일(파일 창·내려받기·알림)을 알려 준다. 사람 역할과 부탁할 일: automation/visitors.md
const http = require('node:http');
const { typeKorean } = require('./korean_keys.cjs');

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
    if (!browser?.isConnected()) browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' }, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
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
      page.on('download', async (file) => { const to = `${me.dir}/받은파일/${file.suggestedFilename()}`; me.news.push(`파일을 내려받음: ${to}`); await file.saveAs(to); });
      page.on('dialog', (dialog) => { me.news.push(`알림 창: ${dialog.message() || '이 페이지를 나갈까요?'} (확인을 누름)`); dialog.accept(); });
      page.on('pageerror', (error) => me.news.push(`(화면 뒤 오류: ${error.message})`));
    };
    context.on('page', watch);
    // 폴더 고르는 창은 화면 없는 브라우저에서 안 뜸 → 브라우저 안의 비공개 폴더를 대신 건네줌
    await context.exposeFunction('visitorFolderOpened', () => { me.news.push('폴더 고르는 창이 떴음 → folder 로 고르세요'); });
    if (!device.isMobile) await context.addInitScript(() => { window.showDirectoryPicker = () => new Promise((ok) => { window.visitorFolder = ok; window.visitorFolderOpened(); }); });
    // 녹화할 화면을 고르는 창도 화면 없는 브라우저에서 안 뜸 → 지어낸 화면을 건네줌 (마이크·카메라는 브라우저의 가짜 장치)
    await context.exposeFunction('visitorShareOpened', (sound) => { me.news.push(`화면 고르는 창이 떴음: [브라우저 탭 | 창 | 전체 화면]${sound ? " 아래에 '오디오도 공유' 단추가 켜져 있음" : ''} → share 로 고르세요`); });
    if (!device.isMobile) await context.addInitScript(fakeScreen); else await context.addInitScript(() => { if (navigator.mediaDevices) navigator.mediaDevices.getDisplayMedia = undefined; });
    await context.addInitScript(fakeVoice);
    await context.newPage();
    people.set(name, me);
    await me.page.goto(url);
  }

  /** 페이지 안에서: 마이크만 켜면 speak 로 준 소리가 들어감 (그 전에는 조용함) */
  function fakeVoice() {
    if (!navigator.mediaDevices) return;
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    let words = null; // 말할 소리
    let mic = null;
    let saying = null;
    const start = async () => {
      if (!words || !mic?.out.stream.getTracks().some((track) => track.readyState === 'live')) return; // 앞 문장에서 쓰고 끈 마이크에는 말하지 않음
      const node = new AudioBufferSourceNode(mic.context, { buffer: await mic.context.decodeAudioData(Uint8Array.from(atob(words), (c) => c.charCodeAt(0)).buffer) });
      words = null;
      saying?.stop(); // 앞서 하던 말과 겹치지 않게 (12/31 멈춘 뒤에도 첫 소리가 이어져 두 목소리가 섞였음)
      saying = node;
      node.connect(mic.out);
      node.start(mic.context.currentTime + 0.6);
    };
    window.visitorSay = (data) => { words = data; start(); };
    navigator.mediaDevices.getUserMedia = async (want) => {
      if (want?.video && !want.audio) return real(want);
      const camera = want?.video ? (await real({ video: want.video })).getVideoTracks() : [];
      const context = new AudioContext();
      mic = { context, out: context.createMediaStreamDestination() };
      const quiet = new ConstantSourceNode(context, { offset: 0 }); // 말이 없을 때도 진짜 마이크처럼 조용한 소리가 이어지게
      quiet.connect(mic.out);
      quiet.start();
      start();
      return camera.length ? new MediaStream([...mic.out.stream.getTracks(), ...camera]) : mic.out.stream;
    };
  }

  /** 페이지 안에서: 화면 고르는 창 대신. share 가 오면 1초마다 바뀌는 지어낸 화면을 줌 */
  function fakeScreen() {
    if (!navigator.mediaDevices) return;
    let surface = 'browser';
    const settings = MediaStreamTrack.prototype.getSettings;
    MediaStreamTrack.prototype.getSettings = function () { return this.isFakeScreen ? { ...settings.call(this), displaySurface: surface } : settings.call(this); };
    navigator.mediaDevices.getDisplayMedia = (want) => new Promise((ok, no) => {
      window.visitorShareOpened(Boolean(want?.audio));
      window.visitorShare = (what) => {
        window.visitorShare = null;
        if (what === 'cancel') { no(new DOMException('Permission denied', 'NotAllowedError')); return; }
        surface = { tab: 'browser', window: 'window', screen: 'monitor' }[what];
        const canvas = Object.assign(document.createElement('canvas'), { width: 1600, height: 900 });
        const c = canvas.getContext('2d');
        const began = Date.now();
        const draw = () => { const n = Math.floor((Date.now() - began) / 1000); c.fillStyle = '#fff'; c.fillRect(0, 0, 1600, 900); c.fillStyle = '#0b5'; c.fillRect(0, 0, 1600, 90); c.fillStyle = '#fff'; c.font = '44px sans-serif'; c.fillText('행복시청 누리집 (지어낸 화면)', 40, 60); c.fillStyle = '#222'; c.font = '56px sans-serif'; ['1. 민원 신청 누르기', '2. 등본 고르기', '3. 주소 적기', '4. 신청하기'].forEach((t, i) => { c.fillStyle = i === n % 4 ? '#d00' : '#222'; c.fillText(t, 90, 220 + i * 130); }); c.fillText(`${n}초`, 1400, 850); };
        draw(); setInterval(draw, 200);
        const stream = canvas.captureStream(10);
        stream.getVideoTracks()[0].isFakeScreen = true;
        if (want?.audio && what !== 'window') { const a = new AudioContext(); const o = a.createOscillator(); const g = a.createGain(); g.gain.value = 0.05; const d = a.createMediaStreamDestination(); o.connect(g).connect(d); o.start(); stream.addTrack(d.stream.getAudioTracks()[0]); }
        ok(stream);
      };
    });
  }

  const DO = {
    look: () => {},
    speak: async (me, x, y, file) => { await me.page.evaluate((data) => window.visitorSay(data), require('node:fs').readFileSync(file).toString('base64')); await DO.tap(me, x, y); await me.page.waitForTimeout(8000); },
    tap: (me, x, y) => (me.touch ? me.page.touchscreen.tap(+x, +y) : me.page.mouse.click(+x, +y)),
    twice: async (me, x, y) => { if (!me.touch) { await me.page.mouse.dblclick(+x, +y); return; } await me.page.touchscreen.tap(+x, +y); await me.page.waitForTimeout(90); await me.page.touchscreen.tap(+x, +y); },
    // 화면이 붙여 넣기를 직접 받으면(그래프 도구처럼 입력 칸 밖에서도) 그대로, 아니면 입력 칸에 적음
    copy: async (me, file) => { // 다른 앱에서 글을 복사해 둔 셈: '붙여 넣기' 단추가 클립보드를 읽는 화면에서 씀
      const text = require('node:fs').readFileSync(file, 'utf8');
      await me.page.evaluate((t) => { navigator.clipboard.read = async () => [new ClipboardItem({ 'text/plain': new Blob([t], { type: 'text/plain' }) })]; navigator.clipboard.readText = async () => t; }, text);
    },
    paste: async (me, file) => {
      const text = require('node:fs').readFileSync(file, 'utf8');
      const taken = await me.page.evaluate((t) => { const d = new DataTransfer(); d.setData('text/plain', t); return !document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, text);
      if (!taken) await me.page.keyboard.insertText(text);
    },
    write: async (me, pace, ...words) => { const cdp = await me.context.newCDPSession(me.page); for (const [i, line] of words.join(' ').split('/').entries()) { if (i) await me.page.keyboard.press('Enter'); await typeKorean(cdp, line, () => me.page.waitForTimeout(Math.max(20, 60000 / pace))); } },
    type: (me, ...words) => me.page.keyboard.type(words.join(' ')),
    key: (me, key) => (key === 'F5' ? me.page.reload() : me.page.keyboard.press(key)), // 화면 없는 브라우저는 F5 로 새로고침이 안 됨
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
    // 카메라 흉내: 상대 화면에 QR 이 보일 때만 거기 담긴 주소를 엶 (QR 그림이 맞는지는 따로 시험)
    scan: async (me, whose) => {
      const seen = people.get(whose)?.page;
      const qr = seen?.locator('canvas[aria-label*="QR"]');
      if (!qr || !await qr.isVisible()) throw new Error('그 화면에 QR 이 안 보여요');
      const to = await qr.getAttribute('data-to');
      me.news.push(`카메라에 뜬 주소를 눌렀음: ${to}`);
      await me.page.goto('about:blank');
      await me.page.goto(to);
      await me.page.waitForTimeout(5000);
    },
    share: (me, what) => me.page.evaluate((w) => { if (!window.visitorShare) throw new Error('화면 고르는 창이 안 떠 있어요'); window.visitorShare(w); }, what),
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
    req.on('end', () => Promise.resolve().then(() => act(JSON.parse(body))).catch((error) => `안 됨: ${error.message.split('\n')[0]}`).then((text) => res.end(`${text}\n`)));
  }).listen(PORT, '127.0.0.1');
}
