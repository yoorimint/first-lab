// 마인드맵 파일 읽고 쓰기: XMind(새것·옛것), FreeMind·Freeplane(.mm), OPML, 글(.txt·.md)
// 화면 없음 (검사: tests/test_mind_tool.mjs). 풀고 묶는 일은 부르는 쪽이 넘겨줌
import { HUES, MARKS } from './look.js';
import { fromText, leaf, newId } from './tree.js';

export const ACCEPT = '.xmind,.mm,.opml,.txt,.md,.markdown,text/plain';
const words = (text) => String(text ?? '').replace(/\r\n?/g, '\n').normalize('NFC').trim();
const markOf = (id) => MARKS.find((one) => one.xmind === id)?.id ?? (/^star/.test(id) ? 'star' : /^task-done|^task-8/.test(id) ? 'done' : /^flag/.test(id) ? 'star' : undefined);
/** 색 → 가장 가까운 우리 색 */
function hueOf(hex) {
  const at = (text) => [1, 3, 5].map((i) => parseInt(text.slice(i, i + 2), 16));
  if (!/^#[0-9a-f]{6}/i.test(hex ?? '')) return undefined;
  const [r, g, b] = at(hex);
  const far = HUES.map((one) => { const [x, y, z] = at(one); return (r - x) ** 2 + (g - y) ** 2 + (b - z) ** 2; });
  return far.indexOf(Math.min(...far));
}
const tidy = (more) => Object.fromEntries(Object.entries(more).filter(([, value]) => value !== undefined && value !== '' && value !== false));

/* ---------- XMind ---------- */
/** 새 XMind(2020 뒤) 의 content.json */
function fromTopic(topic, lost, pics) {
  if (topic.image?.src && !pics.take(topic.image.src)) lost.add('그림');
  if (topic.children?.summary || topic.summaries) lost.add('요약 묶음');
  if (topic.children?.callout) lost.add('말풍선');
  const { attached = [], detached = [] } = topic.children ?? {};
  return leaf(words(topic.title), {
    ...tidy({ note: words(topic.notes?.plain?.content), mark: (topic.markers ?? []).map(({ markerId }) => markOf(markerId)).find(Boolean), folded: topic.branch === 'folded', pic: pics.take(topic.image?.src), link: /^https?:/.test(topic.href ?? '') ? topic.href : undefined, color: hueOf(topic.style?.properties?.['line-color']) }),
    kids: [...attached, ...detached].map((one) => fromTopic(one, lost, pics)),
  });
}
const kidsOf = (el, name) => [...el.children].filter((one) => one.localName === name);
const kidOf = (el, name) => kidsOf(el, name)[0];
/** 옛 XMind(8 까지) 의 content.xml */
function fromOldTopic(el, lost, pics) {
  const img = kidOf(el, 'img');
  const src = img && [...img.attributes].find((one) => one.localName === 'src')?.value;
  if (src && !pics.take(src)) lost.add('그림');
  const groups = kidOf(el, 'children') ? kidsOf(kidOf(el, 'children'), 'topics') : [];
  if (groups.some((one) => one.getAttribute('type') === 'summary')) lost.add('요약 묶음');
  const kids = groups.filter((one) => /^(?:attached|detached)$/.test(one.getAttribute('type'))).flatMap((one) => kidsOf(one, 'topic'));
  const notes = kidOf(el, 'notes');
  const marks = kidOf(el, 'marker-refs');
  const href = [...el.attributes].find((one) => one.localName === 'href')?.value ?? '';
  return leaf(words(kidOf(el, 'title')?.textContent), {
    ...tidy({ pic: pics.take(src), note: words(notes && kidOf(notes, 'plain')?.textContent), mark: marks && kidsOf(marks, 'marker-ref').map((one) => markOf(one.getAttribute('marker-id'))).find(Boolean), folded: el.getAttribute('branch') === 'folded', link: /^https?:/.test(href) ? href : undefined }),
    kids: kids.map((one) => fromOldTopic(one, lost, pics)),
  });
}
const shapeOf = (name = '') => (/org-chart/.test(name) ? 'down' : /tree/.test(name) ? 'list' : /logic|right/.test(name) ? 'right' : 'both');
const parse = (text, parser) => { const doc = parser.parseFromString(text, 'application/xml'); if (doc.getElementsByTagName('parsererror').length) throw new Error('파일이 깨져서 열지 못했어요'); return doc.documentElement; };

/** 파일 안의 그림 → { id, w, h } (크기를 아는 PNG·JPG·GIF 만). all: 꺼낸 것들 { id: { bytes, type } } */
function picker(files) {
  const all = {};
  const known = new Map();
  return { all, take(src) {
    if (!src) return undefined;
    if (!known.has(src)) {
      const bytes = files[decodeURIComponent(src).replace(/^xap:(?:\/\/)?/, '')] ?? files[src.replace(/^xap:/, '')];
      const size = bytes && picInfo(bytes);
      const id = newId();
      if (size) all[id] = { bytes, type: size.type };
      known.set(src, size ? { id, w: size.w, h: size.h } : undefined);
    }
    return known.get(src);
  } };
}
/** 그림 파일 머리에서 종류와 크기 */
export function picInfo(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length > 24 && view.getUint32(0) === 0x89504e47) return { type: 'image/png', w: view.getUint32(16), h: view.getUint32(20) };
  if (bytes.length > 10 && view.getUint32(0) === 0x47494638) return { type: 'image/gif', w: view.getUint16(6, true), h: view.getUint16(8, true) };
  if (view.byteLength > 4 && view.getUint16(0) === 0xffd8) {
    for (let at = 2; at + 9 < bytes.length; at += 2 + view.getUint16(at + 2)) {
      if (bytes[at] !== 0xff) return null;
      if (/^c[0-35-79a-bd-f]$/.test(bytes[at + 1].toString(16))) return { type: 'image/jpeg', w: view.getUint16(at + 7), h: view.getUint16(at + 5) };
    }
  }
  return null;
}

function readXmind(files, parser) {
  const pics = picker(files);
  const text = (name) => files[name] && new TextDecoder().decode(files[name]);
  const json = text('content.json');
  if (json) {
    return JSON.parse(json).filter(({ rootTopic }) => rootTopic).map(({ title, rootTopic, relationships, fl }) => {
      const lost = new Set(relationships?.length ? ['가지끼리 이은 선'] : []);
      return { name: words(title), root: fromTopic(rootTopic, lost, pics), pics: pics.all, shape: fl?.shape ?? shapeOf(rootTopic.structureClass), theme: fl?.theme, lost: [...lost] };
    });
  }
  const xml = text('content.xml');
  if (!xml) {
    if (files['encryption-data'] || Object.keys(files).some((name) => /encrypt/i.test(name))) throw new Error('암호가 걸린 XMind 파일이에요. XMind 에서 암호를 풀고 저장한 뒤 넣어 주세요');
    throw new Error('XMind 파일 안에서 마인드맵을 찾지 못했어요');
  }
  if (/<encryption/i.test(text('META-INF/manifest.xml') ?? '') || !/<xmap-content/.test(xml)) throw new Error('암호가 걸린 XMind 파일이에요. XMind 에서 암호를 풀고 저장한 뒤 넣어 주세요');
  return kidsOf(parse(xml, parser), 'sheet').filter((one) => kidOf(one, 'topic')).map((sheet) => {
    const lost = new Set(kidOf(sheet, 'relationships') ? ['가지끼리 이은 선'] : []);
    const topic = kidOf(sheet, 'topic');
    return { name: words(kidOf(sheet, 'title')?.textContent), root: fromOldTopic(topic, lost, pics), pics: pics.all, shape: shapeOf(topic.getAttribute('structure-class') ?? ''), lost: [...lost] };
  });
}
/** 지도 → .xmind 속 파일들. 우리 모양(shape·theme)은 fl 에 함께 적음 */
export function xmindFiles({ root, shape, theme }, pics = {}) {
  const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif' };
  const used = {};
  const picOf = ({ id, w, h }) => { const one = pics[id]; if (!one) return {}; const name = `resources/${id}.${EXT[one.type]}`; used[name] = one.bytes; return { image: { src: `xap:${name}`, width: w, height: h } }; };
  const STRUCTURES = { both: 'org.xmind.ui.map.unbalanced', right: 'org.xmind.ui.logic.right', down: 'org.xmind.ui.org-chart.down', list: 'org.xmind.ui.tree.right' };
  const topic = (node, depth) => ({
    id: node.id, class: 'topic', title: node.text,
    ...(depth ? {} : { structureClass: STRUCTURES[shape] }),
    ...(node.note ? { notes: { plain: { content: node.note } } } : {}),
    ...(node.mark ? { markers: [{ markerId: MARKS.find(({ id }) => id === node.mark).xmind }] } : {}),
    ...(node.pic ? picOf(node.pic) : {}),
    ...(node.link ? { href: node.link } : {}),
    ...(node.folded ? { branch: 'folded' } : {}),
    ...(node.color === undefined ? {} : { style: { id: `${node.id}s`, properties: { 'line-color': HUES[node.color] } } }),
    ...(node.kids.length ? { children: { attached: node.kids.map((kid) => topic(kid, depth + 1)) } } : {}),
  });
  const sheet = topic(root, 0);
  return {
    ...used,
    'content.json': JSON.stringify([{ id: `${root.id}m`, class: 'sheet', title: root.text.split('\n')[0] || '마인드맵', rootTopic: sheet, fl: { shape, theme } }]),
    'metadata.json': JSON.stringify({ creator: { name: 'first-lab', version: '1' } }),
    'manifest.json': JSON.stringify({ 'file-entries': Object.fromEntries(['content.json', 'metadata.json', ...Object.keys(used)].map((name) => [name, {}])) }),
  };
}

/* ---------- FreeMind, OPML ---------- */
function fromMm(el, lost) {
  const rich = kidsOf(el, 'richcontent');
  const read = (type) => { const one = rich.find((r) => r.getAttribute('TYPE') === type); return one && words([...one.getElementsByTagName('*')].filter(({ localName }) => /^(?:p|li|h\d)$/.test(localName)).map(({ textContent }) => textContent.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n') || one.textContent.replace(/\s+/g, ' ')); };
  if (kidsOf(el, 'arrowlink').length) lost.add('가지끼리 이은 선');
  if (rich.some((one) => one.getElementsByTagName('img').length)) lost.add('그림');
  const link = el.getAttribute('LINK') ?? '';
  const icon = kidsOf(el, 'icon').map((one) => one.getAttribute('BUILTIN'));
  const ICONS = { 'full-1': 'p1', 'full-2': 'p2', 'full-3': 'p3', bookmark: 'star', button_ok: 'done', help: 'ask', messagebox_warning: 'warn', yes: 'warn' };
  return leaf(words(el.getAttribute('TEXT')) || read('NODE') || '', {
    ...tidy({ note: read('NOTE'), folded: el.getAttribute('FOLDED') === 'true' && kidsOf(el, 'node').length > 0, link: /^https?:/.test(link) ? link : undefined, mark: icon.map((one) => ICONS[one]).find(Boolean) }),
    kids: kidsOf(el, 'node').map((one) => fromMm(one, lost)),
  });
}
const fromOpml = (el) => leaf(words(el.getAttribute('text') ?? el.getAttribute('title')), { ...tidy({ note: words(el.getAttribute('_note')) }), kids: kidsOf(el, 'outline').map(fromOpml) });

/** 파일 → [{ name, root, shape, theme, lost: 못 옮긴 것 }]. unzip(bytes) → { 이름: bytes }, parser: DOMParser */
export async function readMap(name, bytes, { unzip, parser }) {
  const bare = name.normalize('NFC').replace(/\.[^.]+$/, '');
  if (/\.(?:emm|mmap|mindnode|km)$/i.test(name)) throw new Error('이 파일은 만든 프로그램에서만 열려요. 그 프로그램에서 XMind 나 글(텍스트)로 내보낸 뒤 넣어 주세요');
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    let files;
    try { files = await unzip(bytes); } catch { throw new Error('파일이 깨져서 열지 못했어요. 다시 받아서 넣어 주세요'); }
    const maps = readXmind(files, parser);
    if (!maps.length) throw new Error('파일 안에 마인드맵이 없어요');
    return maps;
  }
  const isBad = (text) => (text.match(/\ufffd/g) ?? []).length > text.length / 200;
  let text = bytes[0] === 0xff && bytes[1] === 0xfe ? new TextDecoder('utf-16le').decode(bytes) : new TextDecoder().decode(bytes);
  if (isBad(text)) text = new TextDecoder('euc-kr').decode(bytes);
  if (text.includes('\u0000') || isBad(text)) throw new Error('마인드맵이나 글 파일이 아니라서 열지 못했어요. XMind, FreeMind(.mm), 글 파일을 넣어 주세요');
  text = text.replace(/^\ufeff/, '');
  if (/^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<map\b/.test(text)) {
    const lost = new Set();
    const top = kidOf(parse(text.replace(/&nbsp;/g, '\u00a0'), parser), 'node');
    if (!top) throw new Error('파일 안에 마인드맵이 없어요');
    return [{ name: bare, root: fromMm(top, lost), shape: 'both', lost: [...lost] }];
  }
  if (/<opml\b/.test(text.slice(0, 600))) {
    const all = parse(text, parser);
    const body = kidOf(all, 'body');
    const tops = body ? kidsOf(body, 'outline').map(fromOpml) : [];
    if (!tops.length) throw new Error('파일 안에 적힌 내용이 없어요');
    const title = words(kidOf(all, 'head') && kidOf(kidOf(all, 'head'), 'title')?.textContent);
    return [{ name: bare, root: tops.length === 1 ? tops[0] : leaf(title || bare, { kids: tops }), shape: 'both', lost: [] }];
  }
  if (!text.trim()) throw new Error('파일에 적힌 글이 없어요');
  return [{ name: bare, root: fromText(text, bare), shape: 'both', lost: [] }];
}

/** 맨 위가 비어 있으면 파일 이름을 줌 */
export const named = (map) => { if (!map.root.text) map.root.text = map.name || '가운데 주제'; return map; };
