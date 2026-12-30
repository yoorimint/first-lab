// 바로 쓰는 서식: 상장, 수료증, 이름표, 주소 라벨, 안내문. 빈 한글 문서에 그려서 {{자리}}를 남김
import { blankHwp, newHwpFile } from '../../hwp/js/engine.js';

const PT = 100; // 1pt = 100 HWPUNIT
const MM = 283.465;
const LINE = (type, width, color = '#333333') => ({ type, width, color });
const EDGE = 1; // 저장할 때 표 둘레에 늘 붙는 여백(mm). 종이 여백에서 그만큼 뺌
const DOUBLE = 8; // 겹줄
const FONT = '바탕';
const PLAIN = '맑은 고딕'; // 계좌·주소처럼 붙임표(-)가 든 글은 이 글꼴이 고르게 나옴

const now = new Date();
const dayAfter = (n) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);
const monthDay = (day) => `${day.getMonth() + 1}월 ${day.getDate()}일`;

/**
 * lines: 문단들 [{ text, size, align, bold, before, after, space, gap 자간 }]. grid: 이름표처럼 같은 칸을 되풀이하는 표 { rows, cols, width, height (mm), lines }
 * list: 처음 보여 줄 예시 명단. set: 자리마다 무엇을 넣을지 — '=글' 모두 같은 글, '#no' 번호, '#today' 오늘, 없으면 같은 이름의 열. look: 자리의 모양
 * paper: 맞춰 둔 라벨 용지 (있으면 자르는 선은 처음에 끔)
 * more: 명단에 직함 열이 있으면 뒤에 붙일 자리. texts: 골라 쓰는 글 [이름, 글]
 */
export const FORMS = {
  award: {
    name: '상장', file: '상장', border: true, margin: 28,
    lines: [
      { text: '제 {{번호}} 호', size: 14, align: 'left', after: 40 },
      { text: '상   장', size: 46, align: 'center', bold: true, after: 34 },
      { text: '{{상 이름}}', size: 24, align: 'center', bold: true, after: 34 },
      { text: '{{소속}}', size: 18, align: 'right', after: 6 },
      { text: '{{이름}}', size: 24, align: 'right', bold: true, after: 44 },
      { text: '{{내용}}', size: 19, align: 'left', space: 200, after: 60 },
      { text: '{{날짜}}', size: 18, align: 'center', after: 46 },
      { text: '{{주는 곳}}', size: 26, align: 'center', bold: true },
    ],
    list: { cols: ['이름', '소속', '상 이름'], rows: [['김민수', '3학년 1반', '최우수상'], ['이서연', '3학년 2반', '우수상'], ['박지훈', '2학년 4반', '장려상']] },
    set: { 번호: '#no', 내용: '=위 사람은 교내 과학 발표 대회에서 위와 같이 우수한 성적을 거두었으므로 이에 상장을 수여합니다.', 날짜: '#today', '주는 곳': '=퍼스트중학교장' },
    look: { 이름: 'wide' },
    texts: { 내용: [
      ['대회·발표', '위 사람은 교내 과학 발표 대회에서 위와 같이 우수한 성적을 거두었으므로 이에 상장을 수여합니다.'],
      ['노래자랑·행사', '위 분은 노래자랑에서 빼어난 솜씨로 모두에게 큰 즐거움을 주셨기에 이 상장을 드립니다.'],
      ['감사·공로', '위 분은 남다른 열정과 봉사로 우리 모임의 발전에 크게 이바지하셨기에 고마운 마음을 담아 이 상을 드립니다.'],
      ['개근·성실', '위 사람은 한 해 동안 하루도 빠지지 않고 성실하게 생활하여 다른 사람의 본보기가 되었으므로 이에 상장을 수여합니다.'],
      ['우리 집 상장', '위 어린이는 스스로 정리하고 동생을 잘 돌보아 우리 가족을 기쁘게 하였으므로 이 상장을 줍니다.'],
    ] },
  },
  done: {
    name: '수료증', file: '수료증', border: true, margin: 28,
    lines: [
      { text: '제 {{번호}} 호', size: 14, align: 'left', after: 44 },
      { text: '수 료 증', size: 46, align: 'center', bold: true, after: 50 },
      { text: '성      명 : {{이름}}', size: 18, align: 'left', after: 8 },
      { text: '생년월일 : {{생년월일}}', size: 18, align: 'left', after: 8 },
      { text: '과  정  명 : {{과정}}', size: 18, align: 'left', after: 8 },
      { text: '교육기간 : {{기간}}', size: 18, align: 'left', after: 46 },
      { text: '{{내용}}', size: 19, align: 'left', space: 200, after: 60 },
      { text: '{{날짜}}', size: 18, align: 'center', after: 46 },
      { text: '{{주는 곳}}', size: 26, align: 'center', bold: true },
    ],
    list: { cols: ['이름', '생년월일', '과정'], rows: [['김민수', '1988-03-12', '엑셀 실무 과정'], ['이서연', '1992-11-05', '엑셀 실무 과정'], ['박지훈', '1985-07-28', '한글 문서 과정']] },
    set: { 번호: '#no', 기간: `=${dayAfter(-11).getFullYear()}년 ${monthDay(dayAfter(-11))} ~ ${monthDay(now)}`, 내용: '=위 사람은 위 과정을 성실히 마쳤으므로 이 증서를 드립니다.', 날짜: '#today', '주는 곳': '=퍼스트교육원장' },
  },
  tag: {
    name: '이름표', file: '이름표', margin: 15,
    grid: { rows: 4, cols: 2, width: 90, height: 55, lines: [{ text: '{{소속}}', size: 18, align: 'center', after: 8 }, { text: '{{이름}}', size: 34, align: 'center', bold: true }] },
    list: { cols: ['이름', '소속'], rows: [['김민수', '기획팀'], ['이서연', '마케팅팀'], ['박지훈', '인사팀'], ['최유진', '영업팀'], ['정하늘', '기획팀'], ['한도윤', '재무팀'], ['오세린', '개발팀'], ['윤재호', '개발팀'], ['임나래', '영업팀']] },
    look: { 이름: 'wide' },
    more: '소속',
  },
  label: {
    // 14칸 라벨 용지(99.1×38.1mm, 폼텍 3108 계열). 용지는 가운데가 2.5mm 벌어져 있어 칸을 그만큼 넓게 잡음
    name: '주소 라벨', file: '주소_라벨', margin: 3.4, top: 15.15, font: PLAIN, paper: '폼텍 3108 같은 14칸 라벨 용지(99.1×38.1mm)',
    grid: { rows: 7, cols: 2, width: 101.6, height: 38.1, size: '99.1×38.1', lines: [{ text: '{{우편번호}}', size: 12, align: 'left', after: 2 }, { text: '{{주소}}', size: 12, align: 'left', after: 4 }, { text: '{{이름}} 귀하', size: 15, align: 'left', bold: true }], inset: 6.5 },
    list: { cols: ['이름', '우편번호', '주소'], rows: [['김민수', '04524', '서울특별시 중구 세종대로 110'], ['이서연', '48058', '부산광역시 해운대구 센텀중앙로 79, 1203호'], ['박지훈', '35242', '대전광역시 서구 둔산로 100']] },
  },
  notice: {
    name: '회비 안내문', file: '회비_안내문', margin: 25, font: PLAIN,
    lines: [
      { text: '{{제목}}', size: 28, align: 'center', bold: true, after: 34 },
      { text: '{{이름}} 님께', size: 18, align: 'left', bold: true, after: 16 },
      { text: '안녕하세요. {{모임}}입니다.', size: 16, align: 'left', after: 10 },
      { text: '{{이름}} 님의 이번 회비는 {{금액}}원입니다. 아래 계좌로 {{기한}}까지 보내 주시면 감사하겠습니다.', size: 16, align: 'left', after: 24 },
      { text: '· 금액: {{금액}}원', size: 16, align: 'left', after: 6 },
      { text: '· 계좌: {{계좌}}', size: 16, align: 'left', after: 6 },
      { text: '· 기한: {{기한}}', size: 16, align: 'left', after: 40 },
      { text: '{{날짜}}', size: 16, align: 'center', after: 16 },
      { text: '{{모임}}', size: 18, align: 'center', bold: true },
    ],
    list: { cols: ['이름', '금액'], rows: [['김민수', '50000'], ['이서연', '30000'], ['박지훈', '120000']] },
    set: { 제목: `=${dayAfter(20).getFullYear()}년 회비 안내`, 모임: '=퍼스트 산악회', 기한: `=${monthDay(new Date(now.getFullYear(), now.getMonth() + 2, 0))}`, 계좌: '=은행 이름 000-0000-0000 (예금주)', 날짜: '#today' },
  },
};

/** 서식 → 한글 파일의 바이트. hasCuts: 칸마다 자르는 선 */
export async function drawForm({ lines, grid, border, margin, top = margin, font = FONT }, hasCuts, progress) {
  const all = lines ?? grid.lines;
  const doc = await blankHwp(all.map(({ text }) => text).join(''), progress);
  const call = (name, ...args) => JSON.parse(doc[name](...args.map((arg) => (arg && typeof arg === 'object' ? JSON.stringify(arg) : arg))) || '{}');
  try {
    const mm = (size) => Math.round((size - (grid ? EDGE : 0)) * MM);
    const side = mm(margin);
    call('setPageDef', 0, { ...JSON.parse(doc.getPageDef(0)), marginLeft: side, marginRight: side, marginTop: mm(top), marginBottom: grid ? 0 : side, marginHeader: 0, marginFooter: 0 });
    const fontId = doc.findOrCreateFontId(font);
    const charOf = ({ size, bold }) => ({ fontId, fontSize: size * PT, bold: Boolean(bold) });
    const paraOf = ({ align, before = 0, after = 0, space = 150 }) => ({ alignment: align, spacingBefore: before * PT * 2, spacingAfter: after * PT * 2, lineSpacing: space, lineSpacingType: 'Percent', koreanBreakUnit: 0 });
    if (lines) {
      lines.forEach((line, i) => {
        if (i) call('insertParagraph', 0, i);
        call('insertText', 0, i, 0, line.text);
        call('applyCharFormat', 0, i, 0, line.text.length, charOf(line));
        call('applyParaFormat', 0, i, paraOf(line));
      });
    } else {
      const { rows, cols, width, height, inset = 2 } = grid;
      const { paraIdx: para, controlIdx: no } = call('createTableEx', { sectionIdx: 0, paraIdx: 0, charOffset: 0, rowCount: rows, colCount: cols, treatAsChar: true });
      const one = JSON.parse(doc.getCellProperties(0, para, no, 0));
      const cells = Array.from({ length: rows * cols }, (_, i) => i);
      call('resizeTableCells', 0, para, no, cells.map((cellIdx) => ({ cellIdx, widthDelta: Math.round(width * MM) - one.width, heightDelta: Math.round(height * MM) - one.height })));
      for (const cell of cells) {
        grid.lines.forEach((line, n) => {
          if (n) call('splitParagraphInCell', 0, para, no, cell, n - 1, grid.lines[n - 1].text.length, undefined);
          call('insertTextInCell', 0, para, no, cell, n, 0, line.text);
        });
        grid.lines.forEach((line, n) => { call('applyCharFormatInCell', 0, para, no, cell, n, 0, line.text.length, charOf(line)); call('applyParaFormatInCell', 0, para, no, cell, n, paraOf(line)); });
        const edge = LINE(hasCuts ? 1 : 0, 0, '#8c8c8c');
        const pad = Math.round(inset * MM);
        call('setCellProperties', 0, para, no, cell, { verticalAlign: 1, applyInnerMargin: true, paddingLeft: pad, paddingRight: pad, paddingTop: 0, paddingBottom: 0, borderLeft: edge, borderRight: edge, borderTop: edge, borderBottom: edge });
      }
    }
    if (border) {
      const edge = LINE(DOUBLE, 7);
      call('setPageBorderFill', 0, { ...JSON.parse(doc.getPageBorderFill(0)), borderLeft: edge, borderRight: edge, borderTop: edge, borderBottom: edge });
    }
    return await newHwpFile(doc, 'hwp');
  } finally { doc.free(); }
}
