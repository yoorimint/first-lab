// MKV·WebM 안에 든 글자 자막 꺼내기. 파일을 앞에서부터 조금씩 훑어 자막 조각만 모음 (몇 GB 도 메모리에 안 올림)
import { read, tidy, bare, fromAss } from './formats.js';

const ID = { segment: 0x18538067, info: 0x1549a966, scale: 0x2ad7b1, tracks: 0x1654ae6b, track: 0xae, number: 0xd7, type: 0x83, codec: 0x86, name: 0x536e, language: 0x22b59c, language2: 0x22b59d, encodings: 0x6d80, encoding: 0x6240, compression: 0x5034, how: 0x4254, settings: 0x4255, cluster: 0x1f43b675, time: 0xe7, simple: 0xa3, group: 0xa0, block: 0xa1, lasts: 0x9b };
const INSIDE = new Set([ID.segment, ID.info, ID.tracks, ID.track, ID.encodings, ID.encoding, ID.compression, ID.cluster, ID.group]);
const WINDOW = 4 * 1024 * 1024;
const SUBTITLE = 17;
const WORDS = /^S_TEXT|^D_WEBVTT/; // 글로 된 자막 (그림 자막은 S_HDMV, S_VOBSUB 따위)
const LANGUAGES = { kor: '한국어', ko: '한국어', eng: '영어', en: '영어', jpn: '일본어', ja: '일본어', chi: '중국어', zho: '중국어', zh: '중국어', fre: '프랑스어', fra: '프랑스어', fr: '프랑스어', ger: '독일어', deu: '독일어', de: '독일어', spa: '스페인어', es: '스페인어', ita: '이탈리아어', it: '이탈리아어', por: '포르투갈어', pt: '포르투갈어', rus: '러시아어', ru: '러시아어', vie: '베트남어', vi: '베트남어', tha: '태국어', th: '태국어', ind: '인도네시아어', id: '인도네시아어', dut: '네덜란드어', nld: '네덜란드어', pol: '폴란드어', ara: '아랍어', tur: '터키어' };

/** 파일의 어느 자리든 읽어 줌. 이어서 읽으면 한 번에 뭉텅이로 */
function reader(file) {
  let [from, bytes] = [0, new Uint8Array(0)];
  return async (at, size) => {
    if (at < from || at + size > from + bytes.length) { from = at; bytes = new Uint8Array(await file.slice(at, at + Math.max(size, WINDOW)).arrayBuffer()); }
    return bytes.subarray(at - from, at - from + size);
  };
}
/** 앞자리 0의 수로 길이가 정해지는 수 → [값, 차지한 바이트]. 길이를 안 적은 것은 -1 */
function variable(bytes, keep) {
  const size = Math.clz32(bytes[0]) - 23;
  if (size > 8 || size > bytes.length) return null;
  let value = keep ? bytes[0] : bytes[0] & (0xff >> size);
  let open = !keep && value === 0xff >> size;
  for (let i = 1; i < size; i += 1) { value = value * 256 + bytes[i]; open &&= bytes[i] === 0xff; }
  return [open ? -1 : value, size];
}
const number = (bytes) => bytes.reduce((n, b) => n * 256 + b, 0);
const letters = (bytes) => new TextDecoder().decode(bytes).replace(/\0+$/, '');

/** → [{ name, cues }]. 그림 자막만 있거나 자막이 없으면 까닭을 알림. unzip: zlib 로 묶인 조각을 푸는 일 */
export async function subtitlesIn(file, { onProgress = () => {}, stopped = () => false, unzip }) {
  const get = reader(file);
  if (number(await get(0, 4)) !== 0x1a45dfa3) throw new Error('자막은 MKV 영상에서만 꺼낼 수 있어요. MP4는 자막이 화면에 그려져 있거나 따로 있는 파일이 많아요');
  let scale = 1e6;
  let [track, clock, last] = [null, 0, null];
  const tracks = new Map();
  let at = 0;
  let looked = 0;
  while (at < file.size) {
    if (stopped()) return null;
    if (at - looked > 64e6) { looked = at; onProgress(at / file.size); }
    const head = await get(at, 12);
    const id = variable(head, true);
    const size = id && variable(head.subarray(id[1]));
    if (!size) break; // 받다 만 파일은 있는 데까지
    const body = at + id[1] + size[1];
    if (id[0] === ID.track) track = { cues: [] };
    if (id[0] === ID.compression) track.packed ??= 0; // 방법을 안 적으면 zlib
    if (INSIDE.has(id[0])) { at = body; continue; }
    const end = body + Math.max(0, size[0]);
    const data = () => get(body, size[0]);
    switch (id[0]) {
      case ID.scale: scale = number(await data()); break;
      case ID.number: if (track) { track.number = number(await data()); tracks.set(track.number, track); } break;
      case ID.type: track.type = number(await data()); break;
      case ID.codec: track.codec = letters(await data()); break;
      case ID.name: track.title = letters(await data()); break;
      case ID.language: track.language ??= letters(await data()); break;
      case ID.language2: track.language = letters(await data()).split('-')[0]; break;
      case ID.how: track.packed = number(await data()); break;
      case ID.settings: track.front = (await data()).slice(); break;
      case ID.time: clock = number(await data()); break;
      case ID.simple: case ID.block: {
        last = null;
        const top = await get(body, Math.min(size[0], 12));
        const [which, wide] = variable(top) ?? [];
        const one = tracks.get(which);
        if (one?.type !== SUBTITLE || !WORDS.test(one.codec)) break;
        const when = (new DataView(top.buffer, top.byteOffset).getInt16(wide) + clock) * scale / 1e9;
        const said = (await data()).slice(wide + 3);
        last = { from: when, to: 0, said };
        one.cues.push(last);
        break;
      }
      case ID.lasts: if (last) last.to = last.from + number(await data()) * scale / 1e9; break;
      default:
    }
    at = end;
  }
  const all = [...tracks.values()].filter(({ type }) => type === SUBTITLE);
  if (!all.length) throw new Error('이 영상 안에는 따로 든 자막이 없어요. 화면에 그려진 글자는 꺼낼 수 없어요');
  const texts = [];
  for (const { codec, title, language, packed, front, cues } of all) {
    if (!cues.length) continue;
    const open = async (said) => letters(packed === 0 ? await unzip(said) : packed === 3 && front ? Uint8Array.from([...front, ...said]) : said);
    const list = [];
    for (const { from, to, said } of cues) {
      const raw = (await open(said)).replace(/^D_/.test(codec) ? /^[^\n]*\n[^\n]*\n/ : '', ''); // WebM 식은 앞 두 줄이 이름과 자리
      const text = tidy(/ASS|SSA/.test(codec) ? fromAss(raw.split(',').slice(8).join(',')) : read(`1\n00:00:00,000 --> 00:00:01,000\n${raw}`, true).tracks[0]?.cues[0]?.text ?? '');
      if (bare(text)) list.push({ from, to: to || from + 3, text });
    }
    const spoken = LANGUAGES[language ?? 'eng'] ?? language;
    if (list.length) texts.push({ name: [spoken, title].filter((one, i, both) => one && (!i || one !== both[0])).join(' '), korean: spoken === '한국어', cues: list.sort((a, b) => a.from - b.from) });
  }
  if (!texts.length) throw new Error('이 영상의 자막은 글이 아니라 그림이라 꺼낼 수 없어요 (블루레이·DVD에서 온 자막이 그래요)');
  return texts.sort((a, b) => b.korean - a.korean);
}
