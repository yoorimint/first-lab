// 쓴 글자는 이 기기에만 저장. 서버로 보내지 않음
const KEY = 'handfont:v1';

export function load() {
  try { const got = JSON.parse(localStorage.getItem(KEY)); return got && typeof got.letters === 'object' ? got : null; } catch { return null; }
}
/** 저장되면 true */
export function save(work) {
  try { localStorage.setItem(KEY, JSON.stringify(work)); return true; } catch { return false; }
}
