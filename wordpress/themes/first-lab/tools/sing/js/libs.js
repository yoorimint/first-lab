// 노래 악보 도구가 받는 것
const at = (path) => new URL(`../${path}`, import.meta.url).href;

export async function sample() {
  const answer = await fetch(at('images/sample.m4a'));
  if (!answer.ok) throw new Error('예시를 받지 못했어요. 인터넷 연결을 보고 다시 해 주세요');
  return new File([await answer.blob()], '아리랑.m4a', { type: 'audio/mp4' });
}
