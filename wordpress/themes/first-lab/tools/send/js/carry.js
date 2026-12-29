// 이어진 길로 파일과 글을 주고받음. 화면과 상관없음
// 말(JSON)과 파일 조각(이진)을 한 길에 차례로 보내므로, 조각은 늘 바로 앞의 'file' 것
const PIECE = 65536;
const PING = 4000;
const QUIET = 25000; // 이만큼 아무 말도 안 들리면 끊긴 것 (휴대폰 화면이 꺼지면 닫혔다는 말도 안 옴)
const READ = 4 * 1024 * 1024; // 한 번에 읽는 양
const FULL = 8 * 1024 * 1024; // 이만큼 밀려 있으면 쉼
const LOW = 1024 * 1024;
const PACK = 16 * 1024 * 1024; // 받은 조각을 이만큼 모아 Blob 으로 (큰 파일도 메모리를 안 잡아먹게)

/** on: hi(상대), text(글), begin({id,name,size}) → 이미 받은 것이면 false, part(id, 받은 양), done(id, File), drop(id), sent(id, 보낸 양), got(id), refused(id), keep(), forget(), bye() 상대가 끊음, failed(id, e), close() */
export function carry(channel, on) {
  const line = []; // 보낼 차례
  let running = false;
  let taking = null; // 지금 받는 파일
  const gone = new Set(); // 그만두기로 한 것 (보내는 쪽)
  const say = (message) => { if (channel.readyState === 'open') channel.send(JSON.stringify(message)); };
  channel.bufferedAmountLowThreshold = LOW;
  const room = () => (channel.bufferedAmount < FULL ? null : new Promise((ok) => {
    const go = () => { channel.removeEventListener('bufferedamountlow', go); channel.removeEventListener('close', go); ok(); };
    channel.addEventListener('bufferedamountlow', go); channel.addEventListener('close', go);
  }));

  async function sendOne({ id, file }) {
    say({ t: 'file', id, name: file.name, size: file.size, type: file.type });
    for (let at = 0; at < file.size; at += READ) {
      const bytes = await file.slice(at, at + READ).arrayBuffer();
      for (let i = 0; i < bytes.byteLength; i += PIECE) {
        await room();
        if (gone.has(id) || channel.readyState !== 'open') { say({ t: 'drop', id }); return; }
        channel.send(bytes.slice(i, i + PIECE));
      }
      on.sent(id, Math.min(file.size, at + READ) - Math.min(channel.bufferedAmount, READ));
    }
    say({ t: 'end', id });
  }
  async function run() {
    if (running) return;
    running = true;
    while (line.length && channel.readyState === 'open') {
      const next = line.shift();
      if (gone.has(next.id)) continue;
      try { await sendOne(next); } catch (e) { say({ t: 'drop', id: next.id }); on.failed(next.id, e); }
    }
    running = false;
  }

  const hear = {
    hi: (m) => on.hi(m),
    text: (m) => on.text(String(m.text ?? '')),
    keep: () => on.keep(),
    forget: () => on.forget(),
    file(m) { taking = { id: m.id, name: String(m.name || '파일'), size: Number(m.size) || 0, type: String(m.type ?? ''), got: 0, packs: [], loose: [], held: 0, off: false }; if (on.begin(taking) === false) { taking.off = true; say({ t: 'got', id: taking.id }); } },
    end(m) {
      if (taking?.id !== m.id) return;
      const { id, name, size, type, got, packs, loose, off } = taking;
      taking = null;
      if (off) return;
      if (got !== size) { on.drop(id); return; }
      on.done(id, new File([...packs, ...loose], name, { type }));
      say({ t: 'got', id });
    },
    drop(m) { if (taking?.id === m.id) taking = null; on.drop(m.id); },
    got(m) { gone.add(m.id); on.got(m.id); },
    ping() {},
    bye: () => { on.bye(); end(); }, // 일부러 끊음
    away: () => end(), // 페이지를 닫거나 새로 고침
    stop(m) { gone.add(m.id); on.refused(m.id); },
  };
  let heard = Date.now();
  let ended = false;
  const end = () => { if (ended) return; ended = true; clearInterval(beat); taking = null; on.close(); };
  const beat = setInterval(() => { say({ t: 'ping' }); if (Date.now() - heard > QUIET) end(); }, PING);
  channel.addEventListener('message', ({ data }) => {
    if (ended) return;
    heard = Date.now();
    if (typeof data === 'string') { let m; try { m = JSON.parse(data); } catch { return; } if (Object.hasOwn(hear, m?.t)) hear[m.t](m); return; }
    if (!taking) return;
    taking.got += data.byteLength;
    if (taking.off) return;
    taking.loose.push(data);
    taking.held += data.byteLength;
    if (taking.held >= PACK) { taking.packs.push(new Blob(taking.loose)); taking.loose = []; taking.held = 0; }
    on.part(taking.id, taking.got);
  });
  channel.addEventListener('close', end);

  return {
    end,
    say,
    text: (text) => say({ t: 'text', text }),
    files(list) { line.push(...list); run(); },
    /** 보내는 것 그만두기 */
    cancel(id) { gone.add(id); },
    /** 받는 것 그만두기: 상대가 멈출 때까지 오는 조각은 버림 */
    refuse(id) { if (taking?.id === id) Object.assign(taking, { off: true, packs: [], loose: [] }); say({ t: 'stop', id }); },
  };
}
