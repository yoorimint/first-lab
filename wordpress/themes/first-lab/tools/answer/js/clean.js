// AI 답에서 문서에 안 어울리는 것을 걷어 냄: 인사말과 맺음말, 그림 글자, 가로줄, 출처 표시. 화면 없이 계산만 (검사: tests/test_answer_tool.mjs)
import { textOf } from './parse.js';

const OPENER = /^(?:네|넵|물론|좋아요|좋습니다|알겠습니다|아래는|아래와 같이|다음은|다음과 같이|요청하신|말씀하신|제공해 주신|주신|안녕하세요|훌륭한|Sure|Certainly|Of course|Here(?:'s| is))/i;
const OPENED = /(?:드리겠습니다|드릴게요|드렸습니다|드렸어요|해 ?보겠습니다|해 ?볼게요|정리했습니다|정리했어요|작성했습니다|작성했어요|입니다|이에요|예요|below|draft)[.!:~]*$/i;
const CLOSER = /^(?:원하시면|원하신다면|원하면|필요하시면|필요하시다면|필요하면|혹시|추가로|더 (?:궁금|필요|자세)|궁금한|도움이 (?:되|필요)|이 (?:내용|초안|문서)(?:을|를)? (?:바탕|더|기반)|다음 (?:중|단계)|수정이 필요|어떤 (?:부분|방향)|Let me know|If you(?:'d| would| want)|Would you)/i;
const CLOSED = /(?:드릴게요|드리겠습니다|드릴까요|할까요|될까요|볼까요|주세요|신가요|은가요|나요|말씀해|알려 ?주|바랍니다|좋겠습니다|있습니다|있어요|수도 있어요|further|like)[^.!?]{0,12}[.!?~]*$/i;
const PICTURE = /\p{Extended_Pictographic}(?:\ufe0f|\u200d\p{Extended_Pictographic}|[\u{1f3fb}-\u{1f3ff}])*|[\u{1f1e6}-\u{1f1ff}]{2}|\d\ufe0f?\u20e3|\ufe0f/gu;
const KEEP = /^[©®™ℹ↔-↪☎☐☑☞♀♂♠♣♥♦]/u; // 문서에도 쓰는 글자
const MARKS = { '✅': '○', '☑️': '☑', '✔️': '○', '✔': '○', '⭕': '○', '❌': '×', '✖️': '×', '✖': '×', '❎': '×', '➡️': '→', '➡': '→', '⬅️': '←', '⬆️': '↑', '⬇️': '↓', '⚠️': '※', '⚠': '※', '📌': '※', '⭐': '★' };
const CITE = /【[^】]{0,40}†[^】]{0,60}】|\ue200[^\ue201]*\ue201|[\ue000-\uf8ff]+|:contentReference\[[^\]]*\]\{[^}]*\}|\[(?:cite_start|cite(?:: ?[\d, ]+)?)\]/g;

/** 그림 글자를 뺌. cell: 표의 칸에 그림 글자만 있으면 뜻이 있는 것이라 문서 기호로 바꿈 */
export function noPicture(text, cell = false) {
  return text.replace(PICTURE, (one, at) => {
    if (KEEP.test(one) && !MARKS[one]) return one;
    const digit = /^(\d)\ufe0f?\u20e3$/.exec(one); // '1️⃣ 신청' → '1. 신청'
    if (digit) return `${digit[1]}.`;
    if (cell || /^[➡⬅⬆⬇]/u.test(one)) return MARKS[one] ?? '';
    return at === 0 && MARKS[one] === '※' ? '※' : '';
  });
}
const wordy = (runs) => textOf(runs).replace(PICTURE, '').trim();
const SERVED = /(?:정리|작성|구성|요약|비교|준비|번역|다듬|만들|바꿔|바꾸|짜|써|적)[가-힣]{0,3} ?(?:봤|보았|드렸|드립|드릴|드리겠)[가-힣]*[.!~]*$/; // '회의록 양식에 맞춰 정리해 드립니다'
const OFFER = /^(?:Let me know|Would you like|Feel free)|(?:알려|말씀해|골라|공유해|보내) ?주시?면.*(?:더|맞춤|맞게|맞춰|다듬|바꿔|수정|반영|짜|만들).*(?:드릴게요|드리겠습니다|드릴 수 있|드려요)[^.!?]*[.!~]*$/;
/** 인사말·맺음말인 토막의 번호들 */
export function chatter(blocks) {
  const found = [];
  const first = blocks.findIndex(({ type }) => type !== 'rule');
  if (blocks[first]?.type === 'para' && blocks.length - first > 1) {
    const text = wordy(blocks[first].runs);
    if (text.length < 160 && ((OPENER.test(text) && OPENED.test(text)) || SERVED.test(text))) found.push(first);
  }
  for (let i = blocks.length - 1; i > first + 1; i -= 1) {
    if (blocks[i].type === 'rule') continue;
    const text = blocks[i].type === 'para' ? wordy(blocks[i].runs) : '';
    if (text && text.length < 260 && ((CLOSER.test(text) && CLOSED.test(text)) || OFFER.test(text))) found.push(i);
    else if (blocks[i].type === 'item' && found.length < 9) { // '원하시면' 뒤의 고를 것들
      let k = i;
      while (blocks[k]?.type === 'item') k -= 1;
      const lead = blocks[k]?.type === 'para' ? wordy(blocks[k].runs) : '';
      if (CLOSER.test(lead) && /[:：]$|(?:주세요|드릴게요|드리겠습니다|까요)[.?!]?$/.test(lead)) { for (let n = k; n <= i; n += 1) found.push(n); i = k; } else break;
    } else break;
  }
  return found.sort((a, b) => a - b);
}
const plainLink = (href) => href.replace(/[?&]utm_source=[^&#]*/g, '').replace(/\?$/, '');
/** 인사말에 든 문서의 이름: '좋아요! 부산 여행 일정을 짜봤어요' → '부산 여행 일정' */
export function topicOf(text) {
  let rest = text.trim();
  for (let before = ''; before !== rest;) { before = rest; rest = rest.replace(/^(?:네|넵|물론(?:이죠|입니다)?|좋아요|좋습니다|알겠습니다|안녕하세요)[,.!~]+\s*|^(?:아래는|다음은|요청하신|말씀하신|부탁하신|제공해 주신|주신)\s+|^.*(?:바탕으로|토대로|참고하여|참고해)\s+/, ''); }
  const [, name] = /^(\S+) (?:양식|형식)에 맞/.exec(rest) ?? /^([^.!?]{2,30}?)[을를] (?:[^.!?]{0,12} )?(?:짜|작성|정리|만들|준비|구성|요약|써|번역)/.exec(rest) ?? [];
  return name && !/(?:내용|자료|정보|요청|표|답변|답|글|것|말씀|코드|질문|이|그)$/.test(name) ? name : '';
}
/** 글에 든 이모티콘들 */
export const pictures = (text) => (text.match(PICTURE) ?? []).filter((one) => one !== '\ufe0f' && !(KEEP.test(one) && !MARKS[one]));
/** how: { chat 인사말 지우기, picture 그림 글자 지우기, link 주소 남기기 } → { blocks, cut: 지운 인사말들, links: 이름만 남긴 주소들 [{ href, text }], topic: 인사말에 든 문서 이름 } */
export function tidy(blocks, { chat = true, picture = true, link = false } = {}) {
  const gone = new Set(chat ? chatter(blocks) : []);
  const cut = [...gone].map((i) => wordy(blocks[i].runs));
  const links = new Map(); // 이름만 남긴 주소들
  const clean = (runs, cell, head) => {
    if (!link) for (const { href, text } of runs) if (/^https?:/.test(href) && !text.includes(plainLink(href))) links.set(plainLink(href), text);
    const said = runs.map((run) => (run.text === undefined ? run : { ...run, text: (picture ? noPicture(run.text.replace(CITE, ''), cell).replace(head ? /^※ ?/ : '', '') : run.text.replace(CITE, '')) }));
    const out = said.flatMap((run, i) => {
      const { href, ...rest } = run;
      const isHeld = /\($/.test(said[i - 1]?.text ?? '') && /^\)/.test(said[i + 1]?.text ?? ''); // '(환경부)'는 '(환경부, 주소)'로
      return link && href && /^https?:/.test(href) && !run.text.includes(plainLink(href)) ? [rest, { text: isHeld ? `, ${plainLink(href)}` : ` (${plainLink(href)})` }] : [rest];
    });
    out.forEach((run, i) => { if (run.text !== undefined) run.text = run.text.replace(/ {2,}/g, ' ').replace(/ *\n */g, '\n'); if (i && out[i - 1].text?.endsWith(' ') && run.text?.startsWith(' ')) run.text = run.text.trimStart(); });
    const [first, last] = [out.find((run) => run.text !== ''), out.at(-1)];
    if (first?.text) first.text = first.text.trimStart();
    if (last?.text) last.text = last.text.trimEnd();
    return out.filter((run) => run.text !== '');
  };
  const kept = blocks.filter((block, i) => !gone.has(i) && block.type !== 'rule')
    .map((block) => (block.type === 'table' ? { ...block, rows: block.rows.map((row) => row.map((runs) => clean(runs, true))) } : block.runs ? { ...block, runs: clean(block.runs, false, block.type === 'head') } : block))
    .filter((block) => !block.runs || textOf(block.runs).trim());
  const first = blocks.findIndex(({ type }) => type !== 'rule');
  return { blocks: kept, cut, links: [...links].map(([href, text]) => ({ href, text })), topic: gone.has(first) ? topicOf(wordy(blocks[first].runs)) : '' };
}
