// 오래 걸리는 일: 화면이 꺼지지 않게 하고, 남은 시간과 그만두기를 보여 줌
import { busy, progress } from '../../pdf/js/ui.js';
import { remaining } from './plan.js';

const phone = matchMedia('(pointer: coarse)').matches;
/** 휴대폰은 다른 앱으로 넘어가면 이 화면을 재워 버림. 몇 분 걸릴 때만 알림 */
const stay = (left) => (phone && /분/.test(left) ? '다른 앱을 열면 멈출 수 있으니 이 화면을 켜 두세요' : '');

/** run({ onProgress(0~1, 하는 일), stopped(), onCancel(그만두는 일) }) 의 결과. 그만두면 null */
export async function long(label, run) {
  const awake = await navigator.wakeLock?.request('screen').catch(() => null);
  let [stopped, cancel, began] = [false, () => {}, performance.now()];
  let last = 0;
  const onProgress = (ratio, doing = label) => {
    if (ratio < last) began = performance.now(); // 다시 만드는 중이면 시간도 새로 잼
    last = ratio;
    const passed = (performance.now() - began) / 1000;
    const left = remaining(ratio, passed);
    progress(ratio, [`${doing} ${Math.floor(ratio * 100)}%`, left, stay(left)].filter(Boolean).join('\n'));
  };
  try {
    return await busy(label, async () => {
      try { return await run({ onProgress, stopped: () => stopped, onCancel: (fn) => { cancel = fn; } }); } catch (e) { if (stopped) return null; throw e; }
    }, { stop: () => { stopped = true; cancel(); } });
  } finally { awake?.release().catch(() => {}); }
}
