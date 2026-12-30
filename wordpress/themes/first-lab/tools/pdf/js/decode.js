// 글자 파일의 부호 알아내기 (번역·자막 도구가 같이 씀)
/** 부호마다 그 나라 글에 꼭 나오는 글자. 많이 나오는 쪽이 맞는 부호 */
const TELLS = { 'euc-kr': /[이다는은을를에의가고하지도한로서]/g, shift_jis: /[のにはをがでとてしたますいる]/g, gb18030: /[的是不了在有我他这中大来上国个到说们为子和你地出也时]/g, big5: /[的是不了在有我他這中大來上國個到說們為子和你地出也時]/g };
/** 옛 부호로 저장한 한국·일본·중국·서양 글도 읽음. 글이 아니면 null */
export function decode(bytes) {
  const say = (kind, options) => new TextDecoder(kind, options).decode(bytes);
  const text = (() => {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return say('utf-16le');
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return say('utf-16be');
    try { return say('utf-8', { fatal: true }); } catch { /* 옛 부호 */ }
    const words = say('latin1').replace(/<!--[^]*?-->|<[^>]*>|&\w+;|[\0-;=-@]+/g, ''); // 꾸밈 표시와 숫자는 빼고 셈 (SMI 자막은 표시가 글보다 많음)
    if ((words.match(/[\x80-\u{10ffff}]/gu)?.length ?? 0) < words.length * 0.1) return say('windows-1252');
    const score = (one) => (one.match(/\ufffd/g)?.length ?? 0) * -5;
    return Object.entries(TELLS).map(([kind, tell]) => { const one = say(kind); return { one, points: score(one) + (one.match(tell)?.length ?? 0) }; }).reduce((a, b) => (b.points > a.points ? b : a)).one;
  })();
  return /[\0-\x08\x0e-\x1f]/.test(text) ? null : text;
}
