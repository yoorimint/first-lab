// 할 일마다 다른 고르기 칸 (줄이기: 얼마나, 자르기: 딱 맞출지, 움짤: 글·크기, 소리: 파일 종류)
import { fileSize } from '../../pdf/js/ranges.js';
import { MAX_GIF } from './gif.js';
import { LIMITS, choices, length, planUnder, quality } from './plan.js';

const box = document.getElementById('options');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const kept = {}; // 할 일을 오가도 고른 것을 기억 { job: { 이름: 값 } }

/** 하나 고르기. options = [[값, 이름, 설명, 못 고름]] */
function radios(name, label, options, value) {
  const usable = options.filter(([, , , off]) => !off);
  const chosen = usable.some(([v]) => v === value) ? value : usable[0]?.[0];
  return make('fieldset', { className: 'vd-pick' }, make('legend', { textContent: label }), ...options.map(([v, title, note, off]) => make('label', {},
    make('input', { type: 'radio', name, value: v, checked: v === chosen, disabled: !!off }), make('span', {}, make('b', { textContent: title }), make('small', { textContent: note })))));
}

const about = ({ id, plan }, movie) => {
  if (!plan) return '너무 길어서 안 돼요. 앞뒤를 잘라 내 보세요';
  const size = `약 ${fileSize(plan.bytes)}`;
  if (id !== 'easy') return `${size}${id === 'mail' ? ' (지메일 한도 25MB)' : ''}, ${quality(plan, movie)}`;
  return movie.size > LIMITS.kakao && plan.bytes < LIMITS.kakao ? `${size}, 카톡으로 보낼 수 있어요` : size;
};

const BUILD = {
  shrink(kept, { movie, seconds, sound }) {
    const list = choices(movie, seconds, sound);
    const own = make('input', { name: 'mb', inputMode: 'decimal', autocomplete: 'off', value: kept.mb ?? '', ariaLabel: '원하는 크기(MB)', className: 'vd-mb' });
    const pick = radios('how', '얼마나 줄일까요?', [...list.map((c) => [c.id, c.name, about(c, movie), !c.plan]), ['own', '크기 직접 정하기', '']], kept.how ?? list[0].id);
    pick.lastElementChild.lastElementChild.lastElementChild.append(own, ' MB보다 작게');
    own.addEventListener('focus', () => { pick.querySelector('[value=own]').checked = true; });
    return [pick];
  },
  cut(kept, { early, movie }) {
    if (early < 0.3) return [make('p', { className: 'pt-hint', textContent: '화질은 그대로 두고 고른 부분만 남겨요.' })];
    return [radios('exact', '어떻게 자를까요?', [['yes', '고른 순간에 딱 맞추기', '영상을 새로 만들어서 조금 걸려요', !movie.readable], ['no', '화질 그대로 바로 자르기', `고른 곳보다 ${early.toFixed(1)}초 앞부터 들어가요`]], kept.exact)];
  },
  gif(kept) {
    return [
      make('label', { className: 'pt-field' }, '넣을 글 (안 적어도 돼요)', make('input', { name: 'text', value: kept.text ?? '', maxLength: 60, autocomplete: 'off', placeholder: '예: 퇴근하고 싶다' })),
      radios('size', '크기', [['small', '작게', '빨리 보내져요'], ['normal', '보통', '카톡에 알맞아요'], ['big', '크게', '파일이 커요']], kept.size ?? 'normal'),
      make('label', { className: 'pt-choice' }, make('input', { type: 'checkbox', name: 'back', checked: !!kept.back }), make('span', { textContent: '갔다가 되돌아오게 하기' })),
    ];
  },
  sound: (kept) => [radios('kind', '파일 종류', [['mp3', 'MP3', '어디서나 열려요'], ['m4a', 'M4A', '원래 소리 그대로예요']], kept.kind)],
};

/** 지금 고른 값 */
export function values(job) {
  const get = (name) => { const all = [...box.querySelectorAll(`[name=${name}]`)]; const el = all.find((e) => e.checked) ?? all[0]; return el?.type === 'checkbox' ? el.checked : el?.value; };
  return Object.fromEntries({ shrink: ['how', 'mb'], cut: ['exact'], gif: ['text', 'size', 'back'], sound: ['kind'] }[job].map((n) => [n, get(n)]));
}

export function showOptions(job, state) {
  const typing = box.contains(document.activeElement) && document.activeElement.name; // 글을 적는 중에 다시 그려도 커서를 잃지 않게
  box.replaceChildren(...BUILD[job](kept[job] ?? {}, state));
  box.className = `vd-options is-${job}`;
  if (typing) box.querySelector(`[name=${typing}]:checked, input[name=${typing}]`)?.focus();
}
export const remember = (job) => { kept[job] = values(job); };
export const setupOptions = (onChange) => box.addEventListener('input', onChange);

/** 줄이기에서 고른 계획. 못 하는 값이면 Error(할 일) */
export function shrinkPlan({ how, mb }, { movie, seconds, sound }) {
  if (how !== 'own') { const { plan, limit } = choices(movie, seconds, sound).find((c) => c.id === how); return { plan, limit }; }
  const limit = Number(String(mb).replace(',', '.')) * 1024 * 1024;
  if (!(limit > 0)) throw new Error('원하는 크기를 숫자로 적어 주세요');
  if (limit >= movie.size && seconds >= movie.seconds - 0.05) throw new Error(`지금 ${fileSize(movie.size)}라 이미 그보다 작아요`);
  const plan = planUnder(movie, seconds, limit, sound);
  if (!plan) throw new Error(`${length(seconds)}짜리를 그 크기로 줄이면 알아볼 수 없어요. 크기를 키우거나 앞뒤를 잘라 주세요`);
  return { plan, limit };
}

export const gifTooLong = (seconds) => seconds > MAX_GIF + 0.05;
