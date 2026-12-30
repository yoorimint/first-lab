// 오피스 문서의 문단 하나에서 글을 꺼내고, 옮긴 글을 같은 모양(굵게·색·링크)으로 되돌려 넣음. 워드·파워포인트·엑셀이 같이 씀
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const S = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const KOREAN_FONT = 'Malgun Gothic';

const first = (el, ns, name) => [...el.children].find((c) => c.namespaceURI === ns && c.localName === name);
/** 글자 모양을 견줄 때 볼 것만 (맞춤법 표시·언어·글자 사이 같은 것은 달라도 같은 모양으로 침) */
const LOOKS = new Set(['b', 'i', 'u', 'strike', 'color', 'highlight', 'shd', 'vertAlign', 'sz', 'rStyle', 'caps', 'solidFill', 'hlinkClick', 'dstrike']);

/** 문서 종류마다 다른 점 */
export const KINDS = {
  word: {
    ns: W, breaks: ['tab', 'br', 'cr', 'ptab'], attributes: [],
    korean(run) {
      let props = first(run, W, 'rPr');
      if (!props) { props = run.ownerDocument.createElementNS(W, 'w:rPr'); run.prepend(props); }
      let fonts = first(props, W, 'rFonts');
      if (!fonts) {
        fonts = run.ownerDocument.createElementNS(W, 'w:rFonts');
        const style = first(props, W, 'rStyle');
        if (style) style.after(fonts); else props.prepend(fonts);
      }
      fonts.removeAttributeNS(W, 'eastAsiaTheme');
      fonts.setAttributeNS(W, 'w:eastAsia', KOREAN_FONT);
      fonts.setAttributeNS(W, 'w:hint', 'eastAsia');
    },
  },
  drawing: {
    ns: A, breaks: ['br'], attributes: ['b', 'i', 'u', 'strike', 'sz', 'baseline'],
    korean(run) {
      let props = first(run, A, 'rPr');
      if (!props) { props = run.ownerDocument.createElementNS(A, 'a:rPr'); run.prepend(props); }
      props.setAttribute('lang', 'ko-KR');
      props.setAttribute('altLang', 'en-US');
      let ea = first(props, A, 'ea');
      if (!ea) {
        ea = run.ownerDocument.createElementNS(A, 'a:ea');
        const next = [...props.children].find((c) => ['cs', 'sym', 'hlinkClick', 'hlinkMouseOver', 'rtl', 'extLst'].includes(c.localName));
        if (next) next.before(ea); else props.append(ea);
      }
      for (const { name } of [...ea.attributes]) ea.removeAttribute(name);
      ea.setAttribute('typeface', KOREAN_FONT);
    },
  },
  sheet: { ns: S, breaks: [], attributes: [], korean() {} },
};

function lookOf(run, kind) {
  const props = first(run, kind.ns, 'rPr');
  const link = run.parentNode.localName === 'hyperlink' ? '링크' : '';
  if (!props) return link;
  const marks = [...props.children].filter((c) => LOOKS.has(c.localName)).map((c) => c.localName + [...c.attributes].filter((a) => a.localName !== 'themeColor').map((a) => a.value) + [...c.children].map((d) => d.localName + (d.getAttribute('val') ?? '')));
  return link + marks.sort() + kind.attributes.map((name) => props.getAttribute(name) ?? '');
}

/** 문단 안의 글 조각과 끊는 곳을 차례로. 문단 속 글상자의 글은 그 글상자 차례에 */
function* pieces(paragraph, kind) {
  function* within(el, run) {
    for (const child of [...el.children]) {
      const ours = child.namespaceURI === kind.ns;
      if (ours && child.localName === 't') yield { node: child, run, text: child.textContent };
      else if (ours && kind.breaks.includes(child.localName)) yield { gap: child };
      else if (ours && child.localName === 'noBreakHyphen') yield { node: child, run, text: '-' };
      else if (ours && ['rPr', 'pPr', 'softHyphen', 'lastRenderedPageBreak', 'instrText', 'rPh', 'phoneticPr', 'fld', 'del'].includes(child.localName)) continue;
      else if (ours && child.localName === 'r') yield* within(child, child);
      else if (ours && ['hyperlink', 'ins', 'smartTag', 'sdt', 'sdtContent', 'moveTo'].includes(child.localName)) yield* within(child, null);
      else if (run) yield { mark: child }; // 그림·각주 번호
    }
  }
  yield* within(paragraph, null);
}

const escape = (text) => text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

/** 문단 → 옮길 토막들 [{ text, send, html, put(옮긴 글, 손으로 고쳤는지) }] */
export function segments(paragraph, kind) {
  const out = [];
  let now = [];
  const flush = () => { if (now.some((p) => p.text.trim())) out.push(segment(now, kind)); now = []; };
  let gap = null;
  for (const piece of pieces(paragraph, kind)) {
    if (piece.gap) { if (gap) flush(); gap = piece.gap; continue; }
    if (piece.mark) { if (/[.!?,;:。、！？]["')\]”’]?\s*$/.test(now.at(-1)?.text ?? '')) flush(); continue; }
    if (gap && piece.text) {
      if (gap.localName === 'br' && !gap.attributes.length && now.length && /^\s*[a-z]/.test(piece.text) && !/[.!?:]\s*$/.test(now.at(-1).text)) { gap.remove(); now.push({ ...now.at(-1), node: null, text: ' ' }); } else flush(); // 문장 가운데서 줄만 바꾼 곳은 이음
      gap = null;
    }
    now.push(piece);
  }
  flush();
  return out;
}

function segment(list, kind) {
  const groups = [];
  for (const piece of list) {
    const look = piece.run ? lookOf(piece.run, kind) : '';
    const last = groups.at(-1);
    if (last && (last.look === look || !piece.text.trim())) last.text += piece.text;
    else if (last && !last.text.trim()) Object.assign(last, { look, run: piece.run, text: last.text + piece.text });
    else groups.push({ look, run: piece.run, text: piece.text });
  }
  const text = groups.map((g) => g.text).join('');
  const html = groups.length > 1;
  return {
    text, html,
    send: html ? groups.map((g, i) => `<b id="${i}">${escape(g.text)}</b>`).join('') : text,
    /** said: 옮긴 글. 모양이 여럿이면 꼬리표가 든 글, 손으로 고친 글이면 가장 긴 조각의 모양 하나로 */
    put(said, plain = !html) {
      const main = groups.reduce((a, b) => (b.text.length > a.text.length ? b : a));
      place(list, plain ? [{ ...main, text: said }] : tagged(said, groups), kind);
    },
  };
}

/** '<b id="1">새 방법</b>을' → 조각마다 모양을 단 글. 꼬리표 밖의 글(조사·빈칸)은 앞 조각에 */
export function tagged(said, groups, parse = (html) => new DOMParser().parseFromString(`<body>${html}`, 'text/html').body) {
  const out = [];
  const walk = (el, group) => {
    for (const node of el.childNodes) {
      if (node.nodeType === 1) { walk(node, groups[node.getAttribute('id')] ?? group); continue; }
      const last = out.at(-1);
      const into = group ?? last ?? groups[0];
      if (last && last.look === into.look) last.text += node.data; else out.push({ ...into, text: node.data });
    }
  };
  walk(parse(said), null);
  return out.filter((one) => one.text);
}
export const plainOf = (said) => said.replace(/<[^>]*>/g, '').replace(/&(lt|gt|amp|quot|nbsp|#39);/g, (_, name) => ({ lt: '<', gt: '>', amp: '&', quot: '"', nbsp: ' ', '#39': "'" }[name]));

/** 조각들을 원래 자리의 첫 글 앞에 차례로 넣고 원래 글은 비움 */
function place(list, parts, kind) {
  const start = list.find((p) => p.node);
  const { node, run } = start;
  const write = (el, text) => { el.textContent = text; if (/^\s|\s$|\n/.test(text)) el.setAttribute('xml:space', 'preserve'); };
  if (!run || (parts.length === 1 && parts[0].run === run && node.localName === 't')) {
    write(node, parts.map((p) => p.text).join(''));
    if (run) kind.korean(run);
  } else {
    let spot = run.parentNode.localName === 'hyperlink' ? run.parentNode : run;
    const before = [...run.childNodes].slice(0, [...run.childNodes].indexOf(node)).filter((c) => c.localName !== 'rPr'); // 글 앞에 탭·그림이 든 조각은 그 앞에 그대로 둠
    if (before.length) { const head = run.cloneNode(false); const props = first(run, kind.ns, 'rPr'); if (props) head.append(props.cloneNode(true)); head.append(...before); run.before(head); }
    for (const part of parts) {
      const made = part.run.cloneNode(false);
      const props = first(part.run, kind.ns, 'rPr');
      if (props) made.append(props.cloneNode(true));
      const t = run.ownerDocument.createElementNS(kind.ns, node.localName === 't' ? node.nodeName : `${node.prefix ? `${node.prefix}:` : ''}t`);
      write(t, part.text);
      made.append(t);
      const link = part.run.parentNode.localName === 'hyperlink' ? part.run.parentNode.cloneNode(false) : null;
      link?.append(made);
      kind.korean(made);
      spot.before(link ?? made);
    }
    empty(node);
  }
  for (const piece of list) if (piece.node && piece.node !== node) empty(piece.node);
}

/** 글을 지움. 조각에 남은 것이 없으면 조각도 (빈 링크까지) */
function empty(node) {
  const run = node.parentNode;
  node.remove();
  if (run?.localName !== 'r' || [...run.children].some((c) => c.localName !== 'rPr')) return;
  const home = run.parentNode;
  run.remove();
  if (home?.localName === 'hyperlink' && !home.children.length) home.remove();
}
