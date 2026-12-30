// 근무표를 짜는 동안 화면이 멈추지 않게 따로 돌림
import { solveWell } from './solve.js';

self.onmessage = ({ data: { plan, days, fixed, seed } }) => {
  self.postMessage({ result: solveWell(plan, days, fixed, { seed, tell: (ratio) => { self.postMessage({ ratio }); } }) });
};
