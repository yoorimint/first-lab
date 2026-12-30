// 단어를 소리 내어 읽기 (기기에 든 목소리). 글자를 보고 말을 고름
const SCRIPTS = [['ja', /[\u3041-\u30ff]/], ['ko', /[가-힣]/], ['en', /[A-Za-z]{2,}/]];
const talker = globalThis.speechSynthesis;
const langOf = (text) => SCRIPTS.find(([, has]) => has.test(text))?.[0];
const voices = () => talker?.getVoices() ?? [];
talker?.addEventListener?.('voiceschanged', () => {}); // 크롬은 이 신호를 듣는 곳이 있어야 목소리를 미리 준비함

/** 외국어만 읽음. 한글 뜻까지 읽으면 답을 말해 버림 */
export function canSpeak(text) {
  const lang = langOf(text);
  if (!talker || !lang || lang === 'ko') return false;
  const all = voices();
  return !all.length || all.some((v) => v.lang.toLowerCase().startsWith(lang)); // 아직 준비 전이면 되는 것으로 봄
}
export function speak(text) {
  if (!talker) return;
  const lang = langOf(text);
  const said = new SpeechSynthesisUtterance(text.replace(/\([^)]*\)/g, ' '));
  said.lang = { ja: 'ja-JP', en: 'en-US', ko: 'ko-KR' }[lang];
  said.voice = voices().find((v) => v.lang.replace('_', '-') === said.lang) ?? voices().find((v) => v.lang.toLowerCase().startsWith(lang)) ?? null;
  said.rate = 0.9;
  talker.cancel();
  talker.speak(said);
}
export const hush = () => talker?.cancel();
