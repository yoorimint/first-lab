// 하는 일마다 새 이름을 정하는 법. 화면은 app.js, 이름 계산은 names.js
import { mend } from './hangul.js';
import { byDate, byList, DAYS, FOLDERS, LOOKS, nfc, ORDERS, parts, rename, TRIMS } from './names.js';
import { isMedia } from './when.js';

const pick = (table) => Object.entries(table).map(([key, [name]]) => [key, name]);
export const orders = pick(ORDERS);

/** 이름 바꾸는 방법. fields: [이름, 보이는 말, 종류(글·수·고르기), 처음 값, 도움말] */
export const STEPS = {
  number: { name: '새 이름과 번호로', fields: [['word', '새 이름', 'text', '', '예: 제주여행'], ['look', '번호 모양', 'select', '_01', pick(LOOKS)], ['from', '시작 번호', 'number', '1']], idle: (s) => !s.word.trim() },
  taken: { name: '찍은 날과 번호로 (2026-01-03_001)', fields: [['shape', '날짜 모양', 'select', 'dash', pick(DAYS)], ['look', '번호 모양', 'select', '_001', pick(LOOKS)]] },
  swap: { name: '글자 찾아 바꾸기', fields: [['find', '찾을 글자', 'text', '', '예: 최종'], ['put', '바꿀 글자 (비우면 지워요)', 'text', '', '']], idle: (s) => !s.find },
  add: { name: '앞이나 뒤에 붙이기', fields: [['front', '앞에', 'text', '', '예: 2026_'], ['back', '뒤에', 'text', '', '예: _제출용']], idle: (s) => !s.front && !s.back },
  day: { name: '날짜 붙이기', fields: [['what', '어느 날짜', 'select', 'taken', [['taken', '찍은 날 (사진·영상)'], ['edit', '마지막으로 고친 날']]], ['shape', '날짜 모양', 'select', 'dash', pick(DAYS)], ['where', '자리', 'select', 'front', [['front', '이름 앞에'], ['back', '이름 뒤에'], ['only', '날짜만 남기기']]]] },
  pad: { name: '번호 자릿수 맞추기 (1 → 01)', fields: [['digits', '자릿수', 'select', '0', [['0', '가장 긴 번호에 맞춰'], ['2', '두 자리'], ['3', '세 자리'], ['4', '네 자리']]]] },
  trim: { name: '필요 없는 글자 지우기', fields: [['what', '무엇을', 'select', 'copy', pick(TRIMS)]] },
};
export const newStep = (kind) => ({ kind, ...Object.fromEntries(STEPS[kind].fields.map(([name, , , start]) => [name, start])) });
export const stepKinds = Object.entries(STEPS).map(([key, { name }]) => [key, name]);

const num = (n) => n.toLocaleString('ko-KR');
export const JOBS = {
  dates: {
    name: '사진을 날짜별로 나누기', how: '찍은 날을 읽어 달마다 폴더를 만들고 사진과 영상을 나눠 넣어요.', needsDate: true, go: '날짜별로 나누기',
    start: () => ({ folder: 'month', shape: '', loose: false, twice: false }),
    folders: Object.entries(FOLDERS).map(([key, [name]]) => [key, name]),
    shapes: [['', '그대로 두기'], ...pick(DAYS).map(([key, name]) => [key, `앞에 날짜 붙이기 (${name})`])],
    use: (item) => isMedia(item.name),
    plan: (items, set) => ({ list: byDate([...items].sort(ORDERS.date[1]), set) }),
    say: (plan, { skipped }) => `사진과 영상 ${num(plan.length)}개를 폴더 ${num(new Set(plan.map((p) => p.folder)).size)}개로${skipped ? ` (사진이 아닌 ${num(skipped)}개는 그대로)` : ''}`,
  },
  rename: {
    name: '이름 한꺼번에 바꾸기', how: '번호와 날짜를 붙이거나, 이름 속 글자를 한꺼번에 바꿔요.', needsDate: true, go: '이름 바꾸기',
    /** 사진이 많으면 번호는 찍은 순서대로 */
    start: (items) => { const photos = items.filter((item) => isMedia(item.name)).length > items.length / 2; return { order: photos ? 'date' : 'name', steps: [newStep(photos ? 'number' : 'swap')] }; },
    plan: (items, { order, steps }) => ({ list: rename([...items].sort(ORDERS[order][1]), steps) }),
  },
  list: {
    name: '엑셀 목록대로 바꾸기', how: '엑셀에 적어 둔 이름을 붙여 넣으면 그대로 바꿔요.', go: '이름 바꾸기',
    start: () => ({ order: 'name', text: '' }),
    plan: (items, { order, text }) => { const sorted = [...items].sort(ORDERS[order][1]); return byList(sorted, text); },
  },
  mend: {
    name: '깨진 한글 이름 고치기', how: '맥에서 받아 ㅎㅏㄴㄱㅡㄹ로 흩어지거나, 압축을 풀다 깨진 이름을 되돌려요. 압축 파일(ZIP)을 넣어도 돼요.', go: '이름 고치기',
    start: () => ({}),
    plan: (items) => ({ list: items.map((item) => { const [stem, ext] = parts(mend(item.name)); return { item, stem, ext, folder: item.folder.split('/').map(mend).join('/') }; }) }),
    say: (plan) => { const n = plan.filter((p) => p.changed).length; return n ? `깨진 이름 ${num(n)}개를 고칠 수 있어요` : '깨진 이름이 없어요'; },
  },
  table: {
    name: '파일 목록을 엑셀로', how: '폴더 안 파일의 이름, 크기, 날짜를 표로 뽑아요.', go: '엑셀로 저장하기', needsDate: true, readOnly: true,
    start: () => ({ order: 'name' }),
    plan: (items, { order }) => ({ list: [...items].sort(ORDERS[order][1]).map((item) => { const [stem, ext] = parts(item.name); return { item, stem: nfc(stem), ext, folder: item.folder }; }) }),
    say: (plan) => `파일 ${num(plan.length)}개`,
  },
};
/** 규칙이 아직 비어 있어 바뀌는 것이 없는지 */
export const isIdle = (job, set) => (job === 'list' ? !set.text.trim() : job === 'rename' ? set.steps.every((s) => STEPS[s.kind].idle?.(s)) : false);
