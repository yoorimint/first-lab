// 영어 쉐도잉의 준비된 대화 소리 만들기. 문장마다 만든 뒤 받아쓰기로 다시 들어 보고, 글과 다르면 다른 씨앗으로 다시 만든다.
// 쓰는 법: node automation/make_shadow_sounds.cjs <사이트 주소(예: http://127.0.0.1:8899)> [대화 이름 …]   (사이트에 받아쓰기·목소리 도구가 있어야 함, ffmpeg)
// 결과: tools/shadow/sounds/<대화>.mp3 와 times.json { 대화: { of: 글의 지문, at: [[시작, 끝], …] } }, words.json (낱말마다 시작하는 때)
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const [site, ...only] = process.argv.slice(2);
const TOOL = path.join(__dirname, '../wordpress/themes/first-lab/tools/shadow');
const TOOLS = '/wp-content/themes/first-lab/tools';
const TRIES = 6;
const GAP = 0.5; // 문장 사이 (초)
const RATE = 44100;
/** 대화마다 두 사람의 목소리 [A, B]. 우리말에 '언니' 처럼 여자 말이 나오는 쪽은 여자 목소리로 */
const VOICES = [['M1', 'F1'], ['M2', 'F2'], ['M3', 'F3'], ['M4', 'F4'], ['M5', 'F5']];
const SPEEDS = [0.7, 0.78, 0.86]; // 쉬움·보통·어려움. 1 이면 너무 빨라 따라 하기 어려움
const ALONE = { present: 'F2', news: 'M3' };

const stampOf = (lesson) => createHash('sha1').update(SPEEDS[lesson.level] + lesson.lines.map((l) => `${l.who}|${l.en}`).join('\n')).digest('hex').slice(0, 12);

/** 낱말마다 시작하는 때(초)를 받아쓰기로 재어 둠: 화면에서 빨간 낱말을 누르면 그 낱말만 들려주려고. words.json { 대화: { of, at: [[초, …], …] } } */
async function markWords(page, lessons, times) {
  const file = path.join(TOOL, 'sounds/words.json');
  const words = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  await page.goto(`${site}/english-shadowing/`);
  for (const { id, lines } of lessons) {
    if (words[id]?.of === times[id].of) continue;
    const at = await page.evaluate(async ({ tools, name, texts }) => {
      const load = (part) => import(`${tools}/${part}`);
      const [{ lessonSounds }, { startsIn }] = await Promise.all(['shadow/js/sound.js', 'shadow/js/words.js'].map(load));
      const out = [];
      for (const [i, sound] of (await lessonSounds(name)).entries()) out.push(await startsIn(sound, texts[i]));
      return out;
    }, { tools: TOOLS, name: id, texts: lines.map((l) => l.en) });
    words[id] = { of: times[id].of, at };
    fs.writeFileSync(file, `${JSON.stringify(words)}\n`);
  }
}

(async () => {
  const { LESSONS } = await import(path.join(TOOL, 'js/lessons.js')).catch(() => { fs.copyFileSync(path.join(TOOL, 'js/lessons.js'), path.join(os.tmpdir(), 'lessons.mjs')); return import(path.join(os.tmpdir(), 'lessons.mjs')); });
  const list = path.join(TOOL, 'sounds/times.json');
  const times = fs.existsSync(list) ? JSON.parse(fs.readFileSync(list, 'utf8')) : {};
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(`${site}/text-to-speech/`);
  for (const [n, lesson] of LESSONS.entries()) {
    if (only.length ? !only.includes(lesson.id) : times[lesson.id]?.of === stampOf(lesson)) continue;
    const pair = VOICES[n % VOICES.length];
    const waves = [];
    for (const line of lesson.lines) {
      const voice = ALONE[lesson.id] ?? pair['AB'.indexOf(line.who)];
      const got = await page.evaluate(async ({ tools, text, voice: name, tries, speed }) => {
        const load = (file) => import(`${tools}/${file}`);
        const [{ speakers }, { tidy }, { listeners }, { heardAs }] = await Promise.all(['voice/js/libs.js', 'voice/js/sound.js', 'dictation/js/libs.js', 'shadow/js/match.js'].map(load));
        const signal = new AbortController().signal;
        const [mouth, ear] = [await speakers(() => {}, signal), await listeners(() => {}, signal)];
        let best = null;
        for (let seed = 1; seed <= tries && !(best?.score >= 1); seed += 1) {
          const wave = tidy(await mouth.say(text, name, { speed, seed, lang: 'en', steps: 10 }));
          const context = new OfflineAudioContext(1, Math.round(((wave.length / 44100) + 0.6) * 16000), 16000);
          const buffer = new AudioBuffer({ length: wave.length, numberOfChannels: 1, sampleRate: 44100 });
          buffer.copyToChannel(wave, 0);
          const node = new AudioBufferSourceNode(context, { buffer });
          node.connect(context.destination);
          node.start(0.3);
          const said = (await ear.hear((await context.startRendering()).getChannelData(0), 'en')).map((w) => w.text).join(' ');
          const { score } = heardAs(text, said);
          if (!best || score > best.score) best = { score, said, wave, seed };
        }
        let bytes = '';
        const raw = new Uint8Array(best.wave.buffer, best.wave.byteOffset, best.wave.byteLength);
        for (let i = 0; i < raw.length; i += 32768) bytes += String.fromCharCode(...raw.subarray(i, i + 32768));
        return { ...best, wave: btoa(bytes) };
      }, { tools: TOOLS, text: line.en, voice, tries: TRIES, speed: SPEEDS[lesson.level] });
      const raw = Buffer.from(got.wave, 'base64');
      waves.push(new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)));
      console.log(`${got.score >= 1 ? '좋음' : '확인'} ${lesson.id} ${voice} 씨앗${got.seed} ${(waves.at(-1).length / RATE).toFixed(1)}초 ${line.en}${got.score >= 1 ? '' : ` → ${got.said}`}`);
    }
    const at = [];
    const gap = Math.round(GAP * RATE);
    const whole = new Float32Array(waves.reduce((sum, w) => sum + w.length + gap, gap));
    let spot = gap;
    for (const wave of waves) { whole.set(wave, spot); at.push([spot, spot + wave.length].map((v) => Math.round((v / RATE) * 1000) / 1000)); spot += wave.length + gap; }
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-ar', '24000', '-b:a', '48k', '-map_metadata', '-1', path.join(TOOL, `sounds/${lesson.id}.mp3`)], { input: Buffer.from(whole.buffer) });
    times[lesson.id] = { of: stampOf(lesson), at };
    fs.writeFileSync(list, `${JSON.stringify(times)}\n`);
  }
  await markWords(page, LESSONS, times);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
