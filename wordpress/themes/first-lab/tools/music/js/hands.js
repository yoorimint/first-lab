// 어느 음이 왼손이고 오른손인지. 손을 가르는 높이(음 번호)가 천천히 움직인다고 보고 가장 자연스러운 길을 찾음
const [LOW, HIGH] = [46, 74];
const SPAN = 14; // 한 손으로 같이 누르기 어려운 넓이 (반음)

/** list: chords() 의 결과. → 음마다 왼손인지 적은 [[true, false], …]. 한 손 곡이면 null */
export function splitHands(list) {
  if (isOneHand(list)) return null;
  const lines = Array.from({ length: HIGH - LOW + 1 }, (_, i) => LOW + i);
  let score = lines.map((s) => -Math.abs(s - 60) * 0.3);
  const back = [];
  list.forEach((c, k) => {
    // 바로 앞뒤(0.6초)에 친 음까지 함께 봄
    const near = list.slice(Math.max(0, k - 6), k + 7).filter((x) => Math.abs(x.at - c.at) < 0.6).flatMap((x) => x.notes.map((n) => n.pitch));
    const own = c.notes.map((n) => n.pitch);
    const cost = lines.map((s) => {
      const crowd = near.reduce((a, p) => a + Math.exp(-Math.abs(p + 0.5 - s) / 2.5), 0) / near.length;
      return 3 * crowd + 0.25 * (tooWide(own.filter((p) => p < s)) + tooWide(own.filter((p) => p >= s))) + 0.08 * (tooWide(near.filter((p) => p < s)) + tooWide(near.filter((p) => p >= s))) + 0.02 * Math.abs(s - 60);
    });
    const from = lines.map((_, j) => {
      let best = j;
      for (let i = 0; i < lines.length; i += 1) if (score[i] - Math.abs(i - j) * 0.35 > score[best] - Math.abs(best - j) * 0.35) best = i;
      return best;
    });
    score = lines.map((_, j) => score[from[j]] - Math.abs(from[j] - j) * 0.35 - cost[j]);
    back.push(from);
  });
  let at = score.indexOf(Math.max(...score));
  const path = [];
  for (let k = list.length - 1; k >= 0; k -= 1) { path[k] = lines[at]; at = back[k][at]; }
  return list.map((c, k) => c.notes.map((n) => n.pitch < path[k]));
}

const tooWide = (pitches) => (pitches.length ? Math.max(0, Math.max(...pitches) - Math.min(...pitches) - SPAN) : 0);

/** 거의 다 한 음씩이고 넓이도 좁으면 가락만 친 것 */
function isOneHand(list) {
  const pitches = list.flatMap((c) => c.notes.map((n) => n.pitch)).sort((a, b) => a - b);
  const wide = pitches[Math.floor(pitches.length * 0.97)] - pitches[Math.floor(pitches.length * 0.03)];
  return list.filter((c) => c.notes.length > 1).length < list.length * 0.12 && wide <= 21;
}
