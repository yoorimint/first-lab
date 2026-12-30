// 할 일마다 보일 칸과 처음 값. 칸을 더하려면 FIELDS 에 넣고 할 일의 main·extra 에 이름을 적음
import { bytesOf, ID_SIZES } from './size.js';

const LIMITS = [['2000', '2MB 이하'], ['1000', '1MB 이하'], ['500', '500KB 이하'], ['200', '200KB 이하'], ['100', '100KB 이하'], ['own', '직접 적기']];
export const FIELDS = {
  limit: { label: '파일 하나의 용량', options: [['auto', '알아서 (화질은 거의 그대로)'], ...LIMITS] },
  idLimit: { label: '파일 용량 (접수 화면에 적힌 숫자)', options: [['auto', '정하지 않음'], ...LIMITS.slice(2)] },
  ownLimit: { label: '몇 KB 이하 (MB도 돼요)', type: 'text', placeholder: '예: 300 또는 1.5MB', when: (s) => (s.limit ?? s.idLimit) === 'own' },
  idSize: { label: '사진 규격', options: Object.entries(ID_SIZES).map(([k, v]) => [k, v.name]) },
  ownWidth: { label: '가로(px)', type: 'number', when: (s) => s.idSize === 'own', pair: true },
  ownHeight: { label: '세로(px)', type: 'number', when: (s) => s.idSize === 'own', pair: true },
  by: { label: '크기', options: [['keep', '그대로'], ['half', '절반으로'], ['width', '가로를 정하기'], ['height', '세로를 정하기'], ['long', '긴 쪽을 정하기']] },
  to: { label: '몇 픽셀', type: 'number', when: (s) => ['width', 'height', 'long'].includes(s.by) },
  type: { label: '형식', options: [['keep', '원래 형식 그대로'], ['jpg', 'JPG (어디서나 열림)'], ['png', 'PNG (투명한 그림·글자)'], ['webp', 'WebP (홈페이지용, 투명도 됨)']] },
  look: { label: '화질', options: [['92', '아주 좋게'], ['80', '좋게'], ['65', '용량을 더 작게']] },
  info: { label: '찍은 날·장소 정보도 남기기', type: 'tick', note: 'JPG에서 JPG로 바꿀 때만 남아요' },
};
export const JOBS = {
  light: { name: '용량 줄이기', main: ['limit', 'ownLimit', 'type'], extra: ['by', 'to', 'info'], start: { limit: 'auto', ownLimit: '300', type: 'keep', by: 'keep', to: 1920, look: '80', info: false } },
  id: { name: '증명사진 규격 맞추기', main: ['idSize', 'ownWidth', 'ownHeight', 'idLimit', 'ownLimit'], extra: ['type'], start: { idSize: 'p35', ownWidth: 300, ownHeight: 400, idLimit: 'auto', ownLimit: '100', type: 'jpg', look: '92' } },
  heic: { name: '아이폰 사진을 JPG로', main: ['type', 'look'], extra: ['by', 'to'], start: { type: 'jpg', look: '92', by: 'keep', to: 1920 } },
  size: { name: '크기 바꾸기', main: ['by', 'to', 'type'], extra: ['look', 'info'], start: { by: 'width', to: 1080, type: 'keep', look: '92', info: false } },
  type: { name: '형식 바꾸기', main: ['type', 'look'], extra: ['by', 'to', 'info'], start: { type: 'jpg', look: '92', by: 'keep', to: 1920, info: false } },
};

/** 고른 용량(바이트). 0 이면 정하지 않음, null 이면 적은 것을 알 수 없음 */
export function limitOf(set) {
  const pick = set.limit ?? set.idLimit ?? 'auto';
  if (pick === 'auto') return 0;
  const text = pick === 'own' ? set.ownLimit : pick;
  const bytes = bytesOf(/[a-z]/i.test(text) ? text : `${text}k`);
  return bytes >= 5000 ? bytes : null;
}
export function idSizeOf(set) {
  const fit = (n) => Math.round(Math.min(4000, Math.max(20, Number(n) || 0)));
  const { width, height } = ID_SIZES[set.idSize];
  return width ? { width, height } : { width: fit(set.ownWidth), height: fit(set.ownHeight) };
}
