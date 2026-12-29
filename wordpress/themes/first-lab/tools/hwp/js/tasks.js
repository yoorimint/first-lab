// 할 수 있는 일 목록. 한 줄 = 단추 하나 (형식은 PDF 도구의 tasks.js 와 같음)
//   name 단추 이름, hint 첫 화면의 한 줄 설명, fields 물어볼 것, save(값, ctx) → [{name, blob}], open 화면에서 하는 일
import { pack } from '../../pdf/js/pack.js';
import { toExcel, toImages, toPdf, toWord } from './convert.js';
import { plainText } from './engine.js';

export const TASKS = {
  view: { name: '한글 파일 열어 보기', hint: '한글 프로그램 없이', open: 'view' },
  pdf: { name: 'PDF로 바꾸기', hint: '메일·접수용으로', save: async (_, { doc, name, progress }) => [{ name: `${name}.pdf`, blob: await toPdf(doc, progress) }] },
  write: { name: '빈칸에 쓰기', hint: '신청서·서식 채우기', open: 'write' },
  images: {
    name: '사진으로 바꾸기', hint: 'JPG로 카톡 보내기',
    fields: [
      { type: 'radio', name: 'format', label: '사진 종류', start: 'jpg', options: [['jpg', 'JPG (작은 용량)'], ['png', 'PNG (글자가 또렷)']] },
      { type: 'check', name: 'long', label: '모든 쪽을 세로로 길게 이어 한 장으로', start: false },
    ],
    save: async (v, { doc, name, progress }) => pack(`${name}_사진`, await toImages(doc, v, progress)),
  },
  word: { name: '워드로 바꾸기', hint: '표까지 옮겨서', save: async (_, { doc, name }) => [{ name: `${name}.docx`, blob: await toWord(doc), note: '글자와 표를 옮겼어요. 사진과 꾸밈은 빠지니 원본과 견줘 보세요' }] },
  excel: { name: '엑셀로 바꾸기', hint: '문서 속 표만', save: async (_, { doc, name }) => [{ name: `${name}.xlsx`, blob: await toExcel(doc), note: '표마다 시트 하나예요. 붙어 있는 표는 한 시트에 이어서 넣었어요' }] },
  txt: { name: '글자 복사하기', hint: '내용만 붙여 넣기', async save(_, { doc, name }) { const text = plainText(doc); if (!text) throw new Error('이 문서에는 글자가 없어요'); return [{ name: `${name}.txt`, text, blob: new Blob(['\ufeff', text], { type: 'text/plain' }), note: '한꺼번에 복사하거나, 필요한 부분만 골라서 복사하세요' }]; } },
  hwp: {
    name: '한글 파일로 받기', hint: 'HWP↔HWPX 바꾸기',
    fields: [{ type: 'radio', name: 'type', label: '어떤 한글 파일로 받을까요?', start: 'hwpx', options: [['hwpx', 'HWPX: 요즘 관공서에서 받는 새 형식'], ['hwp', 'HWP: 예전부터 쓰던 형식']] }],
    save: async ({ type }, { doc, name }) => [{ name: `${name}.${type}`, blob: new Blob([type === 'hwpx' ? doc.exportHwpx() : doc.exportHwp()], { type: 'application/octet-stream' }) }],
  },
  print: { name: '인쇄하기', open: 'print' },
};

/** 첫 화면에 크게 보이는 일 (휴대폰 한 화면에 다 보이게 8개까지) */
export const QUICK = ['view', 'pdf', 'write', 'images', 'word', 'excel', 'txt', 'hwp'];
