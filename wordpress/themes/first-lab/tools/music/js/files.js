// 다른 음악 프로그램에서 여는 파일: MIDI, MusicXML(뮤즈스코어 등)
import { spell } from './key.js';

const TICKS = 120; // 16분음표 하나

/** 악보에 적힌 음 → 이어진 것을 합친 목록 [{ pitch, at, len, left }] */
export function played(score) {
  const out = [];
  score.staves.forEach((staff, side) => {
    let open = null;
    for (const e of staff.bars.flat()) {
      if (!e.notes.length) { open = null; continue; }
      if (open) open.forEach((n) => { n.len += e.len; }); else { open = e.notes.map((n) => ({ pitch: n.pitch, at: e.at, len: e.len, left: side === 1 })); out.push(...open); }
      if (!e.tie) open = null;
    }
  });
  return out;
}

export const secondsPerCell = ({ tempo, beat }) => 60 / tempo / beat;

export function toMidi(score) {
  const from = Math.floor(Math.min(...played(score).map((n) => n.at)) / score.size) * score.size;
  const micro = Math.round(secondsPerCell(score) * 4 * 1e6);
  const [top, bottom] = score.meter.split('/').map(Number);
  const head = [[0, [0xff, 0x51, 3, (micro >> 16) & 255, (micro >> 8) & 255, micro & 255]], [0, [0xff, 0x58, 4, top, Math.log2(bottom), 24, 8]], [0, [0xff, 0x59, 2, score.key.signs & 255, score.key.minor ? 1 : 0]]];
  const tracks = [head, ...score.staves.map((_, side) => played(score).filter((n) => n.left === (side === 1)).flatMap((n) => [[(n.at - from) * TICKS, [0x90 | side, n.pitch, 80]], [(n.at + n.len - from) * TICKS, [0x80 | side, n.pitch, 0]]]))];
  const chunk = (name, body) => [...name].map((c) => c.charCodeAt(0)).concat([24, 16, 8, 0].map((s) => (body.length >> s) & 255), body);
  const track = (events) => {
    let now = 0;
    const body = [...events].sort((a, b) => a[0] - b[0] || a[1][0] - b[1][0]).flatMap(([t, data]) => { const wait = varied(t - now); now = t; return [...wait, ...data]; });
    return chunk('MTrk', [...body, 0, 0xff, 0x2f, 0]);
  };
  return new Uint8Array([...chunk('MThd', [0, 1, 0, tracks.length, (TICKS * 4) >> 8, (TICKS * 4) & 255]), ...tracks.flatMap(track)]);
}

function varied(n) {
  const out = [n & 127];
  for (let v = n >> 7; v; v >>= 7) out.unshift((v & 127) | 128);
  return out;
}

const KIND = { 16: ['whole'], 12: ['half', 1], 8: ['half'], 6: ['quarter', 1], 4: ['quarter'], 3: ['eighth', 1], 2: ['eighth'], 1: ['16th'] };
const esc = (s) => s.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);

export function toMusicXml(score, title, { voice = false } = {}) {
  const { staves, meter, key, size, tempo, beat, lead } = score;
  const [top, bottom] = meter.split('/');
  const note = (e, i, staff) => {
    const [type, dot] = KIND[e.len];
    const n = e.notes[i];
    let what = '<rest/>';
    let tie = '';
    const lyric = n?.word && !i && !e.held ? `<lyric><syllabic>single</syllabic><text>${esc(n.word)}</text></lyric>` : '';
    if (n) {
      const { letter, sharp, octave } = spell(n.pitch, key);
      what = `${i ? '<chord/>' : ''}<pitch><step>${letter}</step>${sharp ? `<alter>${sharp}</alter>` : ''}<octave>${octave}</octave></pitch>`;
      tie = `${e.held ? '<tie type="stop"/>' : ''}${e.tie ? '<tie type="start"/>' : ''}`;
    }
    return `<note>${what}<duration>${e.len}</duration>${tie}<voice>${staff}</voice><type>${type}</type>${dot ? '<dot/>' : ''}<staff>${staff}</staff>${tie && `<notations>${tie.replace(/<tie /g, '<tied ')}</notations>`}${lyric}</note>`;
  };
  const wholeRest = (e, staff) => `<note><rest measure="yes"/><duration>${e.len}</duration><voice>${staff}</voice><staff>${staff}</staff></note>`;
  const bars = staves[0].bars.map((_, b) => {
    const length = b || !lead ? size : lead;
    const first = b ? '' : `<attributes><divisions>4</divisions><key><fifths>${key.signs}</fifths><mode>${key.minor ? 'minor' : 'major'}</mode></key><time><beats>${top}</beats><beat-type>${bottom}</beat-type></time><staves>${staves.length}</staves>${staves.map((s, i) => `<clef number="${i + 1}"><sign>${s.clef === 'bass' ? 'F' : 'G'}</sign><line>${s.clef === 'bass' ? 4 : 2}</line></clef>`).join('')}</attributes><direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit>${beat === 6 ? '<beat-unit-dot/>' : ''}<per-minute>${tempo}</per-minute></metronome></direction-type><sound tempo="${tempo * (beat / 4)}"/></direction>`;
    const parts = staves.map((s, i) => s.bars[b].map((e) => (e.notes.length ? e.notes.map((__, k) => note(e, k, i + 1)).join('') : KIND[e.len] && e.len < size ? note(e, 0, i + 1) : wholeRest(e, i + 1))).join(''));
    return `<measure number="${lead ? b : b + 1}"${lead && !b ? ' implicit="yes"' : ''}>${first}${parts.join(`<backup><duration>${length}</duration></backup>`)}</measure>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<score-partwise version="4.0"><work><work-title>${esc(title)}</work-title></work><part-list><score-part id="P1"><part-name>${voice ? 'Voice' : 'Piano'}</part-name></score-part></part-list><part id="P1">${bars.join('')}</part></score-partwise>`;
}
