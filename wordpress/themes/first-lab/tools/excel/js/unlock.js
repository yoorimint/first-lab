// 암호 걸린 엑셀(xlsx) 풀기. 카카오뱅크·토스 같은 곳이 생년월일 암호를 걸어 보내는 파일. 규격은 MS-OFFCRYPTO (Agile·Standard)
// 일꾼 안에서 돌고, 다른 모듈을 부르지 않음 (open.js 와 같음)
const { subtle } = globalThis.crypto ?? {};

/* ---------- 옛 오피스 상자(CFB)에서 파일 꺼내기 ---------- */
export function openBox(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u32 = (at) => view.getUint32(at, true);
  const size = 1 << view.getUint16(30, true);
  const small = 1 << view.getUint16(32, true);
  const sector = (n) => bytes.subarray((n + 1) * size, (n + 2) * size);
  const numbers = (part) => Array.from({ length: part.length >> 2 }, (_, i) => new DataView(part.buffer, part.byteOffset).getUint32(i * 4, true));
  const maps = numbers(bytes.subarray(76, 512)); // 어느 칸이 지도인지
  for (let next = u32(68), n = u32(72); n > 0; n -= 1) { const more = numbers(sector(next)); next = more.pop(); maps.push(...more); }
  const map = maps.filter((n) => n < 0xfffffffa).flatMap((n) => numbers(sector(n)));
  const chain = (start, links, piece) => {
    const out = [];
    for (let n = start; n < 0xfffffffa && out.length <= links.length; n = links[n]) out.push(piece(n));
    const all = new Uint8Array(out.reduce((sum, p) => sum + p.length, 0));
    out.reduce((at, p) => { all.set(p, at); return at + p.length; }, 0);
    return all;
  };
  const list = chain(u32(48), map, sector);
  const entries = [];
  for (let at = 0; at + 128 <= list.length; at += 128) {
    const one = new DataView(list.buffer, at, 128);
    const letters = Math.max(0, one.getUint16(64, true) / 2 - 1);
    entries.push({ name: String.fromCharCode(...Array.from({ length: letters }, (_, i) => one.getUint16(i * 2, true))), kind: one.getUint8(66), start: one.getUint32(116, true), length: one.getUint32(120, true) });
  }
  const smalls = chain(entries[0].start, map, sector);
  const smallMap = numbers(chain(u32(60), map, sector));
  return (name) => {
    const found = entries.find((e) => e.kind === 2 && e.name === name);
    if (!found) return null;
    return (found.length < u32(56) ? chain(found.start, smallMap, (n) => smalls.subarray(n * small, (n + 1) * small)) : chain(found.start, map, sector)).subarray(0, found.length);
  };
}

/* ---------- SHA-512. 10만 번을 되풀이해야 해서 브라우저 것(한 번마다 기다림)보다 직접 셈하는 편이 열 배 빠름 ---------- */
let table = null;
function constants() {
  const primes = [];
  for (let n = 2; primes.length < 80; n += 1) if (primes.every((p) => n % p)) primes.push(n);
  const root = (value, power) => { // value 의 power 제곱근의 소수점 아래 64비트
    const want = BigInt(value) << BigInt(64 * power);
    let [low, high] = [0n, 1n << 70n];
    while (high - low > 1n) { const mid = (low + high) >> 1n; if (mid ** BigInt(power) <= want) low = mid; else high = mid; }
    return BigInt.asUintN(64, low);
  };
  const halves = (list) => Int32Array.from(list.flatMap((n) => [Number(n >> 32n), Number(n & 0xffffffffn)]));
  return { K: halves(primes.map((p) => root(p, 3))), H: halves(primes.slice(0, 8).map((p) => root(p, 2))) };
}
/** 111바이트까지의 짧은 글 하나를 셈함 */
export function sha512(message) {
  table ??= constants();
  const { K, H } = table;
  if (message.length > 111) throw new RangeError('너무 김');
  const block = new Uint8Array(128);
  block.set(message);
  block[message.length] = 0x80;
  const view = new DataView(block.buffer);
  view.setUint32(124, message.length * 8);
  const W = new Int32Array(160);
  for (let i = 0; i < 32; i += 1) W[i] = view.getInt32(i * 4);
  for (let i = 32; i < 160; i += 2) {
    const [ah, al, bh, bl] = [W[i - 30], W[i - 29], W[i - 4], W[i - 3]];
    const s0h = ((ah >>> 1) | (al << 31)) ^ ((ah >>> 8) | (al << 24)) ^ (ah >>> 7);
    const s0l = ((al >>> 1) | (ah << 31)) ^ ((al >>> 8) | (ah << 24)) ^ ((al >>> 7) | (ah << 25));
    const s1h = ((bh >>> 19) | (bl << 13)) ^ ((bl >>> 29) | (bh << 3)) ^ (bh >>> 6);
    const s1l = ((bl >>> 19) | (bh << 13)) ^ ((bh >>> 29) | (bl << 3)) ^ ((bl >>> 6) | (bh << 26));
    const low = (W[i - 31] >>> 0) + (s0l >>> 0) + (W[i - 13] >>> 0) + (s1l >>> 0);
    W[i] = W[i - 32] + s0h + W[i - 14] + s1h + Math.floor(low / 4294967296);
    W[i + 1] = low;
  }
  const S = Int32Array.from(H);
  let [ah, al, bh, bl, ch, cl, dh, dl, eh, el, fh, fl, gh, gl, hh, hl] = S;
  for (let i = 0; i < 160; i += 2) {
    const e1h = ((eh >>> 14) | (el << 18)) ^ ((eh >>> 18) | (el << 14)) ^ ((el >>> 9) | (eh << 23));
    const e1l = ((el >>> 14) | (eh << 18)) ^ ((el >>> 18) | (eh << 14)) ^ ((eh >>> 9) | (el << 23));
    const low = (hl >>> 0) + (e1l >>> 0) + (((el & fl) ^ (~el & gl)) >>> 0) + (K[i + 1] >>> 0) + (W[i + 1] >>> 0);
    const t1h = (hh + e1h + ((eh & fh) ^ (~eh & gh)) + K[i] + W[i] + Math.floor(low / 4294967296)) | 0;
    const t1l = low | 0;
    const a0h = ((ah >>> 28) | (al << 4)) ^ ((al >>> 2) | (ah << 30)) ^ ((al >>> 7) | (ah << 25));
    const a0l = ((al >>> 28) | (ah << 4)) ^ ((ah >>> 2) | (al << 30)) ^ ((ah >>> 7) | (al << 25));
    const low2 = (a0l >>> 0) + (((al & bl) ^ (al & cl) ^ (bl & cl)) >>> 0);
    const t2h = (a0h + ((ah & bh) ^ (ah & ch) ^ (bh & ch)) + Math.floor(low2 / 4294967296)) | 0;
    [hh, hl, gh, gl, fh, fl] = [gh, gl, fh, fl, eh, el];
    const e = (dl >>> 0) + (t1l >>> 0);
    eh = (dh + t1h + Math.floor(e / 4294967296)) | 0; el = e | 0;
    [dh, dl, ch, cl, bh, bl] = [ch, cl, bh, bl, ah, al];
    const a = (t1l >>> 0) + (low2 >>> 0);
    ah = (t1h + t2h + Math.floor(a / 4294967296)) | 0; al = a | 0;
  }
  const out = new DataView(new ArrayBuffer(64));
  [ah, al, bh, bl, ch, cl, dh, dl, eh, el, fh, fl, gh, gl, hh, hl].forEach((v, i, all) => {
    if (i % 2) return;
    const low = (S[i + 1] >>> 0) + (all[i + 1] >>> 0);
    out.setInt32(i * 4, S[i] + v + Math.floor(low / 4294967296));
    out.setInt32(i * 4 + 4, low);
  });
  return new Uint8Array(out.buffer);
}

/* ---------- 풀기 ---------- */
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); parts.reduce((at, p) => { out.set(p, at); return at + p.length; }, 0); return out; };
const number = (n) => Uint8Array.of(n, n >>> 8, n >>> 16, n >>> 24);
const utf16 = (text) => Uint8Array.from([...Array(text.length).keys()].flatMap((i) => [text.charCodeAt(i) & 255, text.charCodeAt(i) >> 8]));
const hash = async (name, bytes) => (name === 'SHA-512' && bytes.length < 112 ? sha512(bytes) : new Uint8Array(await subtle.digest(name, bytes)));
const fit = (bytes, size, fill) => { const out = new Uint8Array(size).fill(fill); out.set(bytes.subarray(0, size)); return out; };

/** AES-CBC, 채움 없음. 브라우저는 채움이 꼭 있어야 풀어서, 채움만 든 칸을 만들어 뒤에 붙임 */
async function cbc(key, iv, data) {
  const tail = new Uint8Array(await subtle.encrypt({ name: 'AES-CBC', iv: data.slice(-16) }, key, new Uint8Array(0)));
  return new Uint8Array(await subtle.decrypt({ name: 'AES-CBC', iv }, key, join(data, tail)));
}
const aes = (bytes) => subtle.importKey('raw', bytes, 'AES-CBC', false, ['encrypt', 'decrypt']);
async function spin(name, salt, password, times) {
  let now = await hash(name, join(salt, utf16(password)));
  const mix = new Uint8Array(4 + now.length);
  for (let i = 0; i < times; i += 1) { mix.set(number(i)); mix.set(now, 4); now = name === 'SHA-512' ? sha512(mix) : await hash(name, mix); }
  return now;
}

async function agile(xml, data, password) {
  const attrs = (tag) => { const found = new RegExp(`<(?:\\w+:)?${tag}\\s([^>]*)>`).exec(xml)?.[1] ?? ''; return Object.fromEntries([...found.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]])); };
  const raw = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  const named = (text) => text.replace(/^SHA-?(\d+)$/, 'SHA-$1');
  const [body, lock] = [attrs('keyData'), attrs('encryptedKey')];
  if (body.cipherAlgorithm !== 'AES' || lock.cipherChaining !== 'ChainingModeCBC') return { strange: true };
  const [name, salt] = [named(lock.hashAlgorithm), raw(lock.saltValue)];
  const base = await spin(name, salt, password, Number(lock.spinCount));
  const open = async (purpose, text) => cbc(await aes(fit(await hash(name, join(base, Uint8Array.from(purpose))), lock.keyBits / 8, 0x36)), fit(salt, 16, 0x36), raw(text));
  const asked = await open([0xfe, 0xa7, 0xd2, 0x76, 0x3b, 0x4b, 0x9e, 0x79], lock.encryptedVerifierHashInput);
  const answer = await open([0xd7, 0xaa, 0x0f, 0x6d, 0x30, 0x61, 0x34, 0x4e], lock.encryptedVerifierHashValue);
  if (!(await hash(name, asked.slice(0, lock.saltSize))).every((b, i) => b === answer[i])) return { wrong: true };
  const key = await aes((await open([0x14, 0x6e, 0x0b, 0xe7, 0xab, 0xac, 0xd0, 0xd6], lock.encryptedKeyValue)).slice(0, body.keyBits / 8));
  const [bodyName, bodySalt] = [named(body.hashAlgorithm), raw(body.saltValue)];
  const length = new DataView(data.buffer, data.byteOffset).getUint32(0, true);
  const parts = [];
  for (let at = 8, n = 0; at < data.length; at += 4096, n += 1) {
    const piece = data.slice(at, at + 4096);
    parts.push(await cbc(key, fit(await hash(bodyName, join(bodySalt, number(n))), 16, 0x36), piece.slice(0, piece.length & ~15)));
  }
  return { bytes: join(...parts).slice(0, length) };
}

/** 엑셀 2007 방식: SHA-1 5만 번, AES-ECB */
async function standard(info, data, password) {
  const view = new DataView(info.buffer, info.byteOffset, info.byteLength);
  const head = view.getUint32(8, true);
  const bits = view.getUint32(12 + 16, true);
  const at = 12 + head;
  const [salt, asked, answer] = [info.slice(at + 4, at + 20), info.slice(at + 20, at + 36), info.slice(at + 40, at + 72)];
  const base = await hash('SHA-1', join(await spin('SHA-1', salt, password, 50000), number(0)));
  const pad = async (fill) => hash('SHA-1', fit(new Uint8Array(0), 64, fill).map((b, i) => b ^ (base[i] ?? 0)));
  const key = await aes(join(await pad(0x36), await pad(0x5c)).slice(0, bits / 8));
  const ecb = async (bytes) => { const out = await cbc(key, new Uint8Array(16), bytes); for (let i = 16; i < out.length; i += 1) out[i] ^= bytes[i - 16]; return out; };
  const opened = await ecb(answer);
  if (!(await hash('SHA-1', await ecb(asked))).every((b, i) => b === opened[i])) return { wrong: true };
  return { bytes: (await ecb(data.slice(8, 8 + ((data.length - 8) & ~15)))).slice(0, new DataView(data.buffer, data.byteOffset).getUint32(0, true)) };
}

/** 암호 걸린 파일 → { bytes: 풀린 xlsx } · { wrong: 암호가 틀림 } · { strange: 모르는 방식 } */
export async function unlock(bytes, password) {
  const box = openBox(bytes);
  const [info, data] = [box('EncryptionInfo'), box('EncryptedPackage')];
  if (!info || !data) return { strange: true };
  const view = new DataView(info.buffer, info.byteOffset);
  const [major, minor] = [view.getUint16(0, true), view.getUint16(2, true)];
  if (major === 4 && minor === 4) return agile(new TextDecoder().decode(info.subarray(8)), data, password);
  if (minor === 2) return standard(info, data, password);
  return { strange: true };
}
