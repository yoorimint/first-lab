// 화면과 따로 도는 일꾼. 소리 조각을 받아 목소리를 돌려줌
import { openNet } from './net.js';

let net;

const jobs = {
  async load({ engine, weights }) { net = await openNet(engine, weights, (part) => postMessage({ part })); return []; },
  run: ({ left, right }) => net(left, right),
};

onmessage = async ({ data: { job, ...rest } }) => {
  try {
    const done = await jobs[job](rest);
    postMessage({ done }, done.map((side) => side.buffer));
  } catch (e) { postMessage({ failed: String(e?.message ?? e) }); }
};
