// 붙여 넣을 글 짜기: 시킬 일, 길이대로 나누기. 화면 없이 계산만 (검사: tests/test_markdown_tool.mjs)

/** 시킬 일 [값, 고르는 칸의 말, AI 에게 보낼 말] */
export const ORDERS = [
  ['', '시키지 않고 문서만', ''],
  ['sum', '짧게 요약', '아래 문서를 요약해 주세요. 맨 위에 세 줄로 핵심을 적고, 그 아래에 중요한 숫자와 날짜, 조건을 목록으로 정리해 주세요.'],
  ['easy', '쉬운 말로 설명', '아래 문서를 이 분야를 모르는 사람도 알 수 있게 쉬운 말로 설명해 주세요. 어려운 낱말은 뜻을 풀어 주고, 나에게 어떤 영향이 있는지도 알려 주세요.'],
  ['ko', '우리말로 번역', '아래 문서를 자연스러운 우리말로 빠짐없이 번역해 주세요. 제목과 표의 모양은 그대로 두고, 전문 용어는 처음 나올 때 원래 말을 괄호에 적어 주세요.'],
  ['todo', '할 일과 날짜 뽑기', '아래 문서에서 해야 할 일을 모두 뽑아 표로 정리해 주세요. 열은 할 일, 누가, 언제까지, 필요한 서류, 문서에서 그렇게 적힌 곳입니다.'],
  ['check', '빠진 것·이상한 것 찾기', '아래 문서에서 서로 맞지 않는 내용, 틀린 계산, 빠진 항목, 뜻이 분명하지 않은 문장을 찾아 주세요. 찾은 것마다 어느 부분인지 그대로 옮겨 적고 어떻게 고치면 좋을지 적어 주세요.'],
  ['risk', '계약서에서 불리한 조항 찾기', '아래 계약서에서 나에게 불리하거나 조심해야 할 조항을 찾아 주세요. 조항을 그대로 옮겨 적고, 왜 조심해야 하는지와 상대에게 어떻게 고쳐 달라고 할지를 적어 주세요.'],
  ['reply', '답장 쓰기', '아래 글에 보낼 답장을 정중하게 써 주세요. 상대가 물은 것에 빠짐없이 답하고, 내가 정해야 하는 것은 빈칸으로 남겨 표시해 주세요.'],
  ['quiz', '시험 문제 만들기', '아래 문서로 공부할 수 있게 시험 문제 열 개를 만들어 주세요. 객관식과 단답형을 섞고, 정답과 풀이는 맨 끝에 따로 적어 주세요.'],
  ['own', '직접 적기', ''],
];
const HONEST = '문서에 없는 내용은 지어내지 말고 없다고 말해 주세요.';
/** labels: 문서에 든 이름표들 (예: ['전화1', '이름1']), same: 같은 사람을 가리키는 짝 [['이름3', '이름1']] */
const aboutLabels = (labels, same) => `${labels.slice(0, 2).map((one) => `[${one}]`).join(', ')}처럼 대괄호로 적힌 말은 개인정보를 가린 이름표이니 바꾸지 말고 그대로 써 주세요.${same.length ? ` 같은 사람: ${same.map(([call, name]) => `[${name}] = [${call}]`).join(', ')}.` : ''}`;
const ended = (text) => (!text || /[.!?。…]$/.test(text) ? text : `${text}.`);
/** 맨 앞에 붙일 말 */
export function orderText({ order, own = '', labels = [], same = [] }) {
  const say = order === 'own' ? ended(own.trim()) : ORDERS.find(([key]) => key === order)?.[2] ?? '';
  return [say && (order === 'own' ? say : `${say} ${HONEST}`), labels.length > 0 && aboutLabels(labels, same)].filter(Boolean).join('\n');
}

/** 표가 끊기면 다음 묶음에도 제목 줄을 다시 붙임 */
const RULE = /^\|(?: --- \|)+$/;
/** 글 → size 글자 안쪽의 묶음들. 제목 앞 → 빈 줄 → 줄 → 문장의 차례로 끊을 곳을 고름 */
export function split(text, size) {
  const out = [];
  let rest = text;
  while (rest.length > size) {
    const head = rest.slice(0, size);
    const least = size * 0.5;
    const cut = [...head.matchAll(/\n(?=#{1,6} )/g)].at(-1)?.index;
    const spots = [cut, head.lastIndexOf('\n\n'), head.lastIndexOf('\n'), head.search(/[.!?。]\s[^.!?。]*$/) + 1, head.lastIndexOf(' ')];
    const at = spots.find((spot) => spot > least) ?? size;
    const part = rest.slice(0, at).trimEnd();
    out.push(part);
    rest = rest.slice(at).replace(/^\s+/, '');
    const lines = part.split('\n');
    const rule = lines.findLastIndex((line) => RULE.test(line));
    if (rule > 0 && rest.startsWith('| ') && lines.slice(rule).every((line) => line.startsWith('|'))) {
      const title = `${lines[rule - 1]}\n${lines[rule]}\n`;
      if (title.length < size * 0.3) rest = title + rest;
    }
  }
  if (rest.trim()) out.push(rest);
  return out;
}
/** 복사할 글 [{ lead: 맨 앞에 붙는 말, body: 문서 }]. 하나면 시킬 일 + 문서, 여럿이면 다 보낼 때까지 기다리게 하고 마지막에 시킴 */
export function toParts(text, { size = 0, ...order }) {
  const say = orderText(order);
  const parts = size ? split(text, size) : [text];
  if (parts.length === 1) return [{ lead: say, body: text }];
  return parts.map((part, i) => {
    const last = i === parts.length - 1;
    const lead = last ? `문서의 마지막 부분입니다 (${i + 1}/${parts.length}).${say ? ` 이제 모두 이어서 읽고 답해 주세요.\n${say}` : ''}` : `긴 문서를 ${parts.length}번에 나눠 보냅니다 (${i + 1}/${parts.length}). 마지막까지 받기 전에는 '네'라고만 답해 주세요.`;
    return { lead, body: part };
  });
}
export const joined = ({ lead, body }) => (lead ? `${lead}\n\n---\n\n${body}` : body);
/** 붙여 넣을 글들 */
export const toPaste = (...all) => toParts(...all).map(joined);
