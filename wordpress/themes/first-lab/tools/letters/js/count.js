// 글자 수 세기 (화면 없음). 세는 법은 이력서 도구와 같이 씀
import { letters } from '../../resume/js/model.js';
import { gridOf } from './grid.js';

const END = /[.!?。…]+["'”’)\]]*(?=\s|$)/g;
/** 글 하나를 여러 방법으로 셈 */
export function countsOf(text) {
  const base = letters(text);
  const lines = text.split(/\r?\n/);
  const filled = lines.filter((l) => l.trim());
  return {
    ...base,
    utf8: new TextEncoder().encode(text.replace(/\r\n/g, '\n')).length,
    words: (text.match(/\S+/g) ?? []).length,
    // 마침표 없이 끝난 줄(제목·항목)도 문장 하나로 셈
    sentences: filled.reduce((n, l) => { const ends = l.match(END)?.length ?? 0; return n + ends + (/[.!?。…]["'”’)\]]*\s*$/.test(l) ? 0 : 1); }, 0),
    lines: filled.length,
    paragraphs: text.split(/\r?\n\s*\r?\n/).filter((p) => p.trim()).length,
    sheets: base.tight ? gridOf(text).length : 0,
    seconds: Math.round(base.tight / 5.2), // 발표하듯 읽을 때 1분에 310자쯤
  };
}
export const WAYS = { all: '공백 포함', tight: '공백 제외', bytes: '바이트 (한글 2)', utf8: '바이트 (한글 3)' };
export const spoken = (seconds) => (seconds < 60 ? `${seconds}초` : `${Math.floor(seconds / 60)}분${seconds % 60 ? ` ${seconds % 60}초` : ''}`);

/** 정한 만큼에서 자를 자리 (문장이 끝나는 곳). 없으면 넘친 만큼 그대로 */
export function overAt(text, most, way = 'all') {
  let n = 0;
  let at = 0;
  for (const c of text) {
    n += way === 'tight' ? Number(!/\s/.test(c)) : way === 'bytes' ? (c.codePointAt(0) < 128 ? 1 : 2) : way === 'utf8' ? new TextEncoder().encode(c).length : 1;
    if (n > most) return at;
    at += c.length;
  }
  return -1;
}

const TAILS = /(으로부터|에서부터|이라고|에서는|에게서|으로서|으로써|이라는|에서도|까지|부터|에서|에게|으로|이나|이며|이고|라고|라는|처럼|보다|마다|조차|밖에|들이|들을|들은|들의|은|는|이|가|을|를|의|에|도|만|로|와|과|나|며|고)$/;
const DULL = new Set('그리고 그러나 하지만 그래서 또한 대한 위해 통해 있는 있다 있습니다 없는 하는 한다 합니다 했습니다 하고 것이 것을 것은 있었습니다 되는 됩니다 되었습니다 이러한 그런 이런 저는 제가 저의 때문에 같은 많은 모든 수 것 등 및 더 이 그 저 the and that with for are was this from have not you'.split(' '));
/** 되풀이한 낱말. 조사를 떼고 셈 */
export function repeated(text, most = 8) {
  const seen = new Map();
  for (const raw of text.toLowerCase().match(/[가-힣]+|[a-z][a-z'-]+/g) ?? []) {
    if (DULL.has(raw)) continue;
    const word = /[가-힣]/.test(raw) && raw.length > 2 ? raw.replace(TAILS, '') || raw : raw;
    if (word.length < 2 || DULL.has(word)) continue;
    seen.set(word, (seen.get(word) ?? 0) + 1);
  }
  return [...seen].filter(([, n]) => n > 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko')).slice(0, most);
}
