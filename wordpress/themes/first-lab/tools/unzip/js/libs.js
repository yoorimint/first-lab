// 압축을 풀고 만드는 작업기(워커)와 이야기하기. 큰 파일을 풀어도 화면이 안 멈춤
let worker = null;
let calls = 0;
const waiting = new Map(); // 번호 → { ok, no, onProgress }

function start() {
  if (worker) return worker;
  const file = new URL('worker.js', import.meta.url).href;
  worker = new Worker(import.meta.resolve?.(file) ?? file, { type: 'module' });
  worker.onmessage = ({ data: { id, progress, result, error } }) => {
    const call = waiting.get(id);
    if (!call) return;
    if (progress !== undefined) { call.onProgress?.(progress); return; }
    waiting.delete(id);
    if (error) call.no(Object.assign(new Error(error.message), { code: error.code })); else call.ok(result);
  };
  worker.onerror = (e) => { e.preventDefault(); stop(new Error('압축을 다루는 부품을 못 켰어요. 새로고침한 뒤 다시 해 주세요')); };
  return worker;
}
/** 하던 일을 그만둠. 기다리던 곳에는 why 로 알림 (없으면 null 을 돌려줌) */
export function stop(why = null) {
  worker?.terminate();
  worker = null;
  for (const { ok, no } of waiting.values()) { if (why) no(why); else ok(null); }
  waiting.clear();
}
/** op: 'open' | 'extract' | 'pack' */
export function ask(op, args, onProgress) {
  const id = (calls += 1);
  return new Promise((ok, no) => { waiting.set(id, { ok, no, onProgress }); start().postMessage({ id, op, args }); });
}
