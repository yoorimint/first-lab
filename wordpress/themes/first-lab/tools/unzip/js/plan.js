// 압축 파일 다루기에서 화면 없이 정하는 부분 (tests/test_unzip_tool.mjs)
const collator = new Intl.Collator('ko', { numeric: true });

/* ---------- 어떤 압축인지 ---------- */
const MARKS = [ // [종류, 첫 글자들]
  ['zip', [0x50, 0x4b, 3, 4]], ['zip', [0x50, 0x4b, 5, 6]], ['zip', [0x50, 0x4b, 7, 8]],
  ['alz', [0x41, 0x4c, 0x5a, 1]], ['egg', [0x45, 0x47, 0x47, 0x41]],
  ['7z', [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]], ['rar', [0x52, 0x61, 0x72, 0x21, 0x1a, 7]],
];
const OTHERS = /\.(7z|rar|r\d\d|tar|t?gz|t?bz2?|t?xz|lzh|lha|arj|cab|iso|wim|cpio|z|lzma|xar|deb|rpm|dmg|vhdx?|zst)$/i; // 7-Zip 이 여는 나머지
const DOCUMENT = /\.(docx|xlsx|pptx|hwpx|odt|ods|odp|epub|apk|jar|show|cell|key|pages|numbers)$/i; // 속이 ZIP 이지만 문서·앱으로 쓰는 것
/** 첫 글자들과 이름 → 'zip'|'alz'|'egg'|'7z'|'rar'|'other'|null(압축 파일이 아님) */
export function kindOf(head, name = '') {
  const found = MARKS.find(([, mark]) => mark.every((b, i) => head[i] === b));
  return found ? found[0] : OTHERS.test(name) ? 'other' : null;
}
/** 안에 든 파일이 또 압축 파일인지 (이름으로) */
export const isArchive = (name) => (/\.(zip|alz|egg)$/i.test(name) || OTHERS.test(name)) && !DOCUMENT.test(name);

/* ---------- 나뉜 압축 ---------- */
const SPLITS = [ // [몇 번째 조각인지 (0부터), 묶음 이름, 첫 조각 이름]
  { shape: /^(.*)\.part(\d+)\.(rar|exe)$/i, at: (m) => Number(m[2]) - 1, set: (m) => m[1], first: (m) => `${m[1]}.part${'1'.padStart(m[2].length, '0')}.rar` },
  { shape: /^(.*\.(?:7z|zip|rar|tar|gz|alz|egg|xz|iso))\.(\d{3})$/i, at: (m) => Number(m[2]) - 1, set: (m) => m[1], first: (m) => `${m[1]}.001` },
  { shape: /^(.*)\.vol(\d+)\.egg$/i, at: (m) => Number(m[2]) - 1, set: (m) => m[1], first: (m) => `${m[1]}.vol1.egg` },
  { shape: /^(.*)\.([a-j])(\d\d)$/i, at: (m) => (m[2].toLowerCase().charCodeAt(0) - 97) * 100 + Number(m[3]) + 1, set: (m) => `${m[1]}.alz`, first: (m) => `${m[1]}.alz` },
  { shape: /^(.*)\.([r-t])(\d\d)$/i, at: (m) => (m[2].toLowerCase().charCodeAt(0) - 114) * 100 + Number(m[3]) + 1, set: (m) => `${m[1]}.rar`, first: (m) => `${m[1]}.rar` },
  { shape: /^(.*)\.z(\d\d)$/i, at: (m) => Number(m[2]) - 1, set: (m) => `${m[1]}.zip`, first: (m) => `${m[1]}.z01` },
];
export function splitOf(name) {
  for (const { shape, at, set, first } of SPLITS) { const m = name.match(shape); if (m) return { at: at(m), set: set(m).toLowerCase(), first: first(m) }; }
  return null;
}
/** 고른 파일들 → [{ name, files(차례대로), missing: 빠진 조각 이름|null }]. 조각은 한 묶음으로 */
export function gather(files) {
  const sets = new Map();
  for (const file of files) {
    const split = splitOf(file.name);
    const key = split ? split.set : file.name.toLowerCase();
    if (!sets.has(key)) sets.set(key, []);
    sets.get(key).push({ file, split });
  }
  return [...sets.values()].map((list) => {
    const numbered = list.filter((f) => f.split).sort((a, b) => a.split.at - b.split.at);
    const plain = list.filter((f) => !f.split); // .rar·.alz 는 첫 조각, .zip 은 마지막 조각
    if (!numbered.length) return { name: plain[0].file.name, files: plain.map((f) => f.file), missing: null };
    const zipTail = /\.z\d\d$/i.test(numbered[0].file.name);
    const all = zipTail ? [...numbered, ...plain] : [...plain, ...numbered];
    const from = numbered[0].split.first !== undefined && !zipTail && /\.[a-jr-t]\d\d$/i.test(numbered[0].file.name) ? 1 : 0; // .a00·.r00 은 두 번째 조각
    const gap = numbered.findIndex((f, i) => f.split.at !== i + from);
    const lost = (from === 1 || zipTail) && !plain.length ? (zipTail ? numbered[0].file.name.replace(/z\d\d$/i, 'zip') : numbered[0].split.first) : gap >= 0 ? `${gap + from + 1}번째 조각` : null;
    return { name: (plain[0] ?? numbered[0]).file.name, files: all.map((f) => f.file), missing: gap === 0 && numbered[0].split.at !== from ? numbered[0].split.first : lost };
  });
}
/** 압축 이름에서 확장자를 뗀 것 (풀어 놓을 폴더 이름) */
export const stemOf = (name) => name.replace(/\.(part|vol)\d+\.(rar|exe|egg)$/i, '').replace(/\.(\d{3})$/, '').replace(/\.tar\.\w+$/i, '').replace(/\.[a-z0-9]{1,5}$/i, '').trim() || '압축 푼 것';

/* ---------- 이름 ---------- */
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
/** 어디에 풀어도 되는 길: 바깥 폴더로 나가는 '..'·맨 앞의 '/'·드라이브 글자를 없애고, 윈도우가 못 쓰는 글자는 _ 로 */
export function safePath(path) {
  const steps = path.replaceAll('\\', '/').split('/').map((step) => step.replace(/[\u0000-\u001f:*?"<>|]/g, '_').replace(/[. ]+$/, '')).filter((step) => step && step !== '.' && step !== '..');
  return steps.map((step) => (RESERVED.test(step) ? `_${step}` : step)).join('/') || '이름 없음';
}
/** 같은 길이 또 나오면 (2) 를 붙임. 윈도우처럼 큰·작은 글자를 같다고 봄 */
export function unique(paths) {
  const used = new Set();
  return paths.map((path) => {
    const [, stem, ext] = path.match(/^(.*?)(\.[^./]*)?$/s);
    let next = path;
    for (let n = 2; used.has(next.toLowerCase()); n += 1) next = `${stem} (${n})${ext ?? ''}`;
    used.add(next.toLowerCase());
    return next;
  });
}
/** 폴더 없이 하나씩 받을 때의 이름. 어느 폴더 것인지 모르게 되는 것만 '폴더_이름' 으로 (all: 모두 그렇게) */
export function flatNames(paths, all = false) {
  const count = new Map();
  for (const path of paths) { const name = titleOf(path).toLowerCase(); count.set(name, (count.get(name) ?? 0) + 1); }
  return unique(paths.map((path) => (all || count.get(titleOf(path).toLowerCase()) > 1 ? path.replaceAll('/', '_') : titleOf(path))));
}
const RUNS = /\.(exe|scr|com|bat|cmd|pif|vbs|vbe|js|jse|wsf|hta|msi|lnk|ps1|jar|apk|reg|chm)$/i;
const POSING = /\.(pdf|docx?|xlsx?|pptx?|hwpx?|jpe?g|png|txt|mp4|zip)\s*\.[a-z0-9]+$/i;
/** 열면 프로그램이 도는 파일: 'posing'(문서인 척) | 'run' | null */
export const riskOf = (name) => (!RUNS.test(name) ? null : POSING.test(name) || /\s{5,}\.[a-z0-9]+$/i.test(name) ? 'posing' : 'run');

/* ---------- 목록 ---------- */
const folderOf = (path) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
export const titleOf = (path) => path.slice(path.lastIndexOf('/') + 1);
const JUNK = /(^|\/)(__MACOSX\/|\.DS_Store$|Thumbs\.db$|desktop\.ini$)/i;
export const isJunk = (path) => JUNK.test(path);
/** [{ id, path, size, … }] → 폴더마다 [{ folder, files }]. 이름 차례 */
export function folders(entries) {
  const map = new Map();
  for (const entry of entries) { const folder = folderOf(entry.path); if (!map.has(folder)) map.set(folder, []); map.get(folder).push(entry); }
  return [...map].sort(([a], [b]) => collator.compare(a, b)).map(([folder, files]) => ({ folder, files: files.sort((a, b) => collator.compare(titleOf(a.path), titleOf(b.path))) }));
}
/** 모든 파일이 폴더 하나에 들어 있으면 그 이름 (또 폴더를 만들지 않게) */
export function soleFolder(paths) {
  const tops = new Set(paths.map((p) => (p.includes('/') ? p.slice(0, p.indexOf('/')) : null)));
  return tops.size === 1 && !tops.has(null) ? [...tops][0] : null;
}

/* ---------- 압축하기 ---------- */
/** 파일들을 limit(바이트) 안쪽 묶음으로. 하나가 limit 보다 크면 혼자 → [[파일…]…] */
export function pack(files, limit) {
  if (!limit) return [files];
  const room = limit * 0.985; // 목록이 차지하는 몫
  const groups = [];
  for (const file of files) { // 사람이 넣은 차례를 지키며, 들어가는 첫 묶음에
    const need = file.size + 400;
    const group = groups.find((g) => g.sum + need <= room);
    if (group) { group.sum += need; group.files.push(file); } else groups.push({ sum: need, files: [file] });
  }
  return groups.map((g) => g.files);
}
/** 묶음 이름: 하나면 그대로, 여럿이면 _1, _2 */
export const packNames = (name, count, kind) => Array.from({ length: count }, (_, i) => `${name}${count > 1 ? `_${i + 1}` : ''}.${kind}`);
