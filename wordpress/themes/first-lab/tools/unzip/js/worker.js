// 뒤에서 도는 일꾼: 압축 열기·풀기·만들기. ZIP 은 zip.js, 알집(ALZ·EGG)은 unalz·unegg, 나머지는 7-Zip
import { cp949Of, zipName } from '../../files/js/hangul.js';
import { kindOf } from './plan.js';

const at = (path) => new URL(`../vendor/${path}`, import.meta.url).href;
const once = (load) => { let ready; return () => { ready ??= load().catch((e) => { ready = null; throw e; }); return ready; }; };
const zipLib = once(async () => { const lib = await import('../vendor/zip-js-2.31.0/zip.js'); lib.configure({ useWebWorkers: false }); return lib; });
const alzCode = once(async () => WebAssembly.compile(await (await fetch(at('alzip-0.1.0/alzip.wasm'))).arrayBuffer()));
const sevenCode = once(async () => WebAssembly.compile(await (await fetch(at('7z-wasm-1.2.0/7zz.wasm'))).arrayBuffer()));

/** 까닭이 있는 잘못. code: 'password'(비밀번호가 필요하거나 틀림) | 'broken' | 'unsupported' | 'missing' | 'space' */
const fail = (code, message = code) => Object.assign(new Error(message), { code });
const CHUNK = 4e6;
/** 조각을 모으되, 4MB 마다 브라우저의 파일 창고(Blob)로 넘겨 기억 공간을 비움 */
class Pile {
  parts = []; small = []; held = 0; size = 0;
  add(bytes) { this.small.push(bytes); this.held += bytes.length; this.size += bytes.length; if (this.held >= CHUNK) this.flush(); }
  flush() { if (this.held) this.parts.push(new Blob(this.small)); this.small = []; this.held = 0; }
  blob() { this.flush(); return new Blob(this.parts); }
}
/** 큰 파일을 조금씩 읽음. 가까운 곳을 또 읽으면 읽어 둔 것을 씀 */
function readerOf(blob) {
  const file = new FileReaderSync();
  let [from, held] = [0, new Uint8Array(0)];
  return (pos, len) => {
    if (pos < from || pos + len > from + held.length) { from = pos; held = new Uint8Array(file.readAsArrayBuffer(blob.slice(pos, pos + Math.max(len, 1 << 20)))); }
    return held.subarray(pos - from, pos - from + len);
  };
}
const bytesOf = async (blob, from, to) => new Uint8Array(await blob.slice(from, to).arrayBuffer());
// size: 적혀 있지 않으면 null. link: 다른 파일을 가리키기만 하는 것 (목록에서 뺌)
const entry = (id, path, size, time, folder = false, locked = false) => ({ id, path, size, time, folder, locked });

/* ---------- ZIP ---------- */
async function openZip(files) {
  const { BlobReader, ZipReader } = await zipLib();
  const reader = new ZipReader(files.length > 1 ? files.map((f) => new BlobReader(f)) : new BlobReader(files[0]));
  // tolerant: 이름이 이상하거나 겹쳐도 엶. 바깥 폴더로 나가는 이름은 plan.js safePath 가 막음
  const list = await reader.getEntries({ strictness: 'tolerant', decodeText: (bytes) => zipName(bytes, 0) });
  const known = new Set([0, 8, 9]); // 그대로, Deflate, Deflate64
  if (list.some((e) => !e.directory && !known.has(e.compressionMethod))) return null; // 드문 방식은 7-Zip 에게
  return {
    entries: list.map((e, i) => entry(i, e.directory ? e.filename.replace(/\/$/, '') : e.filename, e.uncompressedSize, +e.lastModDate || 0, e.directory, e.encrypted)),
    async extract(ids, password, each) {
      for (const id of ids) {
        const one = list[id];
        await each(id, async (onBytes) => {
          for (const secret of one.encrypted ? secrets(password) : [null]) {
            const pile = new Pile();
            const box = new WritableStream({ write(bytes) { pile.add(bytes); onBytes(bytes.length); } });
            try { await one.getData(box, { checkSignature: true, ...(secret && (typeof secret === 'string' ? { password: secret } : { rawPassword: secret })) }); return pile.blob(); } catch (e) {
              onBytes(-pile.size);
              const wrong = /password|encrypted/i.test(e.message) || (one.encrypted && /signature|invalid|data/i.test(e.message)); // 옛 방식은 256번에 한 번 틀린 비밀번호도 지나감
              if (!wrong) throw fail(/unsupported/i.test(e.message) ? 'unsupported' : 'broken', e.message);
            }
          }
          throw fail('password');
        });
      }
    },
  };
}
/** 한글 비밀번호는 만든 프로그램에 따라 UTF-8 이거나 CP949 */
function secrets(password) {
  if (!password) return [];
  const old = /^[\x00-\x7f]*$/.test(password) ? null : cp949Of(password);
  return old ? [password, old] : [password];
}

/* ---------- 알집 ---------- */
const u32 = (bytes, i) => new DataView(bytes.buffer, bytes.byteOffset).getUint32(i, true);
/** 나뉜 ALZ: 둘째부터는 앞 8글자, 마지막을 뺀 것은 뒤 16글자가 연결 표시 */
const joinAlz = (files) => new Blob(files.map((f, i) => f.slice(i ? 8 : 0, i < files.length - 1 ? f.size - 16 : f.size)));
/** 나뉜 EGG: 조각마다 앞뒤 조각의 번호가 적혀 있어, 이름이 바뀌었어도 차례를 앎 */
async function joinEgg(files) {
  const volumes = await Promise.all(files.map(async (file) => {
    const head = await bytesOf(file, 0, 4096);
    if (u32(head, 0) !== 0x41474745) return null;
    const own = u32(head, 6);
    let [i, next, before] = [14, 0, 0];
    while (i + 4 <= head.length && u32(head, i) !== 0x08e28222) {
      const wide = head[i + 4] & 1;
      const size = wide ? u32(head, i + 5) : head[i + 5] | (head[i + 6] << 8);
      const body = i + 5 + (wide ? 4 : 2);
      if (u32(head, i) === 0x24f5a262) [before, next] = [u32(head, body), u32(head, body + 4)];
      i = body + size;
    }
    return { file, own, before, next, start: i + 4 };
  }));
  const byId = new Map(volumes.filter(Boolean).map((v) => [v.own, v]));
  const first = volumes.find((v) => v && !v.before);
  if (!first) throw fail('missing', '첫 번째 조각');
  const parts = [first.file];
  for (let v = first; v.next; ) { v = byId.get(v.next); if (!v || parts.length > files.length) throw fail('missing', `${parts.length + 1}번째 조각`); parts.push(v.file.slice(v.start)); }
  return parts.length > 1 ? new Blob(parts) : first.file;
}
async function openAlz(files, kind) {
  const blob = kind === 'egg' ? await joinEgg(files) : joinAlz(files);
  const read = readerOf(blob);
  let [w, pile, onBytes, begin] = [null, null, () => {}, () => {}];
  const memory = () => new Uint8Array(w.memory.buffer);
  const js = {
    read(pos, to, len) { try { const part = read(pos, len); memory().set(part, to); return part.length; } catch { return -1; } },
    write(from, len) { pile.add(memory().slice(from, from + len)); onBytes(len); return 0; },
    begin(i) { begin(i); },
  };
  w = (await WebAssembly.instantiate(await alzCode(), { js })).exports;
  const said = () => new TextDecoder().decode(memory().slice(w.answer_at(), w.answer_at() + w.answer_size()));
  const why = () => { const text = said(); return fail(/Password|Authentication/.test(text) ? 'password' : /Unsupported|Unknown/.test(text) ? 'unsupported' : 'broken', text); };
  const secret = (text) => { if (!text) return [0, 0]; const bytes = new TextEncoder().encode(text); const to = w.room(bytes.length); memory().set(bytes, to); return [to, bytes.length]; };
  if (w.open(kind === 'egg' ? 1 : 0, blob.size)) throw why();
  const [state, ...lines] = said().split('\n');
  const entries = lines.filter(Boolean).map((line, i) => {
    const [folder, locked, size, time, ...name] = line.split('\t');
    return entry(i, name.join(' '), Number(size), kind === 'egg' ? Number(time) * 1000 : +new Date(time) || 0, folder === '1', locked === '1');
  });
  return {
    entries,
    cut: state === 'cut',
    async extract(ids, password, each) {
      if (state !== 'solid') {
        for (const id of ids) await each(id, (count) => { pile = new Pile(); onBytes = count; if (w.extract(id, ...secret(entries[id].locked ? password : ''))) { count(-pile.size); throw why(); } return pile.blob(); });
        return;
      }
      const want = new Set(ids);
      const piles = new Map();
      let count = () => {};
      begin = (i) => { pile = new Pile(); if (want.has(i)) piles.set(i, pile); };
      onBytes = (n) => count(n);
      let broken = null;
      await each(ids[0], (tell) => { count = tell; pile = new Pile(); if (w.extract_solid(...secret(password))) broken = why(); if (!piles.has(ids[0]) || (broken && piles.size === 1)) throw broken ?? fail('broken'); return piles.get(ids[0]).blob(); }, true);
      const last = [...piles.keys()].at(-1);
      for (const id of ids.slice(1)) await each(id, () => { if (!piles.has(id) || (broken && id === last)) throw broken ?? fail('broken'); return piles.get(id).blob(); }, true);
    },
  };
}

/* ---------- 7-Zip ---------- */
const NAMES = /[/\\]/g;
/** 새 7-Zip 한 대. inputs: [{ name, blob, time }] 가 /in 에 놓임 → { run(args) → { code, lines }, fs } */
async function seven(inputs, onBytes = () => {}) {
  const { default: make } = await import('../vendor/7z-wasm-1.2.0/7zz.es6.js');
  const code = await sevenCode();
  const lines = [];
  const m = await make({ print: (t) => lines.push(t), printErr: (t) => lines.push(t), instantiateWasm(info, done) { WebAssembly.instantiate(code, info).then((made) => done(made, code)); return {}; } });
  const { FS: fs, WORKERFS } = m;
  for (const dir of ['/in', '/out']) fs.mkdir(dir);
  fs.mount(WORKERFS, { blobs: inputs.map(({ name, blob }) => ({ name, data: blob })) }, '/in');
  for (const { name, time, blob } of inputs) { const { node } = fs.lookupPath(`/in/${name}`); if (time) node.mtime = node.atime = node.ctime = time; node.pull = readerOf(blob); }
  // 읽기: 조금씩 여러 번 읽는 것을 모아서
  const reading = inputs.length ? fs.lookupPath(`/in/${inputs[0].name}`).node.stream_ops : {};
  reading.read = ({ node }, buffer, offset, length, position) => { if (position >= node.size) return 0; const part = node.pull(position, Math.min(length, node.size - position)); buffer.set(part, offset); return part.length; };
  // 쓰기: 푼 것을 기억 공간에 쌓지 않고 파일 창고로
  fs.writeFile('/out/.x', '');
  const sample = fs.lookupPath('/out/.x').node;
  fs.unlink('/out/.x');
  const { write } = sample.stream_ops;
  sample.stream_ops.write = (stream, buffer, offset, length, position, own) => {
    const { node } = stream;
    if (!stream.path?.startsWith('/out/') || (!node.pile && (node.usedBytes || position))) return write(stream, buffer, offset, length, position, own); // 앞으로 돌아가 고쳐 쓰는 파일은 원래대로
    node.pile ??= new Pile();
    if (position !== node.pile.size) { // 차례대로 쓰지 않음 → 기억 공간으로 되돌림
      const file = new FileReaderSync();
      node.contents = new Uint8Array(file.readAsArrayBuffer(node.pile.blob()));
      node.usedBytes = node.contents.length; node.pile = null;
      return write(stream, buffer, offset, length, position, false);
    }
    node.pile.add(buffer.slice(offset, offset + length));
    onBytes(length);
    return length;
  };
  const ops = sample.node_ops;
  const { getattr, setattr } = ops;
  ops.getattr = (node) => { const about = getattr(node); if (node.pile) about.size = node.pile.size; return about; };
  ops.setattr = (node, attr) => { if (node.pile && attr.size !== undefined) { const { size, ...rest } = attr; setattr(node, rest); } else setattr(node, attr); };
  return {
    fs,
    run(args) {
      lines.length = 0;
      let result;
      try { result = m.callMain(args); } catch (e) { result = e.status ?? (lines.push(String(e.message ?? e)), 8); }
      return { code: result, lines: [...lines] };
    },
    blobOf(path) { const { node } = fs.lookupPath(path); return node.pile ? node.pile.blob() : new Blob([node.contents?.subarray?.(0, node.usedBytes) ?? new Uint8Array(0)]); },
  };
}
/** 이름을 안 적어 두는 한 줄짜리 압축(bz2·xz)의 속 이름 */
const stemOfStream = (name) => name.replace(/\.(tbz2?|txz|tzst|taz)$/i, '.tar').replace(/\.(bz2?|xz|gz|zst|lzma|z)$/i, '') || name;
const whySeven = (text) => (/Wrong password|encrypted/i.test(text) ? fail('password') : /Unsupported Method|Unsupported feature/i.test(text) ? fail('unsupported') : /Missing volume|Unexpected end of/i.test(text) ? fail('missing', '나머지 조각') : /memory|allocate/i.test(text) ? fail('space') : fail('broken', text.slice(0, 300)));
const HARD = 'Cannot create hard link';
const NOPE = '\u0001없음'; // 비밀번호를 물어보며 멈추지 않게
async function openSeven(files, name, password) {
  const inputs = files.map((f) => ({ name: (f.name ?? name).replace(NAMES, '_'), blob: f }));
  const target = `/in/${inputs[0].name}`;
  const { code, lines } = await (await seven(inputs)).run(['l', '-slt', `-p${password || NOPE}`, '--', target]);
  const text = lines.join('\n');
  const start = lines.findIndex((l) => /^-{10}$/.test(l));
  if (start < 0) throw /Cannot open the file as|not archive/i.test(text) && !/encrypted/i.test(text) ? fail('unknown') : whySeven(text);
  const entries = [];
  let one = {};
  for (const line of [...lines.slice(start + 1), '']) {
    if (!line) { if (one.Path !== undefined || 'Size' in one) entries.push(entry(entries.length, one.Path ?? stemOfStream(inputs[0].name), one.Size ? Number(one.Size) : null, one.Modified ? +new Date(one.Modified.slice(0, 19).replace(' ', 'T')) || 0 : 0, one.Folder === '+' || /^D/.test(one.Attributes ?? ''), one.Encrypted === '+')); if (one['Symbolic Link']) entries.at(-1).link = true; one = {}; continue; }
    const cut = line.indexOf(' = ');
    if (cut > 0) one[line.slice(0, cut)] = line.slice(cut + 3);
  }
  const top = lines.slice(0, start).find((l) => l.startsWith('Type = '))?.slice(7) ?? '';
  return {
    entries, top,
    cut: code !== 0 && /Unexpected end|Missing volume/i.test(text),
    async extract(ids, secret, each) {
      let tell = () => {};
      const box = await seven(inputs, (n) => tell(n));
      const all = ids.length === entries.filter((e) => !e.folder && !e.link).length;
      if (!all) box.fs.writeFile('/list', ids.map((id) => entries[id].path).join('\n'));
      let result = null;
      let first = true;
      for (const id of ids) {
        await each(id, (count) => {
          if (first) { tell = count; first = false; result = box.run(['x', '-y', '-spd', '-snld', `-p${secret || password || NOPE}`, '-o/out', '--', target].toSpliced(-2, 0, ...(all ? [] : ['-scsUTF-8', '-i@/list']))); }
          const { path, size } = entries[id];
          const errors = result.lines.filter((l) => /^ERROR|Wrong password/i.test(l));
          const own = errors.find((l) => l.endsWith(path) && !/Cannot (create hard link|set)/.test(l));
          if (own) throw whySeven(own);
          const twin = errors.find((l) => l.includes(HARD) && l.includes(` : /out/${path} : /out/`))?.split(' : /out/').at(-1); // 같은 내용을 가리키기만 하는 파일
          const where = `/out/${twin ?? path}`;
          let node;
          try { ({ node } = box.fs.lookupPath(where)); } catch { throw errors.length ? whySeven(errors.join('\n')) : fail('broken'); }
          if (box.fs.isLink(node.mode)) throw fail('link');
          const blob = box.blobOf(where);
          if (size !== null && !twin && blob.size !== size) throw errors.length ? whySeven(errors.join('\n')) : fail('broken');
          if (errors.some((l) => l.includes(HARD))) return blob;
          box.fs.unlink(where);
          return blob;
        }, true);
      }
    },
  };
}

/* ---------- 압축하기 ---------- */
async function packZip(files, { password, strong }, onBytes) {
  const { BlobReader, ZipWriter } = await zipLib();
  const pile = new Pile();
  const zip = new ZipWriter(new WritableStream({ write(bytes) { pile.add(bytes); } }), { ...(password && { password, ...(strong ? { encryptionStrength: 3 } : { zipCrypto: true }) }), keepOrder: true, extendedTimestamp: true });
  for (const { path, file, time } of files) {
    let done = 0;
    if (!file) { await zip.add(`${path}/`, undefined, { directory: true, password: undefined }); continue; }
    await zip.add(path, new BlobReader(file), { lastModDate: new Date(time || Date.now()), level: SQUEEZED.test(path) ? 0 : 6, onprogress(n) { onBytes(n - done); done = n; } });
    onBytes(file.size - done);
  }
  await zip.close();
  return new Blob([pile.blob()], { type: 'application/zip' });
}
const SQUEEZED = /\.(jpe?g|png|webp|heic|gif|mp4|mov|mkv|webm|mp3|m4a|aac|ogg|flac|zip|7z|rar|alz|egg|gz|xz|docx|xlsx|pptx|hwpx)$/i; // 이미 줄여 둔 것은 또 줄지 않음
async function pack7z(files, { password }, onBytes) {
  const inputs = files.filter((f) => f.file).map(({ path, file, time }) => ({ name: path, blob: file, time }));
  const box = await seven(inputs);
  for (const { name, blob } of inputs) { const { node } = box.fs.lookupPath(`/in/${name}`); const pull = node.pull; let far = 0; node.pull = (pos, len) => { const reach = Math.min(blob.size, pos + len); if (reach > far) { onBytes(reach - far); far = reach; } return pull(pos, len); }; }
  box.fs.chdir('/in');
  const { code, lines } = box.run(['a', '-t7z', '-mx=5', '-md=16m', ...(password ? [`-p${password}`, '-mhe=on'] : []), '-spd', '/out/made.7z', '.']);
  if (code) throw whySeven(lines.join('\n'));
  return new Blob([box.blobOf('/out/made.7z')], { type: 'application/x-7z-compressed' });
}

/* ---------- 시키는 일 ---------- */
let opened = null;
const work = {
  /** → { entries, kind, cut } */
  async open({ files, name, password }) {
    const kind = kindOf(await bytesOf(files[0], 0, 16), name);
    const tail = files.at(-1);
    const zipSplit = /\.zip$/i.test(tail.name ?? '') && files.length > 1 && /\.z\d\d$/i.test(files[0].name ?? '');
    const whole = files.length > 1 && /\.\d{3}$/.test(files[0].name ?? '') ? [Object.assign(new Blob(files), { name: name.replace(/\.\d{3}$/, '') })] : files; // 그냥 잘라 놓은 조각은 이으면 됨
    opened = null;
    if (kind === 'alz' || kind === 'egg') opened = await openAlz(whole, kind);
    else {
      if (kind === 'zip' || zipSplit) { try { opened = await openZip(whole); } catch (e) { if (e.code) throw e; opened = null; } }
      opened ??= await openSeven(whole, whole[0].name ?? name, password);
    }
    return { entries: opened.entries, kind: kind ?? opened.top, cut: Boolean(opened.cut) };
  },
  /** ids 를 풂 → { files: [{ id, blob }], failed: [{ id, code }] } */
  async extract({ ids, password }, progress) {
    const total = ids.reduce((n, id) => n + opened.entries[id].size, 0) || 1;
    let [done, told] = [0, 0];
    const onBytes = (n) => { done += n; if (performance.now() - told > 120) { told = performance.now(); progress(Math.min(1, done / total)); } };
    const [files, failed] = [[], []];
    await opened.extract(ids, password, async (id, make) => {
      try { files.push({ id, blob: await make(onBytes) }); } catch (e) { failed.push({ id, code: e.code ?? 'broken', message: e.message }); }
    });
    return { files, failed };
  },
  async pack({ files, kind, ...how }, progress) {
    const total = files.reduce((n, { file }) => n + (file?.size ?? 0), 0) || 1;
    let [done, told] = [0, 0];
    const onBytes = (n) => { done += n; if (performance.now() - told > 120) { told = performance.now(); progress(Math.min(1, done / total)); } };
    return (kind === '7z' ? pack7z : packZip)(files, how, onBytes);
  },
};
onmessage = async ({ data: { id, op, args } }) => {
  try { postMessage({ id, result: await work[op](args, (progress) => postMessage({ id, progress })) }); } catch (e) { postMessage({ id, error: { message: String(e?.message ?? e), code: e?.code ?? (/memory|allocation/i.test(String(e?.message)) ? 'space' : undefined) } }); }
};
