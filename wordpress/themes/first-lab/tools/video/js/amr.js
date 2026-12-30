// 옛 휴대폰의 통화 녹음(AMR·AWB)과 그것이 든 3GP·3GA 를 WAV 로 바꿈. 브라우저도 mediabunny 도 못 푸는 소리라, 도구마다 파일을 열기 전에 거치게 함
const at = (path) => new URL(`../vendor/opencore-amr-0.1.6/${path}`, import.meta.url).href;
const HEADS = [['#!AMR-WB\n', true], ['#!AMR\n', false]];
const SIZES = { false: [12, 13, 15, 17, 19, 20, 26, 31, 5, 6, 5, 5, 0, 0, 0, 0], true: [17, 23, 32, 36, 40, 46, 50, 58, 60, 5, 0, 0, 0, 0, 0, 0] }; // 첫 글자가 알려 주는 한 칸(0.02초)의 크기
const AT_ONCE = 1500; // 한 번에 풀어 주는 칸 (30초)

/** 파일 → { wide: 높은 소리까지 있는 것, frames: 칸들, film: 화면도 있는 것 } 또는 null (AMR 이 아님) */
export async function openAmr(file) {
  const head = new TextDecoder('latin1').decode(await file.slice(0, 12).arrayBuffer());
  const plain = HEADS.find(([mark]) => head.startsWith(mark));
  if (plain) return { wide: plain[1], frames: framesOf(new Uint8Array(await file.arrayBuffer()), plain[0].length, plain[1]) };
  if (head.slice(4, 8) !== 'ftyp') return null;
  const table = await tableOf(file);
  return table && inMovie(table) && inMovie(table, new Uint8Array(await file.arrayBuffer())); // 큰 영상을 통째로 읽지 않게 차례표부터 봄
}

/** 동영상의 차례표(moov)만 읽음 */
async function tableOf(file) {
  for (let i = 0; i + 8 <= file.size;) {
    const view = new DataView(await file.slice(i, i + 16).arrayBuffer());
    const size = view.getUint32(0) === 1 && view.byteLength === 16 ? Number(view.getBigUint64(8)) : view.getUint32(0) || file.size - i;
    if (nameAt(view, 4) === 'moov') return new DataView(await file.slice(i, i + size).arrayBuffer());
    if (size < 8) return null;
    i += size;
  }
  return null;
}

export function framesOf(bytes, from, wide) {
  const frames = [];
  for (let i = from; i < bytes.length;) {
    const size = 1 + SIZES[wide][(bytes[i] >> 3) & 15];
    if (i + size > bytes.length) break;
    frames.push(bytes.subarray(i, i + size));
    i += size;
  }
  return frames;
}

/* ---------- 3GP·3GA 안에서 꺼내기 ---------- */
const nameAt = (view, i) => String.fromCharCode(...[0, 1, 2, 3].map((k) => view.getUint8(i + k)));
function* boxes(view, from, to) {
  for (let i = from; i + 8 <= to;) {
    let [size, head] = [view.getUint32(i), 8];
    if (size === 1 && i + 16 <= to) [size, head] = [Number(view.getBigUint64(i + 8)), 16];
    if (!size) size = to - i;
    if (size < head) return;
    yield { name: nameAt(view, i + 4), from: i + head, to: Math.min(to, i + size) };
    i += size;
  }
}
const find = (view, box, ...path) => path.reduce((now, name) => now && [...boxes(view, now.from, now.to)].find((one) => one.name === name), box);

/** view: 차례표, bytes: 파일 전체 (없으면 옛 소리가 들었는지만 봄) */
export function inMovie(view, bytes = null) {
  const moov = find(view, { from: 0, to: view.byteLength }, 'moov');
  const traks = moov ? [...boxes(view, moov.from, moov.to)].filter(({ name }) => name === 'trak') : [];
  const film = traks.some((trak) => { const kind = find(view, trak, 'mdia', 'hdlr'); return kind && nameAt(view, kind.from + 8) === 'vide'; });
  for (const trak of traks) {
    const table = find(view, trak, 'mdia', 'minf', 'stbl');
    const kind = table && find(view, table, 'stsd');
    const codec = kind && nameAt(view, kind.from + 12);
    if (codec !== 'samr' && codec !== 'sawb') continue;
    const [sizes, groups, short, long] = ['stsz', 'stsc', 'stco', 'co64'].map((name) => find(view, table, name));
    if (!sizes || !groups || !(short ?? long)) return null;
    if (!bytes) return { film };
    const same = view.getUint32(sizes.from + 4);
    const count = view.getUint32(sizes.from + 8);
    const sizeOf = (i) => same || view.getUint32(sizes.from + 12 + i * 4);
    const spots = short ?? long;
    const spotOf = (i) => (short ? view.getUint32(spots.from + 8 + i * 4) : Number(view.getBigUint64(spots.from + 8 + i * 8)));
    const rules = Array.from({ length: view.getUint32(groups.from + 4) }, (_, i) => [view.getUint32(groups.from + 8 + i * 12), view.getUint32(groups.from + 12 + i * 12)]);
    const frames = [];
    for (let [chunk, rule, i] = [0, 0, 0]; chunk < view.getUint32(spots.from + 4) && i < count; chunk += 1) {
      while (rules[rule + 1]?.[0] <= chunk + 1) rule += 1;
      let place = spotOf(chunk);
      for (let k = 0; k < rules[rule][1] && i < count; k += 1, i += 1) {
        const end = place + sizeOf(i);
        if (end <= bytes.length) frames.push(...framesOf(bytes.subarray(place, end), 0, codec === 'sawb')); // 한 조각에 여러 칸이 든 것도 있음
        place = end;
      }
    }
    return { wide: codec === 'sawb', frames, film };
  }
  return null;
}

/* ---------- 풀기 ---------- */
let ready = null;
const engine = () => (ready ??= (async () => {
  const answer = await fetch(at('amr.wasm'));
  if (!answer.ok) throw new Error('옛 녹음을 푸는 부품을 받지 못했어요. 인터넷 연결을 보고 다시 해 주세요');
  return build(await answer.arrayBuffer());
})().catch((e) => { ready = null; throw e; }));
export async function build(bytes) {
  const { instance: { exports } } = await WebAssembly.instantiate(bytes, { wasi_snapshot_preview1: { random_get: () => 0 } });
  exports._initialize();
  return exports;
}

/** 칸들 → 소리 토막(30초씩). rate: 8000 또는 16000 */
export async function* decodeAmr({ wide, frames }, tool = null) {
  const { memory, input, output, open, close, decode } = tool ?? await engine();
  const size = wide ? 320 : 160;
  const one = open(Number(wide));
  try {
    for (let from = 0; from < frames.length; from += AT_ONCE) {
      const part = frames.slice(from, from + AT_ONCE);
      const sound = new Float32Array(part.length * size);
      part.forEach((frame, k) => {
        new Uint8Array(memory.buffer, input(), 64).fill(0).set(frame);
        decode(one, Number(wide));
        new Int16Array(memory.buffer, output(), size).forEach((v, i) => { sound[k * size + i] = v / 32768; });
      });
      yield { sound, rate: wide ? 16000 : 8000 };
    }
  } finally { close(one, Number(wide)); }
}

/** 옛 녹음이면 WAV 파일로 바꿔서(film: 화면도 있던 것), 아니면 받은 그대로 */
export async function readable(file) {
  const old = await openAmr(file).catch(() => null);
  if (!old?.frames.length) return file;
  const parts = [];
  let [rate, count] = [0, 0];
  for await (const got of decodeAmr(old)) {
    rate = got.rate;
    count += got.sound.length;
    parts.push(new Blob([Int16Array.from(got.sound, (v) => v * 32768)]));
  }
  const made = new File([wavHead(count, rate), ...parts], `${file.name.replace(/\.\w+$/, '')}.wav`, { type: 'audio/wav' });
  return Object.assign(made, { film: old.film });
}
export function wavHead(count, rate) {
  const view = new DataView(new ArrayBuffer(44));
  const word = (i, text) => [...text].forEach((c, k) => view.setUint8(i + k, c.charCodeAt(0)));
  word(0, 'RIFF'); view.setUint32(4, 36 + count * 2, true); word(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  word(36, 'data'); view.setUint32(40, count * 2, true);
  return view.buffer;
}
