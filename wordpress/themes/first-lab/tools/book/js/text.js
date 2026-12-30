// 글 파일을 책으로: 끊긴 줄 잇기, 장 제목 찾기, 파일 이름에서 책 제목 알아내기. 화면 없이 검사할 수 있는 것만

/** 글자 폭: 한글·한자는 2칸, 영어·숫자는 1칸 */
export const widthOf = (text) => { let n = 0; for (const c of text) n += c > '\u10ff' ? 2 : 1; return n; };

/* ---------- 줄 ---------- */
const ENDED = /[.?!…~。？！"'”’」』)\]:;]$/;
const MANY = 30; // 줄이 이보다 적으면 끊긴 글인지 알 수 없음
/** 한 줄 길이를 맞추려고 문장 가운데를 끊어 둔 글인지 → 줄 폭 (아니면 0) */
export function wrapWidth(lines) {
  const full = lines.filter((line) => line.trim());
  if (full.length < MANY) return 0;
  const widths = full.map((line) => widthOf(line.trimEnd())).sort((a, b) => a - b);
  const most = widths[Math.floor(widths.length * 0.97)];
  if (most < 36 || most > 130) return 0;
  const long = full.filter((line) => widthOf(line.trimEnd()) >= most * 0.85);
  const cut = long.filter((line) => !ENDED.test(line.trimEnd()));
  return long.length >= full.length * 0.35 && cut.length >= long.length * 0.55 ? most : 0;
}
/** 낱말 가운데서도 끊었는지: 꽉 찬 줄의 폭이 거의 다 같으면 글자 수로 자른 것 */
function cutsWords(lines, most) {
  const long = lines.map((line) => widthOf(line.trimEnd())).filter((w) => w >= most * 0.85);
  return long.filter((w) => w >= most - 2).length >= long.length * 0.8;
}
/** 끊긴 줄을 이어 문단으로. 빈 줄은 그대로 둠 */
export function joinLines(lines) {
  const most = wrapWidth(lines);
  if (!most) return lines;
  const inWord = cutsWords(lines, most);
  const out = [];
  let open = false; // 앞줄이 끊긴 줄인지
  for (const line of lines) {
    const text = line.trim();
    const fresh = !text || (inWord ? /^(?:\s{2}|\u3000)/ : /^[\s\u3000]/).test(line) || /^["'“‘「『<([\-*]/.test(text) || headOf(text);
    if (open && !fresh) {
      const last = out[out.length - 1];
      out[out.length - 1] = last + (/\s$/.test(last) || /^\s/.test(line) || !inWord ? ' ' : '') + text;
      out[out.length - 1] = out[out.length - 1].replace(/ {2,}/g, ' ');
    } else out.push(line);
    open = Boolean(text) && widthOf(line.trimEnd()) >= most * 0.8 && !headOf(text);
  }
  return out;
}

/* ---------- 장 제목 ---------- */
const LONGEST = 46; // 제목의 글자 수
const SHORT = 24; // 빈 줄로만 떨어진 제목의 글자 수
const LEAST = 60; // 글씨만 큰 줄은 뒤에 글이 이만큼은 있어야 제목 (날짜·이름·표어가 아님)
const TRIM = /^[\s\u3000<>[\](){}《》〈〉【】「」『』=\-–—*■□◆◇●○★☆▶▷◈※#~_|:.]+|[\s\u3000<>[\](){}《》〈〉【】「」『』=\-–—*■□◆◇●○★☆◀◁◈※#~_|:]+$/g;
// 한글 숫자는 '제'가 있거나 띄어 썼을 때만 ('이사장'·'사회'·'일부'는 낱말)
const BIG = /^(?:(?:제\s*)?(?:\d{1,3}|[IVX]{1,5}|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ])\s*|제\s*[일이삼사오육칠팔구십]{1,3}\s*|[일이삼사오육칠팔구십]{1,3}\s+)(?:부|권|편|막)(?=$|[\s.:,\-–—·])/;
const SMALL = /^(?:(?:제\s*)?\d{1,4}\s*|제\s*[일이삼사오육칠팔구십]{1,4}\s*|[일이삼사오육칠팔구십]{1,4}\s+)(?:화|장|회|강|챕터|과)(?=$|[\s.:,\-–—·<([「『])/;
const TINY = /^제\s*(?:\d{1,3}|[일이삼사오육칠팔구십]{1,3})\s*절(?=$|[\s.:,\-–—·])/;
const AFTER = /^.{1,30}?\s(?:제\s*)?\d{1,4}\s*(?:화|회|장)$/; // '달빛 산책 12화'
const NAMED = /^(?:프롤로그|에필로그|서문|머리말|책머리에|들어가며|들어가는\s*[말글]|여는\s*글|닫는\s*글|맺음말|맺는\s*말|나가며|나오며|마치며|작가의?\s*말|저자의?\s*말|지은이의?\s*말|옮긴이의?\s*말|작가\s*후기|후기|번외|외전|서장|종장|서론|본론|결론|부록|감사의\s*[말글]|추천사|일러두기|참고\s*문헌|차례|목차)(?=$|[\s.:,\-–—·\d(])/;
const WESTERN = /^(?:chapter|part|book|prologue|epilogue|episode|ep|introduction|preface|appendix|contents|act|scene)\b[\s.:]*(?:\d|[ivxlc]+\b|$|one|two|three)/i;
const NUMBER = /^(\d{1,4})\s*(?:[.)]\s*|\s+|$)(?:$|[\p{L}"'“‘<「『《(].*$)/u;
const SENTENCE = /(?:[다요죠까네지]|[^\d\s])[.,]['"”’]?$/; // 마침표로 끝나는 줄은 글
const COUNTED = /^\d+\s*(?:회|장|권|부|과|편|강)\s*(?:이상|이하|이내|정도|동안|더|만에|째|연속|중에|씩|만)(?=\s|$)/; // '3회 이상', '1장 더'
const FRAMED = /^\s*[<[(《〈【「『]\s*([^>\])》〉】」』]+?)\s*[>\])》〉】」』]\s*(?=\S)/; // '<제3장> 귀향'
const bare = (line) => line.replace(FRAMED, '$1 ').replace(TRIM, '').replace(/\s+/g, ' ');
/** 글 한 줄이 장 제목인지 → { title, level } (1: 부·권, 2: 장·화) 또는 null */
export function headOf(line) {
  const title = bare(line);
  if (!title || title.length > LONGEST || SENTENCE.test(line.trim()) || COUNTED.test(title)) return null;
  if (/^#{1,3}\s/.test(line.trim())) return { title, level: /^#\s/.test(line.trim()) ? 1 : 2 };
  if (BIG.test(title)) return { title, level: 1 };
  if (TINY.test(title)) return { title, level: 3 };
  if (SMALL.test(title) || NAMED.test(title) || AFTER.test(title) || WESTERN.test(title)) return { title, level: 2 };
  return null;
}
/** '1', '2. 만남' 처럼 숫자만 앞에 있는 제목. 숫자가 차례로 늘고 사이에 글이 있을 때만 */
function numbered(paras) {
  const runs = [];
  paras.forEach((text, i) => {
    const found = text.length <= LONGEST && bare(text).match(NUMBER);
    if (!found || /[다요]\.$/.test(text)) return;
    const n = Number(found[1]);
    const run = runs.filter((r) => r.next === n && i - r.last > 3).at(-1);
    if (run) { run.next = n + 1; run.last = i; run.at.push(i); } else if (n <= 1) runs.push({ next: n + 1, last: i, at: [i] });
  });
  const best = runs.sort((a, b) => b.at.length - a.at.length)[0];
  return best?.at.length >= 3 ? best.at : [];
}

export const WAYS = { auto: '알아서 나누기', number: '숫자로 시작하는 줄마다', gap: '빈 줄이 여러 개인 곳마다', word: '적은 말로 시작하는 줄마다', none: '나누지 않기' };
/**
 * 문단들에서 장이 시작하는 자리를 찾음.
 * paras: [{ text, gap: 앞의 빈 줄 수, level?: 문서에 제목으로 되어 있으면 1~6, big?: 글씨가 본문보다 크면 1~3 }] → [{ at, title, level }]
 */
export function findHeads(paras, { way = 'auto', word = '' } = {}) {
  const texts = paras.map(({ text }) => text);
  const give = (at, level = 2) => ({ at, title: bare(texts[at]).slice(0, 80) || `${at + 1}`, level });
  if (way === 'none') return [];
  if (way === 'number') return paras.flatMap(({ text }, i) => (text.length <= LONGEST && NUMBER.test(bare(text)) ? [give(i)] : []));
  if (way === 'word') { const want = word.trim(); return want ? paras.flatMap(({ text }, i) => (text.length <= 80 && (bare(text).startsWith(want) || text.trim().startsWith(want)) ? [give(i)] : [])) : []; }
  const apart = () => {
    const gaps = paras.map(({ gap }) => gap ?? 0);
    const usual = gaps.slice(1).sort((a, b) => a - b)[Math.floor(gaps.length * 0.5)] ?? 0;
    const cuts = paras.flatMap(({ gap, text }, i) => (text && gap > Math.max(usual, 1) ? [i] : []));
    const start = texts.findIndex(Boolean); // 첫 토막은 앞에 빈 줄이 없어도 뒤에 글이 더 있으면 함께
    if (cuts.length && start >= 0 && start + 1 < cuts[0]) cuts.unshift(start);
    return cuts.map((i) => ({ ...give(i), title: bare(texts[i]).length <= LONGEST ? bare(texts[i]) : '' }));
  };
  if (way === 'gap') return apart();
  const marked = paras.flatMap(({ text, level }, i) => (level && level <= 3 && text.trim() ? [{ ...give(i, level) }] : []));
  if (marked.length > 1) return squeeze(marked);
  let found = paras.flatMap(({ text }, i) => { const head = headOf(text); return head ? [{ at: i, ...head }] : []; });
  found = dropContents(found, texts);
  if (found.filter(({ title }) => !NAMED.test(title)).length < 2) {
    const more = numbered(texts).map((at) => give(at));
    if (more.length > found.length) found = [...found, ...more].sort((a, b) => a.at - b.at).filter(({ at }, i, all) => at !== all[i - 1]?.at);
  }
  if (found.length < 2) {
    // 제목이라고 적히지는 않았지만 본문보다 글씨가 큰 짧은 줄
    const large = paras.flatMap(({ text, big }, i) => (big && text.length <= LONGEST ? [{ ...give(i, big) }] : []));
    const full = large.filter(({ at }, i) => texts.slice(at + 1, large[i + 1]?.at).join('').length >= LEAST);
    if (full.length > 1 && full.length > found.length) found = full;
  }
  if (!found.length) {
    // 시집처럼 빈 줄로만 떨어뜨려 놓은 짧은 제목들
    const cuts = apart();
    if (cuts.length > 2 && cuts.every(({ title, at }, i) => title && title.length <= SHORT && !/[.!?,"”]$/.test(title) && (cuts[i + 1]?.at ?? texts.length) - at > 1)) found = cuts;
  }
  return squeeze(found);
}
/** 차례 쪽: 제목만 줄줄이 있고 같은 제목이 뒤에 또 나오면 앞의 것은 장이 아님. '1부' 바로 뒤의 '1장'처럼 깊어지기만 하는 것은 차례가 아님 */
function dropContents(found, texts) {
  const key = (title) => title.replace(/(?:[.·…\s]{2,}|\t)\d+$/, '').replace(/\s/g, '');
  const last = new Map(found.map(({ title }, i) => [key(title), i]));
  const runs = [];
  found.forEach((head, i) => {
    const before = found[i - 1];
    if (before && texts.slice(before.at + 1, head.at).join('').length < 20) runs.at(-1).push(i); else runs.push([i]);
  });
  const lists = new Set(runs.filter((run) => run.length > 2 && run.some((i, k) => k && found[i].level <= found[run[k - 1]].level)).flat());
  return found.filter(({ title }, i) => !(lists.has(i) && last.get(key(title)) > i));
}
/** 깊이를 1부터 빈틈없이 */
function squeeze(found) {
  const levels = [...new Set(found.map(({ level }) => level))].sort((a, b) => a - b);
  return found.map((head) => ({ ...head, level: Math.min(3, levels.indexOf(head.level) + 1) }));
}

/** 글 파일 → 문단 [{ text, gap }] */
export function toParas(raw, { join = true } = {}) {
  const lines = raw.replace(/^\ufeff/, '').normalize('NFC').split(/\r\n|\r|\n|\f/).map((line) => line.replace(/\u00a0/g, ' '));
  const out = [];
  let gap = 0;
  for (const line of join ? joinLines(lines) : lines) {
    const text = line.replace(/^[\s\u3000]+|[\s\u3000]+$/g, '');
    if (!text) { gap += 1; continue; }
    out.push({ text, gap });
    gap = 0;
  }
  return out;
}

/** 파일 이름 → { title, author }. '[지은이] 달빛 산책 1-120 (완).txt' 처럼 붙은 말을 뗌 */
export function nameToBook(name) {
  let text = name.normalize('NFC').replace(/\.(txt|md|docx?|hwpx?|pdf|epub|pptx?)$/i, '').replace(/_/g, ' ');
  let author = '';
  const DONE = /^(?:완|완결|完|끝|최종|수정본?|텍본|txt|epub|\d+(?:\s*[-~]\s*\d+)?\s*[화권장부회]?|복사본|\d+)$/i;
  text = text.replace(/[[(【]([^\])】]*)[\])】]/g, (all, inner) => { if (!DONE.test(inner.trim()) && /^\s*[[【]/.test(all) && !author) author = inner.trim(); return ' '; });
  text = text.replace(/\s+@.*$/, '').replace(/\s+\d+\s*[-~]\s*\d+\s*[화권장부회]?(?=\s|$)/g, ' ').replace(/\s+(?:완결?|完|끝|텍본)(?=\s|$)/g, ' ').replace(/\s*-\s*$/, '');
  return { title: text.replace(/\s+/g, ' ').trim(), author };
}
