// 이 기기는 무엇인가 → 상대 화면에 보일 이름과, 먼저 보여 줄 첫 화면
export function deviceOf({ userAgent = '', maxTouchPoints = 0 } = navigator) {
  if (/iPhone/.test(userAgent)) return { name: '아이폰', hand: true, apple: true };
  if (/iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return { name: '아이패드', hand: true, apple: true };
  if (/Android/.test(userAgent)) return { name: /Mobile/.test(userAgent) ? (/SM-|SAMSUNG/i.test(userAgent) ? '갤럭시' : '휴대폰') : '태블릿', hand: true, apple: false };
  return { name: /Windows/.test(userAgent) ? '윈도우 컴퓨터' : /Macintosh/.test(userAgent) ? '맥' : '컴퓨터', hand: false, apple: false };
}
/** '컴퓨터와', '아이폰과' */
export const withName = (name) => { const last = name.charCodeAt(name.length - 1) - 0xac00; return `${name}${last >= 0 && last < 11172 && last % 28 ? '과' : '와'}`; };

/** 남은 시간을 사람 말로 */
export const leftOf = (bytes, speed) => { const s = speed > 0 ? bytes / speed : Infinity; return !Number.isFinite(s) ? '' : s < 60 ? `${Math.max(1, Math.round(s))}초 남음` : `${Math.round(s / 60)}분 남음`; };

/** 글 속의 첫 인터넷 주소 (http 만). 없으면 null */
export function linkIn(text) {
  const [word] = text.match(/(https?:\/\/|www\.)[^\s<>"']+/i) ?? [];
  if (!word) return null;
  try { return new URL(/^www/i.test(word) ? `https:${'//'}${word}` : word).href; } catch { return null; }
}
/** 여섯 자리 번호만 남김 */
export const digitsOf = (text) => text.replace(/\D/g, '').slice(0, 6);
