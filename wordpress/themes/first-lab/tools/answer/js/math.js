// AI 답의 수식(LaTeX) → 한글 수식 글 · 워드 수식(OMML) · 보통 글. 화면 없이 계산만 (검사: tests/test_answer_tool.mjs)

/** 기호 [LaTeX 이름들, 한글 수식 글, 글자] */
const SIGNS = [
  ['times', 'times', '×'], ['div', '÷', '÷'], ['pm', 'pm', '±'], ['mp', 'mp', '∓'], ['cdot', 'CDOT', '·'], ['ast', '*', '*'], ['circ', 'CIRC', '∘'], ['bullet', '•', '•'],
  ['le leq leqslant', 'LEQ', '≤'], ['ge geq geqslant', 'GEQ', '≥'], ['ne neq', 'NEQ', '≠'], ['approx', 'APPROX', '≈'], ['equiv', 'EQUIV', '≡'], ['sim', 'SIM', '∼'], ['simeq', 'SIMEQ', '≃'], ['cong', 'CONG', '≅'], ['propto', 'PROPTO', '∝'], ['ll', '≪', '≪'], ['gg', '≫', '≫'], ['lt', '<', '<'], ['gt', '>', '>'],
  ['to rightarrow longrightarrow', 'rarrow', '→'], ['gets leftarrow', 'larrow', '←'], ['leftrightarrow', 'lrarrow', '↔'], ['Rightarrow implies Longrightarrow', 'RARROW', '⇒'], ['Leftarrow', 'LARROW', '⇐'], ['Leftrightarrow iff', 'LRARROW', '⇔'], ['uparrow', 'uparrow', '↑'], ['downarrow', 'downarrow', '↓'], ['mapsto', 'MAPSTO', '↦'],
  ['in', 'IN', '∈'], ['notin', 'NOTIN', '∉'], ['ni', 'OWNS', '∋'], ['subset', 'SUBSET', '⊂'], ['supset', 'SUPSET', '⊃'], ['subseteq', 'SUBSETEQ', '⊆'], ['supseteq', 'SUPSETEQ', '⊇'], ['cup', 'CUP', '∪'], ['cap', 'CAP', '∩'], ['emptyset varnothing', 'EMPTYSET', '∅'], ['setminus', '∖', '∖'],
  ['forall', 'FORALL', '∀'], ['exists', 'EXIST', '∃'], ['neg lnot', '¬', '¬'], ['land wedge', 'WEDGE', '∧'], ['lor vee', 'VEE', '∨'], ['oplus', 'OPLUS', '⊕'], ['otimes', 'OTIMES', '⊗'], ['perp', 'BOT', '⊥'], ['parallel', '∥', '∥'], ['angle', 'ANGLE', '∠'], ['triangle', 'TRIANGLE', '△'], ['therefore', 'THEREFORE', '∴'], ['because', 'BECAUSE', '∵'],
  ['infty', 'INF', '∞'], ['partial', 'partial', '∂'], ['nabla', 'NABLA', '∇'], ['ldots dots dotsc', 'LDOTS', '…'], ['cdots dotsb', 'CDOTS', '⋯'], ['vdots', 'VDOTS', '⋮'], ['ddots', 'DDOTS', '⋱'], ['prime', 'prime', '′'], ['hbar', 'hbar', 'ℏ'], ['ell', 'ell', 'ℓ'], ['Re', 'REIMAGE', 'ℜ'], ['degree', 'DEG', '°'], ['mid vert lvert rvert', '|', '|'], ['Vert lVert rVert', '∥', '∥'], ['backslash', '\\', '\\'],
];
const GREEK = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi pi rho sigma tau upsilon phi chi psi omega'.split(' ');
const SMALL = [...'αβγδεζηθικλμνξπρστυφχψω'];
const LARGE = { Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω' };
const SIGN = new Map([
  ...SIGNS.flatMap(([names, hwp, text]) => names.split(' ').map((name) => [name, { hwp, text }])),
  ...GREEK.map((name, i) => [name, { hwp: name, text: SMALL[i] }]),
  ...Object.entries(LARGE).map(([name, text]) => [name, { hwp: name.toUpperCase(), text }]),
  ['varepsilon', { hwp: 'varepsilon', text: 'ε' }], ['varphi', { hwp: 'varphi', text: 'φ' }], ['vartheta', { hwp: 'vartheta', text: 'ϑ' }],
]);
const BIG = { sum: ['sum', '∑'], prod: ['prod', '∏'], int: ['int', '∫'], iint: ['dint', '∬'], iiint: ['tint', '∭'], oint: ['oint', '∮'], bigcup: ['UNION', '⋃'], bigcap: ['INTER', '⋂'] };
const FUNC = new Set('sin cos tan cot sec csc sinh cosh tanh arcsin arccos arctan log ln exp det dim ker gcd arg deg Pr'.split(' '));
const LIMIT = new Set(['lim', 'max', 'min', 'sup', 'inf', 'limsup', 'liminf', 'argmax', 'argmin']);
const ACCENT = { bar: ['bar', '\u0305'], overline: ['bar', '\u0305'], hat: ['hat', '\u0302'], widehat: ['hat', '\u0302'], vec: ['vec', '\u20d7'], overrightarrow: ['vec', '\u20d7'], dot: ['dot', '\u0307'], ddot: ['ddot', '\u0308'], tilde: ['tilde', '\u0303'], widetilde: ['tilde', '\u0303'], underline: ['under', '\u0332'] };
const TEXT = new Set(['text', 'mathrm', 'textrm', 'textbf', 'mathsf', 'mathtt', 'operatorname', 'mbox', 'textit']);
const SAME = new Set(['mathbf', 'boldsymbol', 'mathit', 'mathcal', 'mathbb', 'mathfrak', 'bm', 'displaystyle', 'textstyle', 'limits', 'nolimits', 'left.', 'big', 'Big', 'bigg', 'Bigg', 'bigl', 'bigr', 'Bigl', 'Bigr', 'nonumber', 'notag', 'scriptstyle']);
const GAP = { ',': ' ', ';': ' ', ':': ' ', '!': '', ' ': ' ', quad: '  ', qquad: '    ', '~': ' ' };
const DOUBLE = { R: 'ℝ', N: 'ℕ', Z: 'ℤ', Q: 'ℚ', C: 'ℂ', E: '𝔼', P: 'ℙ' };
const FENCE = { '\\{': '{', '\\}': '}', '\\langle': '⟨', '\\rangle': '⟩', '\\lvert': '|', '\\rvert': '|', '\\vert': '|', '\\|': '∥', '\\lVert': '∥', '\\rVert': '∥', '\\lfloor': '⌊', '\\rfloor': '⌋', '\\lceil': '⌈', '\\rceil': '⌉', '.': '' };
const MATRIX = { matrix: '', pmatrix: '()', bmatrix: '[]', vmatrix: '||', Vmatrix: '∥∥', smallmatrix: '', array: '', cases: 'cases', aligned: 'lines', align: 'lines', 'align*': 'lines', gathered: 'lines', gather: 'lines', 'gather*': 'lines', split: 'lines', equation: 'lines', 'equation*': 'lines' };

/** LaTeX → 나무 { t: 'row', kids }. 모르는 명령은 이름만 글로 남김 */
export function parseMath(tex) {
  const tokens = tex.replace(/(\d)\{,\}(?=\d)/g, '$1,').match(/\\begin\{[^}]*\}|\\end\{[^}]*\}|\\[a-zA-Z]+|\\[^a-zA-Z]|\s+|\d+(?:[.,]\d+)*|[^\\\s]/gu) ?? [];
  let at = 0;
  const peek = () => { while (/^\s+$/.test(tokens[at] ?? '')) at += 1; return tokens[at]; };
  const next = () => { const one = peek(); at += 1; return one; };
  const row = (stop) => {
    const kids = [];
    while (peek() !== undefined && !stop(peek())) { const one = atom(); if (one) kids.push(scripts(one)); }
    return { t: 'row', kids };
  };
  /** 명령 뒤의 한 덩어리: '{…}' 또는 글자 하나 */
  const group = () => {
    if (peek() !== '{') return atom() ?? { t: 'row', kids: [] };
    next();
    const inner = row((one) => one === '}');
    next();
    return inner;
  };
  /** '{…}' 안의 글자를 그대로 (빈칸까지) */
  const raw = () => {
    if (peek() !== '{') return next() ?? '';
    next();
    let [out, deep] = ['', 0];
    while (at < tokens.length) { const one = tokens[at]; at += 1; if (one === '{') deep += 1; if (one === '}') { if (!deep) break; deep -= 1; } out += /^\\[^a-zA-Z]$/.test(one) ? one.slice(1) : one; }
    return out.replace(/[{}]/g, '');
  };
  function scripts(base) {
    let [sub, sup] = [null, null];
    for (;;) {
      const one = peek();
      if (one === '_' && !sub) { next(); sub = group(); } else if (one === '^' && !sup) { next(); sup = group(); } else if (one === "'") { let n = 0; while (peek() === "'") { next(); n += 1; } const mark = { t: 'sign', hwp: Array(n).fill('prime').join(' '), text: '′'.repeat(n) }; sup = sup ? { t: 'row', kids: [mark, sup] } : mark; } else if (one === '\\limits' || one === '\\nolimits') next(); else break;
    }
    return sub || sup ? { t: base.t === 'big' ? 'big' : 'script', base, sub, sup } : base;
  }
  function fence() {
    const one = next() ?? '.';
    return FENCE[one] ?? (/^\\/.test(one) ? '' : one);
  }
  function rowsOf(name) {
    const rows = [[]];
    if (name === 'array' && peek() === '{') raw(); // 칸 맞춤 'cc'
    while (peek() !== undefined && !/^\\end/.test(peek())) {
      rows.at(-1).push(row((one) => one === '&' || one === '\\\\' || /^\\end/.test(one)));
      const one = peek();
      if (one === '&') next(); else if (one === '\\\\') { next(); rows.push([]); }
    }
    next();
    return rows.filter((cells) => cells.some(({ kids }) => kids.length));
  }
  function atom() {
    const one = next();
    if (one === undefined || one === '}' || one === '&') return null;
    if (one === '{') { at -= 1; return group(); }
    if (/^\\begin/.test(one)) { const name = one.slice(7, -1); const kind = MATRIX[name] ?? ''; return { t: 'matrix', kind, rows: rowsOf(name) }; }
    if (!one.startsWith('\\') || one.length === 1) return { t: /\d/.test(one) ? 'num' : /[a-zA-Z]/.test(one) ? 'id' : /[^\x00-\x7f]/.test(one) && /\p{L}/u.test(one) ? 'text' : 'mark', v: one };
    const name = one.slice(1);
    if (name === '\\') return { t: 'mark', v: ' ' };
    if (GAP[name] !== undefined) return { t: 'gap', v: GAP[name] };
    if (/^[{}%$&#_|]$/.test(name)) return { t: 'mark', v: name === '|' ? '∥' : name };
    if (['frac', 'dfrac', 'tfrac', 'cfrac'].includes(name)) return { t: 'frac', a: group(), b: group() };
    if (name === 'binom') return { t: 'fence', l: '(', r: ')', x: { t: 'matrix', kind: '', rows: [[group()], [group()]] } };
    if (name === 'sqrt') { let n = null; if (peek() === '[') { next(); n = row((x) => x === ']'); next(); } return { t: 'sqrt', n, x: group() }; }
    if (BIG[name]) return { t: 'big', base: { t: 'op', hwp: BIG[name][0], text: BIG[name][1] } };
    if (LIMIT.has(name)) return { t: 'big', word: true, base: { t: 'op', hwp: name === 'lim' ? 'lim' : `"${name}"`, text: name } };
    if (FUNC.has(name)) return { t: 'func', v: name };
    if (ACCENT[name]) return { t: 'accent', kind: ACCENT[name], x: group() };
    if (TEXT.has(name)) { const open = tokens.slice(at, tokens.indexOf('}', at)); return open.some((x) => x === '_' || x === '^') ? group() : { t: 'text', v: raw() }; }
    if (name === 'mathbb') { const v = raw(); return { t: 'text', v: DOUBLE[v] ?? v }; }
    if (name === 'left') { const l = fence(); const x = row((y) => y === '\\right'); next(); return { t: 'fence', l, r: fence(), x }; }
    if (FENCE[one]) return { t: 'mark', v: FENCE[one] };
    if (name === 'overset' || name === 'stackrel') { const top = group(); return { t: 'script', base: group(), sub: null, sup: top }; }
    if (name === 'underbrace' || name === 'overbrace' || name === 'boxed' || name === 'mathop') return group();
    if (name === 'tag') { const v = raw(); return { t: 'text', v: `  (${v})` }; }
    if (name === 'pmod') return { t: 'row', kids: [{ t: 'text', v: ' (mod ' }, group(), { t: 'text', v: ')' }] };
    if (name === 'bmod' || name === 'mod') return { t: 'text', v: ' mod ' };
    if (SAME.has(name)) return null;
    const sign = SIGN.get(name);
    return sign ? { t: 'sign', ...sign } : { t: 'text', v: name };
  }
  const top = row(() => false);
  if (at < tokens.length) top.kids.push(...parseMath(tokens.slice(at + 1).join('')).kids);
  return top;
}

/* ---------- 한글 수식 ---------- */
const quoted = (text) => `"${text.replace(/"/g, "''")}"`;
const HWP_FENCE = { '{': 'lbrace', '}': 'rbrace', '⟨': '⟨', '⟩': '⟩' };
const HWP_MARK = { '{': 'lbrace', '}': 'rbrace', '~': '~', '#': '"#"', '&': '"&"', '%': '%', "'": 'prime' };
/** 첨자 속 분수는 빗금으로: 층층이 쌓으면 작아서 안 읽히고, 첨자가 글자 옆으로 내려앉아 곱하기처럼 보임 */
const HELD = new Set(['+', '-', '−', '±', '=']);
/** 괄호 밖에 더하기나 빼기가 있는지 */
const isSum = (kids) => { let deep = 0; return kids.some((kid) => { const text = kid.v ?? kid.text; if (text === '(') deep += 1; if (text === ')') deep -= 1; return !deep && HELD.has(text); }); };
function flat(node) {
  if (!node || typeof node !== 'object') return node;
  if (node.t === 'frac') {
    const [a, b] = [flat(node.a), flat(node.b)];
    const parts = (one) => (one?.t === 'row' ? one.kids.filter(({ t }) => t !== 'gap') : [one]);
    const wrap = (one, alone) => { const all = parts(one); return all.length > 1 && (alone || isSum(all)) ? { t: 'fence', l: '(', r: ')', x: one } : one; };
    return { t: 'row', kids: [wrap(a, false), { t: 'mark', v: '/' }, wrap(b, true)] };
  }
  return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, Array.isArray(value) ? value.map((one) => (Array.isArray(one) ? one.map(flat) : flat(one))) : flat(value)]));
}
/** 나무 → 한글 수식 편집기의 글. '{a} over {b}', 'sum _{i=1} ^{n}' */
export function toHwpMath(node) {
  if (!node) return '';
  const inner = (one) => `{${toHwpMath(one)}}`;
  const small = (one) => inner(flat(one));
  switch (node.t) {
    case 'row': return node.kids.map(toHwpMath).filter(Boolean).join(' ');
    case 'num': case 'id': return node.v;
    case 'mark': return HWP_MARK[node.v] ?? node.v;
    case 'gap': return node.v.replace(/ /g, '~');
    case 'sign': case 'op': return node.hwp;
    case 'func': return `${node.v} `;
    case 'text': return /^[a-zA-Z]+$/.test(node.v) ? `rm {${node.v}} it` : quoted(node.v);
    case 'frac': return `{{${toHwpMath(node.a)}} over {${toHwpMath(node.b)}}}`;
    case 'sqrt': return node.n ? `root ${inner(node.n)} of ${inner(node.x)}` : `sqrt ${inner(node.x)}`;
    case 'script': case 'big': {
      const base = ['id', 'num', 'sign', 'op', 'big', 'text', 'mark', 'func'].includes(node.base?.t ?? '') ? toHwpMath(node.base).trim() : inner(node.base);
      return `${base}${node.sub ? ` _${small(node.sub)}` : ''}${node.sup ? ` ^${small(node.sup)}` : ''}`;
    }
    case 'accent': return `${node.kind[0]} ${inner(node.x)}`;
    case 'fence': return `LEFT ${HWP_FENCE[node.l] ?? (node.l || '.')} ${toHwpMath(node.x)} RIGHT ${HWP_FENCE[node.r] ?? (node.r || '.')}`;
    case 'matrix': {
      const rows = node.rows.map((cells) => cells.map(toHwpMath));
      if (node.kind === 'lines') return rows.map((cells) => cells.join(' ')).join(' # ');
      const body = rows.map((cells) => cells.join(' & ')).join(' # ');
      if (node.kind === 'cases') return `{cases{${body}}}`;
      return node.kind ? `LEFT ${node.kind[0]} {matrix{${body}}} RIGHT ${node.kind.at(-1)}` : `{matrix{${body}}}`;
    }
    default: return '';
  }
}

/* ---------- 워드 수식 ---------- */
/** 나무 → OMML. esc: XML 글자 바꾸기 */
const isNary = (node) => { const op = node.base?.t === 'big' ? node.base : node; return node.t === 'big' && Boolean(node.sub || (node.sup && !op.word)); };
const RELATION = /^[=≠≈≡<>≤≥∼≃≅→⇒⇔,;]$/;
/** 합·적분 기호가 거느리는 식까지 묶음: 비워 두면 워드에 점선 네모가 남음 */
function gather([first, ...rest], go) {
  if (!first) return '';
  if (!isNary(first)) return go(first) + gather(rest, go);
  const end = rest.findIndex((one) => RELATION.test(String(one.text ?? one.v ?? '').trim()));
  const own = end < 0 ? rest : rest.slice(0, end);
  return go(first, gather(own, go)) + gather(rest.slice(own.length), go);
}
/** held: 합·적분 기호 뒤에 붙는 식 (XML) */
export function toWordMath(node, esc, held = '') {
  const go = (one, more) => (one ? toWordMath(one, esc, more) : '');
  const e = (one) => `<m:e>${go(one)}</m:e>`;
  const run = (text, plain) => `<m:r>${plain ? '<m:rPr><m:sty m:val="p"/></m:rPr>' : ''}<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math" w:eastAsia="Malgun Gothic"/></w:rPr><m:t xml:space="preserve">${esc(text)}</m:t></m:r>`;
  const chr = (name, value) => `<m:${name} m:val="${esc(value)}"/>`;
  switch (node?.t) {
    case 'row': return gather(node.kids, go);
    case 'num': case 'id': case 'mark': return run(node.v);
    case 'gap': return node.v ? run(node.v) : '';
    case 'sign': case 'op': return run(node.text, node.t === 'op');
    case 'func': return run(node.v, true);
    case 'text': return run(node.v, true);
    case 'frac': return `<m:f><m:num>${go(node.a)}</m:num><m:den>${go(node.b)}</m:den></m:f>`;
    case 'sqrt': return `<m:rad><m:radPr>${node.n ? '' : '<m:degHide m:val="1"/>'}</m:radPr><m:deg>${go(node.n)}</m:deg>${e(node.x)}</m:rad>`;
    case 'big': {
      const op = node.base.t === 'big' ? node.base : node; // 위아래 글자가 붙으면 한 겹 더 싸여 있음
      const name = op.base ?? op;
      if (op.word) return node.sub ? `<m:func><m:fName><m:limLow><m:e>${run(name.text, true)}</m:e><m:lim>${go(node.sub)}</m:lim></m:limLow></m:fName><m:e>${held}</m:e></m:func>` : run(name.text, true);
      if (!node.sub && !node.sup) return run(name.text, true);
      return `<m:nary><m:naryPr>${chr('chr', name.text)}${chr('limLoc', /[∫∬∭∮]/.test(name.text) ? 'subSup' : 'undOvr')}${node.sub ? '' : '<m:subHide m:val="1"/>'}${node.sup ? '' : '<m:supHide m:val="1"/>'}</m:naryPr><m:sub>${go(node.sub)}</m:sub><m:sup>${go(node.sup)}</m:sup><m:e>${held}</m:e></m:nary>`;
    }
    case 'script': {
      if (node.sub && node.sup) return `<m:sSubSup>${e(node.base)}<m:sub>${go(node.sub)}</m:sub><m:sup>${go(node.sup)}</m:sup></m:sSubSup>`;
      return node.sub ? `<m:sSub>${e(node.base)}<m:sub>${go(node.sub)}</m:sub></m:sSub>` : `<m:sSup>${e(node.base)}<m:sup>${go(node.sup)}</m:sup></m:sSup>`;
    }
    case 'accent': return node.kind[0] === 'bar' || node.kind[0] === 'under' ? `<m:bar><m:barPr>${chr('pos', node.kind[0] === 'bar' ? 'top' : 'bot')}</m:barPr>${e(node.x)}</m:bar>` : `<m:acc><m:accPr>${chr('chr', node.kind[1])}</m:accPr>${e(node.x)}</m:acc>`;
    case 'fence': return `<m:d><m:dPr>${chr('begChr', node.l)}${chr('endChr', node.r)}</m:dPr>${e(node.x)}</m:d>`;
    case 'matrix': {
      if (node.kind === 'lines') return `<m:eqArr>${node.rows.map((cells) => `<m:e>${gather(cells, go)}</m:e>`).join('')}</m:eqArr>`;
      const count = Math.max(1, ...node.rows.map((cells) => cells.length));
      const body = `<m:m><m:mPr><m:mcs><m:mc><m:mcPr><m:count m:val="${count}"/><m:mcJc m:val="${node.kind === 'cases' ? 'left' : 'center'}"/></m:mcPr></m:mc></m:mcs></m:mPr>${node.rows.map((cells) => `<m:mr>${Array.from({ length: count }, (_, c) => e(cells[c])).join('')}</m:mr>`).join('')}</m:m>`;
      const [l, r] = node.kind === 'cases' ? ['{', ''] : [node.kind[0], node.kind.at(-1)];
      return node.kind ? `<m:d><m:dPr>${chr('begChr', l)}${chr('endChr', r)}</m:dPr><m:e>${body}</m:e></m:d>` : body;
    }
    default: return '';
  }
}

/* ---------- 보통 글 ---------- */
const UP = Object.fromEntries([...'0123456789+-=()n'].map((c, i) => [c, [...'⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿ'][i]]));
const DOWN = Object.fromEntries([...'0123456789+-=()'].map((c, i) => [c, [...'₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎'][i]]));
const small = (text, map, mark) => ([...text].every((c) => map[c]) ? [...text].map((c) => map[c]).join('') : `${mark}${text.length > 1 ? `(${text})` : text}`);
/** 나무 → 메일·카톡에도 붙일 수 있는 글: 'x²', '(a+b)/2', '√(x)' */
export function toPlainMath(node) {
  const go = toPlainMath;
  const held = (one) => { const text = go(one); return [...text].length > 1 && /[^\p{L}\p{N}.]/u.test(text) ? `(${text})` : text; };
  switch (node?.t) {
    case 'row': return node.kids.map((one, i) => (one.t === 'sign' && i && !/\s$/.test(go(node.kids[i - 1])) && !/[\p{L}∞∂∇°′…⋯∅]/u.test(one.text) ? ` ${one.text} ` : one.t === 'mark' && i && /^[=<>+]$/.test(one.v) ? ` ${one.v} ` : go(one))).join('');
    case 'sign': case 'op': return node.text;
    case 'func': return `${node.v} `;
    case 'frac': return `${held(node.a)}/${held(node.b)}`;
    case 'sqrt': return `${node.n ? small(go(node.n), UP, '') : ''}√${held(node.x)}`;
    case 'big': case 'script': return `${go(node.base).trimEnd()}${node.sub ? small(go(node.sub), DOWN, '_') : ''}${node.sup ? (/^[′]+$/.test(go(node.sup)) ? go(node.sup) : small(go(node.sup), UP, '^')) : ''}${node.t === 'big' || node.base.t === 'func' ? ' ' : ''}`;
    case 'accent': return go(node.x) + node.kind[1];
    case 'fence': return `${node.l}${go(node.x)}${node.r}`;
    case 'matrix': return `${node.kind === 'lines' ? '' : '['}${node.rows.map((cells) => cells.map(go).join(node.kind === 'lines' ? '' : ', ')).join(node.kind === 'lines' ? '\n' : '; ')}${node.kind === 'lines' ? '' : ']'}`;
    default: return node?.v ?? '';
  }
}

/** 여러 줄짜리 수식(aligned)은 줄마다 따로 → [나무, …] */
export const linesOf = (node) => (node.kids.length === 1 && node.kids[0].t === 'matrix' && node.kids[0].kind === 'lines' ? node.kids[0].rows.map((cells) => ({ t: 'row', kids: cells.flatMap(({ kids }) => kids) })) : [node]);
