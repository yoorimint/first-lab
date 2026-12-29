// 두 기기 잇기: 서버 쪽지함(first-lab-meet.php)에서 서로를 찾고, 그다음은 기기끼리 바로 (WebRTC). 화면과 상관없음
// host 가 먼저 와 기다리고, guest 가 쪽지를 두면 host 가 제안(offer)을, guest 가 답(answer)을 적음
const HERE = '/wp-json/firstlab/v1/meet';
const EVERY = 2000; // 쪽지함을 보는 사이 (ms). 두 기기가 같은 집 주소로 물으니 더 잦으면 서버가 막음
const LATE = 5000; // 5분 넘게 아무도 안 오면 천천히 (켜 놓고 잊은 창이 서버를 계속 두드리지 않게)
const SOON = 700; // 서로 찾은 뒤에는 잠깐 자주
const GATHER = 1500; // 주소 모으기를 기다리는 시간
const AGAIN = 240000; // 서버가 쪽지를 10분 뒤 지우니 그 전에 다시 둠
const OPEN_IN = 20000; // 제안을 주고받은 뒤 이만큼 지나도 안 이어지면 막힌 것
const STUN = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }]; // 와이파이가 서로 다를 때 바깥 주소를 알려 줌

const sleep = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
export const newId = (bytes = 16) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');

export class MeetError extends Error { constructor(kind) { super(kind); this.kind = kind; } }
async function ask(body) {
  let res;
  try { res = await window.fetch(HERE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); } catch { throw new MeetError('offline'); }
  const reply = await res.json().catch(() => ({}));
  if (!res.ok) throw new MeetError(res.status === 429 && !reply.error ? 'busy' : reply.error ?? 'off');
  return reply;
}
export const openCode = async (room) => (await ask({ do: 'open', room })).code;
export const shutCode = (room, code) => ask({ do: 'shut', room, code }).catch(() => {}); // 못 지워도 10분 뒤 없어짐
export const keyOf = (room) => room.slice(-10); // QR 에만 담음: 같은 와이파이의 남이 번호를 많이 틀려도 막히지 않게
export const joinCode = async (code, key) => (await ask({ do: 'join', code, key })).room;

/** 주소를 다 모은 한 장짜리 설명으로 (쪽지 한 번에 끝나게) */
async function described(pc) {
  if (pc.iceGatheringState !== 'complete') await Promise.race([sleep(GATHER), new Promise((ok) => { pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && ok()); })]);
  return pc.localDescription.sdp;
}

/** 상대를 기다렸다 이음. on.open(channel), on.blocked() 서로 찾았지만 못 이어짐, on.error(MeetError)
 * → { stop() }. 이어지면 스스로 멈추고, 끊긴 뒤 다시 기다리려면 새로 부름 */
export function meet({ room, side, on }) {
  const me = newId(8);
  let over = false;
  let pc = null;
  let peer = ''; // 지금 잇고 있는 상대
  const stop = () => { over = true; };
  const drop = () => { pc?.close(); pc = null; peer = ''; };
  const began = Date.now();
  const rest = () => sleep(pc ? SOON : Date.now() - began > 300000 ? LATE : EVERY);
  let left = null; // 마지막에 둔 쪽지와 때
  const swap = async (fresh) => {
    const box = fresh ?? (Date.now() - left.at > AGAIN ? left.box : null);
    if (box) left = { box, at: Date.now() };
    const { box: other } = await ask({ do: 'swap', room, side, ...(box && { box: JSON.stringify(box) }) });
    try { return JSON.parse(other) ?? {}; } catch { return {}; }
  };
  let tried = 0;
  const fresh = () => {
    if (pc && Date.now() - tried > OPEN_IN - 5000) on.blocked(); // 상대가 먼저 포기하고 다시 걸어 옴 → 우리 시계도 다 된 것으로
    drop();
    tried = Date.now();
    const mine = new RTCPeerConnection({ iceServers: STUN });
    pc = mine;
    setTimeout(() => { if (pc === mine && !over) { drop(); on.blocked(); } }, OPEN_IN);
    return mine;
  };
  const watch = (mine, channel) => {
    channel.binaryType = 'arraybuffer';
    const open = () => { if (over || pc !== mine) return; over = true; mine.addEventListener('connectionstatechange', () => mine.connectionState === 'failed' && channel.dispatchEvent(new Event('close'))); on.open(channel, () => mine.close()); };
    if (channel.readyState === 'open') open(); else channel.addEventListener('open', open, { once: true });
  };

  async function host() {
    let offer = null;
    for (let box = { id: me }; !over; await rest()) {
      const other = await swap(box);
      box = null;
      if (over || !other.id) continue;
      if (other.id !== peer) {
        const mine = fresh();
        peer = other.id;
        watch(mine, mine.createDataChannel('files'));
        await mine.setLocalDescription(await mine.createOffer());
        offer = newId(8);
        box = { id: me, for: peer, offer, sdp: await described(mine) };
      } else if (other.to === offer && pc?.signalingState === 'have-local-offer') await pc.setRemoteDescription({ type: 'answer', sdp: other.sdp });
    }
  }
  async function guest() {
    let done = '';
    for (let box = { id: me }; !over; await rest()) {
      const other = await swap(box);
      box = null;
      if (over || other.for !== me || other.offer === done) continue;
      done = other.offer;
      const mine = fresh();
      mine.addEventListener('datachannel', (e) => watch(mine, e.channel));
      await mine.setRemoteDescription({ type: 'offer', sdp: other.sdp });
      await mine.setLocalDescription(await mine.createAnswer());
      box = { id: me, to: done, sdp: await described(mine) };
    }
  }
  (async () => {
    let tries = 0;
    while (!over) {
      try { await (side === 'host' ? host() : guest()); } catch (e) {
        if (over) return;
        const kind = e instanceof MeetError ? e.kind : 'off';
        if (!['offline', 'busy'].includes(kind) || ++tries > 5) { stop(); drop(); on.error(new MeetError(kind)); return; }
        await sleep(EVERY * tries); // 잠깐 끊긴 것이면 다시
      }
    }
  })();
  return { stop() { if (over) return; stop(); drop(); } };
}
