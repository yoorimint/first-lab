// 동영상 도구를 실제 브라우저로 끝까지 눌러 봄: node automation/video_walk.cjs <주소> [사진 둘 폴더]
// 시험 영상을 만들어 줄이기·자르기·움짤·소리를 차례로 하고, 나온 파일을 ffprobe 로 읽어 기대와 견준다
const { chromium, devices } = require('playwright');
const { execFileSync: run } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const [url, dir = os.tmpdir()] = process.argv.slice(2);
fs.mkdirSync(dir, { recursive: true });
const source = path.join(dir, 'walk.mp4');
run('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30', '-f', 'lavfi', '-i', 'sine', '-t', '6', '-c:v', 'libx264', '-preset', 'ultrafast', '-b:v', '8M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-metadata', 'location=+37.5+127.0/', source]);
const probe = (file) => JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]));

/** 할 일 → 화면에서 더 할 것, 결과가 맞는지 */
const JOBS = {
  shrink: { check: ({ format, streams }) => format.size < 5e6 && streams.length === 2 && !format.tags.location },
  cut: { act: (page) => page.fill('#to', '0:02').then(() => page.press('#to', 'Enter')), check: ({ format }) => Math.abs(format.duration - 2) < 0.2 },
  gif: { act: (page) => page.fill('#options [name=text]', '안녕하세요'), check: ({ streams }) => streams[0].codec_name === 'gif' && streams[0].width === 480 },
  sound: { check: ({ streams }) => streams.length === 1 && streams[0].codec_name === 'mp3' },
};

(async () => {
  const browser = await chromium.launch();
  const { defaultBrowserType, ...phone } = devices['Galaxy S9+'];
  const results = await Promise.all(Object.entries(JOBS).map(async ([job, { act, check }]) => {
    const page = await (await browser.newContext({ ...phone, acceptDownloads: true })).newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    await page.waitForSelector('.pt.is-ready');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click(`[data-start=${job}]`)]);
    await chooser.setFiles(source);
    await page.waitForSelector('#work:not([hidden])');
    await page.waitForTimeout(800);
    await act?.(page);
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(dir, `video-${job}.png`) });
    await page.click('#go');
    await page.waitForSelector('#done[open]', { timeout: 50000 });
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#doneSave')]);
    const out = path.join(dir, `video-${job}.out`);
    await file.saveAs(out);
    const ok = check(probe(out)) && !errors.length;
    console.log(ok ? '좋음' : '나쁨', job, await page.innerText('#doneInfo'), errors.join(' '));
    return ok;
  }));
  await browser.close();
  process.exitCode = results.every(Boolean) ? 0 : 1;
})();
