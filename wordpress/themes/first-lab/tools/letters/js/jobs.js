// 글 고치기 단추들. 새로 넣으려면 여기에 한 줄 더하면 됨 (first: 처음부터 보이는 것)
// run(글, 고른 것) → { text, count }, said(고친 수) → 알릴 말. 고친 것이 없으면 none
import { joinLines, pull, recase, replaceAll, reshape, sortLines, strip, tidy, unique, wrapLines } from './fix.js';
import { turnKeys } from './keys.js';

const pick = (name, label, options) => ({ name, type: 'radio', label, start: options[0][0], options });
export const JOBS = [
  { id: 'join', first: true, name: '끊긴 줄 잇기', tip: 'PDF·메일에서 복사한 글', run: joinLines, said: (n) => `끊긴 줄 ${n}곳을 이었어요`, none: '이을 만큼 끊긴 줄이 없어요', fields: [pick('glue', '줄이 끊긴 자리', [['auto', '알아서 (낱말이 갈라졌으면 붙임)'], ['space', '늘 띄어 쓰기'], ['none', '늘 붙여 쓰기']])] },
  { id: 'tidy', first: true, name: '빈 줄·빈칸 정리', tip: '두 칸 띄어 쓴 곳까지', run: tidy, said: (n) => `빈 줄과 빈칸 ${n}개를 지웠어요`, none: '정리할 빈칸이 없어요', fields: [pick('blank', '빈 줄', [['one', '문단 사이 한 줄은 남기기'], ['none', '모두 지우기']])] },
  { id: 'strip', first: true, name: '이모지·기호 지우기', tip: '😀 ★ ▶ 같은 것', run: strip, said: (n) => `${n}개를 지웠어요`, none: '지울 이모지나 기호가 없어요', fields: [pick('what', '무엇을 지울까요?', [['marks', '이모지와 장식 기호'], ['emoji', '이모지만'], ['all', '글자·숫자·문장부호가 아닌 것 모두']])] },
  { id: 'slips', first: true, name: '틀리기 쉬운 말', tip: '되요, 몇일, 할께' }, // app.js 에서 따로
  { id: 'replace', first: true, name: '찾아 바꾸기', tip: '한꺼번에 바꾸기', button: '모두 바꾸기', run: replaceAll, said: (n) => `${n}곳을 바꿨어요`, none: '찾는 말이 이 글에 없어요', fields: [{ name: 'find', type: 'text', label: '찾을 말 (줄 바꿈은 \\n)', start: '', need: '찾을 말을 적어 주세요' }, { name: 'put', type: 'text', label: '바꿀 말 (비우면 지워요)', start: '' }, { name: 'loose', type: 'check', label: '대문자와 소문자를 같게 보기', start: false }] },
  { id: 'keys', first: true, name: '한영 잘못 친 글', tip: 'dkssud → 안녕', run: (text) => { const out = turnKeys(text); return { text: out, count: out === text ? 0 : 1 }; }, said: () => '자판을 바꿔 다시 적었어요', none: '바꿀 글자가 없어요' },
  { id: 'shape', first: true, name: '세로 목록을 한 줄로', tip: '쉼표로 잇기, 거꾸로도', run: reshape, said: (n) => `${n}개를 이어 적었어요`, none: '이을 줄이 없어요', fields: [pick('to', '어떻게 적을까요?', [['comma', '가, 나, 다'], ['space', '가 나 다'], ['slash', '가 / 나 / 다'], ['tab', '엑셀 한 줄로 (탭)'], ['line', '한 줄에 있던 것을 세로로']])] },
  { id: 'paper', first: true, name: '원고지로 뽑기', tip: '200자 원고지 PDF' }, // app.js 에서 따로
  { id: 'unique', name: '겹친 줄 지우기', run: unique, said: (n) => `겹친 줄 ${n}개를 지웠어요`, none: '겹친 줄이 없어요' },
  { id: 'sort', name: '줄 순서 바꾸기', run: sortLines, said: (n) => `${n}줄의 순서를 바꿨어요`, none: '줄이 하나뿐이에요', fields: [pick('how', '어떤 순서로?', [['up', '가나다·숫자 순'], ['down', '거꾸로 (하파타)'], ['short', '짧은 줄부터'], ['long', '긴 줄부터'], ['flip', '지금 순서를 뒤집기'], ['mix', '아무렇게나 섞기']])] },
  { id: 'wrap', name: '줄마다 번호·따옴표 붙이기', button: '붙이기', run: wrapLines, said: (n) => `${n}줄에 붙였어요`, none: '글이 있는 줄이 없어요', fields: [pick('num', '줄머리', [['dot', '1. 2. 3.'], ['paren', '1) 2) 3)'], ['dash', '- - -'], ['no', '번호 없이']]), { name: 'before', type: 'text', label: '줄 앞에 붙일 말', start: '' }, { name: 'after', type: 'text', label: '줄 뒤에 붙일 말', start: '' }] },
  { id: 'pull', name: '전화번호·메일만 뽑기', button: '뽑기', run: pull, said: (n) => `${n}개만 남겼어요. 원래 글은 되돌리기로`, none: '찾는 것이 이 글에 없어요', fields: [pick('what', '무엇을 뽑을까요?', [['phone', '전화번호'], ['mail', '메일 주소'], ['link', '인터넷 주소'], ['number', '숫자·금액']])] },
  { id: 'case', name: '대문자·소문자·전각', run: recase, said: (n) => `${n}자를 바꿨어요`, none: '바꿀 글자가 없어요', fields: [pick('to', '어떻게 바꿀까요?', [['upper', '모두 대문자'], ['lower', '모두 소문자'], ['title', '낱말 첫 글자만 대문자'], ['half', 'ＡＢＣ → ABC'], ['nfc', 'ㅎㅏㄴ 처럼 흩어진 한글 모으기']])] },
];
