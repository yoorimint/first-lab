// 적어 넣은 영어 글 → 연습할 문장들 [{ en, ko }]. 화면 없음 (검사: tests/test_shadow_tool.mjs)
export const MOST_LINES = 60;
const LONGEST = 24; // 낱말. 이보다 길면 한 번에 따라 말하기 어려움
const SHORT_FORMS = /\b(?:Mr|Mrs|Ms|Dr|Prof|St|Jr|Sr|vs|No|e\.g|i\.e|[ap]\.m|[A-Z])\.$/;

const isKorean = (text) => (text.match(/[가-힣]/g) ?? []).length > (text.match(/[A-Za-z]/g) ?? []).length;
const count = (text) => text.split(/\s+/).length;
/** 문장 끝에서 나눔. 'Mr. Kim', 'a.m. sharp' 은 그대로 */
function sentencesOf(text) {
  const out = [];
  for (const piece of text.replace(/([.!?…]+["'”’)\]]*)\s+(?=["'“‘(]?[A-Z0-9])/g, '$1\n').split('\n')) {
    if (out.length && SHORT_FORMS.test(out.at(-1))) out[out.length - 1] += ` ${piece}`; else out.push(piece);
  }
  return out.flatMap(halve);
}
/** 긴 문장은 가운데와 가까운 쉼표에서, 없으면 이어 주는 말 앞에서 */
function halve(sentence) {
  if (count(sentence) <= LONGEST) return [sentence];
  const middle = sentence.length / 2;
  const near = (find) => [...sentence.matchAll(find)].map((m) => m.index + m[0].length).filter((i) => i > sentence.length * 0.2 && i < sentence.length * 0.8).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0];
  const at = near(/[,;:] /g) ?? near(/ (?=(?:and|but|because|which|that|when|while|so|or|if|where|who|to)\b)/g);
  return at ? [...halve(sentence.slice(0, at).trim()), ...halve(sentence.slice(at).trim())] : [sentence];
}

/** 우리말 줄이나 '영어 | 우리말' 의 우리말은 앞 영어 문장의 뜻으로. more: 너무 많아 뺀 문장 수 */
export function fromTyped(raw) {
  const lines = [];
  for (const row of raw.normalize('NFC').replace(/[*_`#>]+/g, '').split(/\n+/)) {
    for (const part of row.split(/\s*[|\t]\s*/).map((one) => one.replace(/^\s*(?:[-•·]|\d{1,2}[.)])\s+/, '').trim()).filter(Boolean)) {
      if (!isKorean(part)) { if (/[A-Za-z]/.test(part)) lines.push(...sentencesOf(part).map((en) => ({ en, ko: '' }))); } else if (lines.length) lines.at(-1).ko = [lines.at(-1).ko, part].filter(Boolean).join(' ');
    }
  }
  return { lines: lines.slice(0, MOST_LINES), more: Math.max(0, lines.length - MOST_LINES) };
}
/** 목록에 보일 이름: 첫 문장의 앞 몇 낱말 */
export const titleOf = ({ en }) => { const words = en.replace(/[.!?,]+$/, '').split(/\s+/); return words.length > 5 ? `${words.slice(0, 5).join(' ')}…` : words.join(' '); };
