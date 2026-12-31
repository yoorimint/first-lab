// 도구 코드에서 부르는 함수가 모두 어딘가에 있는지 (코드를 옮기다 import 한 줄을 빠뜨리면 단추를 눌러야만 드러나므로 미리 잡음)
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const TOOLS = new URL('../wordpress/themes/first-lab/tools/', import.meta.url);
const WORDS = new Set('if for while switch catch function return await typeof new of in do else import super yield case async void delete throw constructor get set'.split(' '));
const BROWSER = new Set('fetch alert confirm requestAnimationFrame cancelAnimationFrame requestIdleCallback matchMedia getComputedStyle addEventListener removeEventListener dispatchEvent postMessage close open focus scrollTo scrollBy getSelection createImageBitmap importScripts reportError print FileReaderSync OscillatorNode Image Option Worker Audio KeyboardEvent XMLSerializer IntersectionObserver ResizeObserver MutationObserver FileReader DOMParser OffscreenCanvas FontFace ImageData Path2D AudioContext OfflineAudioContext AudioBuffer AudioBufferSourceNode AudioWorkletNode registerProcessor GainNode VideoFrame VideoEncoder VideoDecoder AudioData MediaStream MediaRecorder RTCPeerConnection ClipboardItem SpeechSynthesisUtterance BarcodeDetector DataTransfer'.split(' '));

/** 글·정규식·설명을 지운 코드 (\`${안쪽}\` 의 코드는 남김) */
function bare(code) {
  let out = '';
  const depth = []; // 템플릿 안 ${ } 의 깊이
  for (let i = 0; i < code.length; i += 1) {
    const c = code[i];
    const two = code.slice(i, i + 2);
    if (two === '//') { i = code.indexOf('\n', i); if (i < 0) break; out += '\n'; continue; }
    if (two === '/*') { i = code.indexOf('*/', i) + 1; continue; }
    if (c === "'" || c === '"') { for (i += 1; code[i] !== c; i += 1) if (code[i] === '\\') i += 1; out += '0'; continue; }
    const back = () => { for (i += 1; code[i] !== '`'; i += 1) { if (code[i] === '\\') i += 1; else if (code.slice(i, i + 2) === '${') { depth.push(0); out += ' ('; i += 1; return; } } out += ' '; };
    if (c === '`') { back(); continue; }
    if (depth.length && c === '{') depth[depth.length - 1] += 1;
    if (depth.length && c === '}') { if (!depth.at(-1)) { depth.pop(); out += ') '; back(); continue; } depth[depth.length - 1] -= 1; }
    if (c === '/' && /(^|[(,=:[!&|?{};+\n>]|return|case|of)\s*$/.test(out.slice(-12))) {
      let inside = false;
      for (i += 1; code[i] !== '/' || inside; i += 1) { if (code[i] === '\\') i += 1; else if (code[i] === '[') inside = true; else if (code[i] === ']') inside = false; }
      out += '0';
      continue;
    }
    out += c;
  }
  return out;
}

/** 부르기만 하고 아무 데서도 정하지 않은 이름 */
export function missing(code) {
  const text = bare(code);
  const called = [...text.matchAll(/(?<![\w$.#])([A-Za-z_$][\w$]*)\s*\(/g)].filter((m) => !WORDS.has(m[1]) && !BROWSER.has(m[1]) && !(m[1] in globalThis));
  return [...new Set(called.map((m) => m[1]))].filter((name) => {
    const n = name.replace(/\$/g, '\\$');
    // 정한 곳: 부르는 꼴(이름 뒤 괄호)이 아닌 자리가 있거나, function 이름, 또는 { 이름() {} } 같은 짧은 함수
    return !new RegExp(`(?<![\\w$.])${n}(?![\\w$])(?!\\s*\\()|function\\*?\\s+${n}(?![\\w$])|(?:^|[{,;}]|async|get|set|\\*)\\s*${n}\\s*\\([^()]*\\)\\s*\\{`, 'm').test(text);
  });
}

test('빠뜨린 import 를 잡아냄', () => {
  assert.deepEqual(missing("import { a } from './a.js';\na(); long(1);"), ['long']);
  assert.deepEqual(missing("const f = (x) => x; f(`${g(1)} h(2)`); // z(1)\n'q(1)'; /k(1)/.test('');"), ['g']);
  assert.deepEqual(missing('function big() {} big(); const o = { put(a) { return a; } }; o.put(1);'), []);
});

for (const tool of readdirSync(TOOLS)) {
  let names = [];
  try { names = readdirSync(new URL(`${tool}/js/`, TOOLS)).filter((n) => n.endsWith('.js')); } catch { continue; }
  test(`${tool}: 문법이 맞음`, () => {
    for (const name of names) {
      const { status, stderr } = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: readFileSync(new URL(`${tool}/js/${name}`, TOOLS)), encoding: 'utf8' });
      assert.equal(status, 0, `${tool}/js/${name}\n${stderr}`);
    }
  });
  test(`${tool}: 몇 해 된 휴대폰에 없는 기능을 안 씀`, () => {
    for (const name of names) {
      const found = readFileSync(new URL(`${tool}/js/${name}`, TOOLS), 'utf8').match(/\b(?:Map|Object)\.groupBy|\bPromise\.(?:withResolvers|try)|\bArray\.fromAsync/);
      assert.equal(found, null, `${tool}/js/${name}: ${found?.[0]}`);
    }
  });
  test(`${tool}: 부르는 함수가 모두 있음`, () => {
    for (const name of names) assert.deepEqual(missing(readFileSync(new URL(`${tool}/js/${name}`, TOOLS), 'utf8')), [], `${tool}/js/${name}`);
  });
}
