// 색과 틀. 새 디자인은 여기에 한 줄 더하면 됨
// frame: rule 제목 아래 가는 줄 · side 왼쪽 색 기둥 · band 제목이 색 띠 위
export const [WIDE, TALL] = [960, 540]; // 16:9, 파워포인트 기본 (단위 pt)
export const THEMES = {
  blue: { name: '파랑', frame: 'band', bg: '#ffffff', ink: '#1b2333', soft: '#5a6577', main: '#1d4fb8', on: '#ffffff', tint: '#eaf0fb', second: '#e2862a', cover: '#1d4fb8', coverInk: '#ffffff' },
  report: { name: '보고서', frame: 'rule', bg: '#ffffff', ink: '#17191e', soft: '#5d636e', main: '#2c3e50', on: '#ffffff', tint: '#eff1f3', second: '#b4472e', cover: '#ffffff', coverInk: '#17191e' },
  green: { name: '초록', frame: 'side', bg: '#ffffff', ink: '#1c2a22', soft: '#5b6a61', main: '#1f7a4d', on: '#ffffff', tint: '#e8f3ed', second: '#d98a1f', cover: '#1f7a4d', coverInk: '#ffffff' },
  dark: { name: '어두운 화면', frame: 'rule', bg: '#16191f', ink: '#f4f5f7', soft: '#a9b0bd', main: '#f2b33d', on: '#16191f', tint: '#262b35', second: '#6fb1f0', cover: '#16191f', coverInk: '#f4f5f7' },
  coral: { name: '산호', frame: 'side', bg: '#fffaf7', ink: '#2e2422', soft: '#75635f', main: '#d5503f', on: '#ffffff', tint: '#fbe9e4', second: '#2d7f8c', cover: '#d5503f', coverInk: '#ffffff' },
  school: { name: '칠판', frame: 'rule', bg: '#234a3b', ink: '#fbfaf2', soft: '#c4d3c8', main: '#ffd95e', on: '#234a3b', tint: '#2f5b49', second: '#ff9f80', cover: '#234a3b', coverInk: '#fbfaf2' },
  violet: { name: '보라', frame: 'band', bg: '#ffffff', ink: '#241f35', soft: '#655f78', main: '#5b3fa6', on: '#ffffff', tint: '#efebf9', second: '#dd6b8a', cover: '#5b3fa6', coverInk: '#ffffff' },
  sand: { name: '종이', frame: 'rule', bg: '#f6f1e7', ink: '#2f2a22', soft: '#6e6557', main: '#8a4b1f', on: '#ffffff', tint: '#ebe2d2', second: '#6b8f78', cover: '#8a4b1f', coverInk: '#ffffff' },
};
export const SERIES = (t) => [t.main, t.second, t.soft, '#3aa0a8', '#9a6fc4'];
