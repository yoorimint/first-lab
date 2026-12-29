// 낱말 → 화면의 줄 → 문단·자막. 줄: { from, to, text, words }. 글을 고치면 words 는 버리고 글자 수로 시간을 나눔
import { tidyNumbers } from './numbers.js';

const PAUSE = 0.7; // 이만큼 쉬면 다음 줄
const BREATH = 0.3;
const LONG = 60; // 줄이 이보다 길면 쉼표나 숨 쉰 곳에서 나눔
const LIMIT = 95;
const PARAGRAPH = 2; // 이만큼 쉬면 한 줄 비움

const textOf = (words) => words.map((w) => w.text).join(' ').replace(/ ([.,?!])/g, '$1').trim();

// 혼자 설 수 없는 조사·어미가 떨어져 나오면 앞말에 붙임: '원 에서' → '원에서'
const TAILS = /^(은|는|을|를|의|에|에서|에게|까지|부터|으로|습니다|입니다|이에요|예요|에요)[.,?!]*$/;
// 모델이 둘레를 '사이트 를 치 면' 처럼 떼어 적었을 때만 더 붙이는 것 (평소에는 다른 뜻일 수 있음)
const BROKEN_TAILS = /^(가|도|로|와|과|인|만|들이|들은|씩|면|겠|요|로서|로써|으로써|으로서|라고|이라고|라는|이라는|처럼|보다|적|적인|적으로|는데|는데요|ㄴ데)[.,?!]*$/;
// 낱말의 앞머리만 떨어져 나온 것을 뒷말에 붙임: '페 지를', '고 객', '하 셔야'. 혼자 쓰는 한 글자 말은 그대로 둠
const ALONE = /^[팁끌께는를에가그걔걍겸겜고곤군그깨껏꺼끔나네너넣니더된될됨돼둔들떠떤또뜬만맞뭘매먹받본볼뵐빼새새쉬써쓰쓸씩아안야언예와왔울웬은을의이인있잡져졌좋줄줘쟤찍쳐추켜커큼타타탄틈펴한할했혼가각간갈값강개걔거건걸것게겨곧곳과국굴글금기길김꼭꽃꽤꿈끝나난날남낮내너넌네넷년논놀누눈늘늦다단달닭담답당대댁더덜덤덧데도독돈돌동두둘뒤들등따딱딸땅때또똑뜻막만말맛매맨먼면명몇모목몫몸못무문물뭐및밑바박밖반밤밥방밭배백번벌별병본볼봄봐부분불비빛빨빵뼈뿔사산살상새색생서석선설섬성세셋소속손솔솜송쇠수술숨숲쉰쉽시식신실십싹싼쌀쌍쏙쓴씨안알암앞애약양얘어억언얼엄없여역열옆예옛오온올옷와왕왜외요욕용우움원월위윗유육은음이인일임입잎자작잔잘잠장재저적전절점젖정제젤조좀종좌죄주죽준줄중쥐즉지직진질집짝짠짧쪽쭉차착참창채책처척천철첫청초총최추축춤층치칠침칸컵코콩크큰키타탑탕태털톤통투틀팀파판팔패퍽편평폭표푹품풀피핀필하학한할함합항해행향허헌혀현형호혹홀화확활회획효후흙흰힘]$/;
const HEADLESS = /^(셔야|셔서|셨|겠|시겠|십시오|었|았)/; // 말의 앞이 될 수 없는 것
const isTorn = (last, word) => word.from - last.to < 0.2 && /[가-힣]$/.test(last.text) && /^[가-힣]/.test(word.text) && (HEADLESS.test(word.text) || (/^[가-힣]$/.test(last.text) && !ALONE.test(last.text)));
const NEAR = 3; // 앞뒤 세 낱말씩 보고 정함
const isBroken = (words, i) => { const some = words.slice(Math.max(0, i - NEAR), i + NEAR + 1); return some.length > NEAR && some.reduce((n, { text }) => n + text.length, 0) / some.length < 2.4; };
function attach(words) {
  return words.reduce((out, word, i) => {
    const last = out.at(-1);
    if (last && (isTorn(last, word) || TAILS.test(word.text) || (BROKEN_TAILS.test(word.text) && isBroken(words, i))) && /[가-힣0-9%]$/.test(last.text) && word.from - last.to < 0.5) out[out.length - 1] = { ...last, text: last.text + (last.text.endsWith('겠') ? word.text.replace(/^겠/, '') : word.text), to: word.to, sure: Math.min(last.sure ?? 1, word.sure ?? 1) };
    else out.push(word);
    return out;
  }, []);
}

/** 문장이 끝나고 다음 말이 바로 붙은 것을 나눔: '있잖아요이번' → '있잖아요. 이번' */
const STUCK = /^(.*(?:까요|나요|잖아요|세요|네요|데요|어요|아요|예요|에요|니다|[습합입됩옵갑줍봅십]니까))((?!라고|라는|라며|라면|하고|만은|만요)[가-힣]{2,}.*|네|예)$/;
const split = (words) => words.flatMap((word) => {
  const [, done, next] = word.text.match(STUCK) ?? [];
  if (!done) return [word];
  const at = word.from + ((word.to - word.from) * done.length) / word.text.length;
  return [{ ...word, text: `${done}${/[까나]요$|니까$/.test(done) ? '?' : '.'}`, to: at }, { ...word, text: next, from: at }];
});

/** 문장이 끝난 말 뒤에 숨을 쉬었으면 마침표를 찍음 (모델이 자주 빼먹음). '니다' 는 숨을 안 쉬어도 거의 언제나 문장 끝 */
const ENDING = /(니다|세요|네요|데요|어요|아요|해요|예요|에요|까요|나요|거죠|하죠|군요|[습합입됩옵갑줍봅십]니까)$/;
const QUOTED = /^(라고|라는|라며|하고|만|마는|고)/;
const isPolite = (text) => /[가-힣]니다$/.test(text) && (text.charCodeAt(text.length - 3) - 0xac00) % 28 === 17; // '니다' 앞이 ㅂ받침: 합니다 ('다니다' 는 아님)
const isEnd = (word, next) => ENDING.test(word.text) && (!next || next.from - word.to >= BREATH || (isPolite(word.text) && !QUOTED.test(next.text)));
function punctuate(words) {
  return words.map((word, i) => {
    if (/니다\?$/.test(word.text)) return { ...word, text: word.text.replace(/\?$/, '.') };
    return isEnd(word, words[i + 1]) ? { ...word, text: `${word.text}${/[까나]요$|니까$/.test(word.text) ? '?' : '.'}` } : word;
  });
}

/** 쉬어 가며 부른 전화번호: '010.' '2345.' '6789' 가 줄마다 흩어지지 않게 마침표를 뺌 */
const joinDigits = (word, i, words) => { const next = words[i + 1]; return next && /\d[.,]$/.test(word.text) && /^\d{3,}/.test(next.text) && next.from - word.to < 1.5 ? { ...word, text: word.text.slice(0, -1), to: Math.max(word.to, next.from - 0.05) } : word; };

/** 한 토막의 낱말 → 줄들 */
export function toLines(heard) {
  const words = punctuate(tidyNumbers(attach(split(heard)).map(joinDigits)));
  const lines = [];
  let now = [];
  const flush = () => { const text = textOf(now); if (/[가-힣a-zA-Z0-9]/.test(text)) lines.push({ from: now[0].from, to: now.at(-1).to, text, words: now }); now = []; };
  words.forEach((word, i) => {
    now.push(word);
    const next = words[i + 1];
    if (!next) return;
    const rest = next.from - word.to;
    const size = textOf(now).length;
    if (/[.?!]$/.test(word.text) || rest >= PAUSE || (size >= LONG && (/,$/.test(word.text) || rest >= 0.3)) || size >= LIMIT) flush();
  });
  if (now.length) flush();
  return lines;
}

/** 줄들 → 저장·복사할 글. 화면처럼 한 줄씩 */
export function toText(lines, { times = false } = {}) {
  if (times) return lines.map((line) => `[${clock(line.from)}] ${line.text}`).join('\n');
  return lines.reduce((out, line, i) => out + (i ? (line.from - lines[i - 1].to >= PARAGRAPH ? '\n\n' : '\n') : '') + line.text, '');
}

/** 65.2 → '1:05', 3700 → '1:01:40' */
export function clock(seconds) {
  const s = Math.floor(seconds + 0.001);
  const two = (n) => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}

/** 고친 글에 시간을 나눠 줌: 글자 수대로 */
function timed({ from, to, text, words }) {
  if (words && textOf(words) === text) return words;
  const bits = text.split(/\s+/).filter(Boolean);
  const all = bits.reduce((n, bit) => n + bit.length, 0);
  let at = from;
  return bits.map((bit) => { const start = at; at += ((to - from) * bit.length) / all; return { text: bit, from: start, to: at }; });
}

/** 줄들 → 화면에 한 번에 띄울 자막 [{ from, to, text }]. size: 한 번에 보이는 글자 수 */
export function toCaptions(lines, size) {
  const out = [];
  for (const line of lines) {
    const words = timed(line);
    const goal = textOf(words).length / Math.ceil(textOf(words).length / size); // 끝에 한 낱말만 남지 않게 고르게
    let now = [];
    const flush = () => { out.push({ from: now[0].from, to: now.at(-1).to, text: textOf(now) }); now = []; };
    for (const word of words) {
      const longer = textOf([...now, word]).length;
      if (now.length && (longer > size || (longer - word.text.length / 2 > goal && textOf(now).length >= goal * 0.6))) flush();
      now.push(word);
    }
    if (now.length) flush();
  }
  out.forEach((one, i) => { // 읽을 틈: 다음 자막이 멀면 조금 더 띄워 두고, 가까우면 바로 이음
    const next = out[i + 1]?.from ?? Infinity;
    one.to = next - one.to < 0.35 ? next : Math.min(next, Math.max(one.to + 0.25, one.from + 0.8));
  });
  return out;
}

/** 자막 → SRT 파일 글 */
export function toSrt(captions) {
  const stamp = (seconds) => { const ms = Math.round(seconds * 1000); const two = (n) => String(n).padStart(2, '0'); return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)},${String(ms % 1000).padStart(3, '0')}`; };
  return captions.map(({ from, to, text }, i) => `${i + 1}\r\n${stamp(from)} --> ${stamp(to)}\r\n${text}\r\n`).join('\r\n');
}

/** 모든 줄에서 같은 말을 바꿈 → 바꾼 곳 수 */
export function replaceAll(lines, from, to) {
  let count = 0;
  for (const line of lines) {
    const parts = line.text.split(from);
    if (parts.length < 2) continue;
    count += parts.length - 1;
    line.text = parts.join(to);
  }
  return count;
}
