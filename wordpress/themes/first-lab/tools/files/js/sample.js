// 예시로 해 보기에 쓰는 가짜 파일 (이름과 날짜만 있고 속은 비슷한 글자)
const day = (y, m, d, h = 12, mi = 0) => { const at = new Date(y, m - 1, d, h, mi); return { y, m, d, h, mi, s: 0, at: at.getTime(), from: 'inside' }; };
const PHOTOS = [
  ['IMG_4021.HEIC', day(2025, 11, 2, 9, 12)], ['IMG_4021.MOV', day(2025, 11, 2, 9, 12)], ['IMG_4022.HEIC', day(2025, 11, 2, 9, 40)], ['KakaoTalk_20251115_143005.jpg', day(2025, 11, 15, 14, 30)],
  ['IMG_4107.HEIC', day(2025, 12, 24, 19, 5)], ['IMG_4108.HEIC', day(2025, 12, 24, 19, 6)], ['20251231_235810.mp4', day(2025, 12, 31, 23, 58)], ['20260101_073512.jpg', day(2026, 1, 1, 7, 35)], ['받은 사진.jpg', null],
];
const PAPERS = ['견적서 1차 (1).pdf', '견적서 1차.pdf', '회의 1.hwp', '회의 2.hwp', '회의 10.hwp', '계약서 최종.docx', '계약서 최종 - 복사본.docx'].map((name) => [name, null]);
const PEOPLE = ['1.jpg', '2.jpg', '3.jpg', '4.jpg'].map((name) => [name, null]);
const BROKEN = [['견적서 최종.pdf'.normalize('NFD'), null], ['1월 회의록.hwp'.normalize('NFD'), null], ['¿¬¶ôÃ³ ¸ñ·Ï.xlsx', null], ['plain.txt', null]];
const files = (list) => list.map(([name, date]) => { const file = new File([`예시 파일: ${name}`], name, { lastModified: date?.at ?? Date.UTC(2026, 0, 3) }); return { name, folder: '', file, date, size: file.size, time: file.lastModified }; });
export const SAMPLES = { dates: () => files(PHOTOS), rename: () => files(PHOTOS), list: () => files(PEOPLE), mend: () => files(BROKEN), table: () => files([...PAPERS, ...PHOTOS]) };
export const SAMPLE_LIST = '1.jpg\t김민준\n2.jpg\t이서연\n3.jpg\t박지호\n4.jpg\t최하은';
