// 읽은 글줄에서 가려야 할 개인정보 찾기. 화면 없이 계산만 (검사: tests/test_mark_tool.mjs)

const PLATE = '가나다라마거너더러머버서어저고노도로모보소오조구누두루무부수우주하허호배바사아자';
const BANKS = '은행|농협|국민|신한|우리|하나|기업|새마을금고|우체국|신협|수협|카카오뱅크|토스뱅크|케이뱅크|계좌';
const NOT_NAME = /^(고객|회원|선생|사장|기사|손님|부모|어머|아버|담당자|여러분|주인|원장|팀장|부장|과장|대리|교수)$/;
const digits = (text) => text.replace(/\D/g, '');

/** 앞에 적힌 말로 아는 번호. 사진에서는 1111 이 111 로 읽히기도 해서 자릿수를 따지지 않음 */
const after = (words, least = 5) => new RegExp(`(?:${words})[^\\d\\n]{0,8}(\\d[\\d\\s*●•-]{${least - 1},}[\\d*●•])`, 'gi');

/** '본인의 이름으로', '성명 또는 주소' 의 뒷말 */
const AFTER_NAME = /^(?:으로|으로서|으로써|또는|이나|이고|이며|에게|에서|에는|부터|까지|등의|등을|등이|기재|변경|확인|입력|작성|표시|공개|주소|서명)$/;
/** [이름, 찾는 꼴, 맞는지 더 보기, 가릴 묶음 번호]. 위에 있는 것이 먼저 */
const KINDS = [
  ['주민번호', /\d{6}\s?[-–—~]\s?[1-8*●•][\d*●•]{6}|\d{6}\s?[-–—]\s?[1-8](?!\d)/g],
  ['카드번호', /[\d*●•]{4}[-\s.][\d*●•]{4}[-\s.][\d*●•]{4}[-\s.][\d*●•]{3,4}/g, (t) => digits(t).length >= 6],
  ['휴대폰 번호', /01[016789][-.\s)]{0,2}[\d*●•]{3,4}[-.\s]{0,2}[\d*●•]{4}(?!\d)/g],
  ['전화번호', /(?:^|[^\d.,])((?:\(?0(?:2|[3-6]\d|70|50\d?|80)\)?)[-.\s)]{1,2}\d{3,4}[-.\s]\d{4})(?!\d)/g, null, 1],
  ['휴대폰 번호', /01[016789]\s?[-.]\s?[\d*●•]{2,4}\s?[-.]\s?[\d*●•]{2,4}(?!\d)/g],
  ['전화번호', after('전화|휴대폰|핸드폰|연락처|H\\.?P|TEL|팩스|FAX'), null, 1],
  ['주민번호', after('주민(?:등록)?\\s?번호|생년월일', 6), null, 1],
  ['카드번호', after('카드\\s?번호', 8), null, 1],
  ['이메일', /[\w.+-]+\s?@\s?[\w-]+(?:\.[\w-]+)+/g],
  ['계좌번호', new RegExp(`(?:${BANKS})[^\\d\\n]{0,8}(\\d[\\d\\s-]{8,18}\\d)`, 'g'), (t) => digits(t).length >= 10 && digits(t).length <= 14, 1],
  ['송장번호', after('송장', 8), null, 1],
  ['면허번호', /\d{2}-\d{2}-\d{6}-\d{2}(?!\d)/g],
  ['계좌번호', /\d{2,6}-\d{2,6}-\d{2,8}(?:-\d{1,3})?/g, (t) => { const n = digits(t).length; return n >= 10 && n <= 14 && !/^\d{3}-\d{2}-\d{5}$/.test(t) && !/^(19|20)\d\d-\d\d-/.test(t); }],
  ['차량번호', new RegExp(`(?:^|\\D)(\\d{2,3}\\s?[${PLATE}]\\s?\\d{4})(?!\\d)`, 'g'), null, 1],
  ['여권번호', /(?:^|[^A-Za-z\d])([MSRODG]\d{8}|[MSRODG]\d{3}[A-Z]\d{4})(?![A-Za-z\d])/g, null, 1],
  ['주소', /(?:[가-힣]{2,}(?:특별시|광역시|특별자치시|특별자치도|시|도)\s?)?(?:[가-힣]{1,5}(?:시|군|구)\s?){1,2}[가-힣\d·.]{1,12}(?:읍|면|동|로|길|가|리)\s?(?:\d+[가-힣]{1,3}\s?)?\d+(?!\s?(?:곳|개|명|월|일|시|분|원|년))(?!\d).*$/g],
  ['주소', /[가-힣\d]{2,12}(?:로|길)\s?\d+(?:번길\s?\d+)?(?:-\d+)?[,\s]+.*\d+\s?(?:호|층).*$/g],
  ['주소', /\d{1,4}\s?동\s?\d{2,4}\s?호/g],
  ['이름', /(?:이름|성명|성함|받는\s?(?:사람|분)|받으시는\s?분|보내는\s?(?:사람|분)|수령인|수취인|예금주|주문자|환자명|대표자)\s?[:：]?\s?([가-힣]{2,4}|[가-힣][*○●][가-힣*○●]{0,2})(?![가-힣])/g, (t) => !AFTER_NAME.test(t), 1],
  ['이름', /(?:^|[^가-힣])([가-힣*○●]{2,4})\s?님(?=$|[^가-힣]|께|이|의|은|을|과|도|에|한)/g, (t) => !NOT_NAME.test(t), 1],
];

/** 글 한 줄 → [{ kind, from, to }] (글자 차례) */
export function secretsIn(text) {
  const found = [];
  for (const [kind, shape, fits, group = 0] of KINDS) {
    for (const m of text.matchAll(shape)) {
      const said = m[group];
      if (!said || (fits && !fits(said))) continue;
      const from = m.index + (group ? m[0].lastIndexOf(said) : 0);
      let to = from + said.length;
      if (kind === '주소') { // 같은 줄의 다른 칸(전화·이름)까지 삼키지 않게
        const next = said.search(/\s*(?:전화|휴대폰|연락처|성명|성함|이름|주민|TEL)/i);
        if (next > 0) to = from + next;
        to = Math.min(to, ...found.filter((f) => f.from > from).map((f) => f.from));
      }
      if (!found.some((f) => from < f.to && to > f.from)) found.push({ kind, from, to });
    }
  }
  return found.sort((a, b) => a.from - b.from);
}

/** 읽은 글줄 [{ text, xs, x, y, w, h }] → 가릴 자리 [{ kind, x, y, w, h }] */
export function secretBoxes(pieces) {
  const out = [];
  for (const row of rowsOf(pieces)) {
    // 한 줄에 떨어져 있는 조각을 이어 읽음 ('전화 010-1234' + '-5678', '이름' + '홍길동')
    let text = '';
    const where = []; // 글자 → [조각, 조각 안의 차례]
    for (const p of row) {
      if (text) { text += ' '; where.push(null); }
      [...p.text].forEach((c, i) => { for (let k = 0; k < c.length; k += 1) where.push([p, i]); });
      text += p.text;
    }
    for (const { kind, from, to } of secretsIn(text)) {
      const parts = new Map();
      for (const spot of where.slice(from, to)) if (spot) parts.set(spot[0], [...(parts.get(spot[0]) ?? []), spot[1]]);
      for (const [p, at] of parts) out.push({ kind, ...spanOf(p, Math.min(...at), Math.max(...at)) });
    }
  }
  const covered = (p) => out.some((b) => p.x + p.w / 2 > b.x && p.x + p.w / 2 < b.x + b.w && p.y + p.h / 2 > b.y && p.y + p.h / 2 < b.y + b.h);
  for (const p of loneNames(pieces, out)) if (!covered(p)) out.push({ kind: '이름', x: p.x, y: p.y, w: p.w, h: p.h });
  return out;
}

export const FAMILY = '김이박최정강조윤장임한오서신권황안송전홍유고문양손배백허남심노하곽성차주우구민류나진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용';
const lone = new RegExp(`^(?:[${FAMILY}][가-힣]{2}|(?:남궁|황보|제갈|선우|독고)[가-힣]{1,2})$`);
/** 앞에 '이름'이라고 안 적힌 이름: 대화방처럼 같은 이름만 있는 줄이 되풀이되거나, 신분증처럼 주민번호 바로 위에 있는 것 */
function loneNames(pieces, found) {
  const count = new Map();
  for (const { text } of pieces) count.set(text, (count.get(text) ?? 0) + 1);
  const repeated = pieces.filter((p) => lone.test(p.text) && count.get(p.text) > 1);
  const ids = found.filter((b) => b.kind === '주민번호');
  const above = ids.flatMap((id) => pieces.filter((p) => /^[가-힣]\s?[가-힣]\s?[가-힣]?\s?[가-힣]?(?:\s?[（(].*)?$/.test(p.text) && !/증$/.test(p.text) && p.y + p.h / 2 < id.y && id.y - p.y - p.h < id.h * 2.5 && p.x < id.x + id.w && p.x + p.w > id.x).slice(-1));
  return new Set([...repeated, ...above]);
}

/** 조각 안의 몇 번째 ~ 몇 번째 글자가 차지하는 네모 */
export function spanOf(p, first, last) {
  const { xs } = p;
  const left = first === 0 ? p.x : (xs[first - 1] + xs[first]) / 2;
  const right = last >= xs.length - 1 ? p.x + p.w : (xs[last] + xs[last + 1]) / 2;
  const more = p.h * 0.12;
  return { x: left - more, y: p.y - more / 2, w: right - left + more * 2, h: p.h + more };
}

/** 높이가 겹치는 조각끼리 한 줄로, 왼쪽부터 */
export function rowsOf(pieces) {
  const rows = [];
  for (const p of [...pieces].sort((a, b) => a.y + a.h / 2 - b.y - b.h / 2)) {
    const row = rows.find((r) => r.some((q) => Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y) > Math.min(p.h, q.h) * 0.6 && Math.max(p.h, q.h) < Math.min(p.h, q.h) * 2));
    if (row) row.push(p); else rows.push([p]);
  }
  return rows.map((r) => r.sort((a, b) => a.x - b.x));
}

/** ['휴대폰 번호', '주소', …] → '휴대폰 번호 2곳, 주소 1곳' */
export function countKinds(boxes) {
  const n = new Map();
  for (const { kind } of boxes) n.set(kind, (n.get(kind) ?? 0) + 1);
  return [...n].map(([kind, count]) => `${kind} ${count}곳`).join(', ');
}
