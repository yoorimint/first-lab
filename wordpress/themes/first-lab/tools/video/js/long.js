// 오래 걸리는 일: 화면이 꺼지지 않게 하고, 남은 시간과 그만두기를 보여 줌
import { busy, progress } from '../../pdf/js/ui.js';
import { remaining } from './plan.js';

/** run({ onProgress(0~1), stopped(), onCancel(그만두는 일) }) 의 결과. 그만두면 null */
export async function long(label, run) {
  const awake = await navigator.wakeLock?.request('screen').catch(() => null);
  let [stopped, cancel, began] = [false, () => {}, performance.now()];
  let last = 0;
  const onProgress = (ratio) => {
    if (ratio < last) began = performance.now(); // 다시 만드는 중이면 시간도 새로 잼
    last = ratio;
    const passed = (performance.now() - began) / 1000;
    progress(ratio, [`${label} ${Math.floor(ratio * 100)}%`, remaining(ratio, passed)].filter(Boolean).join('\n'));
  };
  try {
    return await busy(label, async () => {
      try { return await run({ onProgress, stopped: () => stopped, onCancel: (fn) => { cancel = fn; } }); } catch (e) { if (stopped) return null; throw e; }
    }, { stop: () => { stopped = true; cancel(); } });
  } finally { awake?.release().catch(() => {}); }
}
