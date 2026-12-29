// 카톡 '대화 내용 내보내기' 파일 읽기. 기기마다 줄 모양이 달라서 모두 { at, who, text, kind } 로 맞춤 (화면 없이 검사 — tests/test_chat_tool.mjs)
//   안드로이드  2026년 3월 14일 오후 7:12, 이름 : 내용        아이폰  2026. 3. 14. 오후 7:12, 이름 : 내용
//   윈도우 PC   --- 2026년 3월 14일 토요일 --- / [이름] [오후 7:12] 내용        맥  Date,User,Message (csv)
//   옛 휴대폰   오후 7:12, 2026년 3월 14일, 이름 : 내용      영어판  March 14, 2026 at 7:12 PM, Name : text
const KO = String.raw`(\d{4})(?:년|[-./])\s*(\d{1,2})(?:월|[-./])\s*(\d{1,2})(?:일|\.)?`;
const EN = String.raw`(?:[A-Z][a-z]+day,\s*)?([A-Z][a-z]{2,8})\.?\s+(\d{1,2}),\s*(\d{4})`;
const CLOCK = String.raw`(오전|오후|AM|PM)?\s*(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?`;
const REST = String.raw`(?:,\s*(.*))?$`;
const LINE_KO = new RegExp(`^${KO},?\\s+${CLOCK}${REST}`);
const LINE_EN = new RegExp(`^${EN}(?:,|\\s+at)?\\s+${CLOCK}${REST}`);
const LINE_OLD = new RegExp(`^${CLOCK},\\s*${KO}${REST}`);
const LINE_PC = new RegExp(`^\\[(.+?)\\] \\[${CLOCK}\\] ?(.*)$`);
const DAY_PC = /^-{3,}\s*(.+?)\s*-{3,}$/;
const DAY_ONLY = new RegExp(`^(?:${KO}\\s*[월화수목금토일]요일|${EN})$`);
const DAY_IN = [new RegExp(KO), new RegExp(EN)];

const TITLES = [/^(.+?)\s*님과 카카오톡 대화$/, /^(.+?)\s*(?:\(\d+명\))?과 카카오톡 대화$/, /^KakaoTalk Chats with (.+)$/, /^(.+?) KakaoTalk Chats$/];
const SAVED = /^(?:저장한 날짜|Date Saved)\s*:\s*(.+)$/;
/** 카톡이 스스로 적은 줄 (PC 는 시각도 없이 이 글만 나옴) */
const NOTICE = /^.{1,80}님(?:이|을|께서)\s?.*(?:들어왔습니다|나갔습니다|내보냈습니다|초대(?:하였|했)습니다)|^채팅방 관리자가 메시지를 가렸습니다|^.{1,80} (?:joined|left) (?:this chatroom|the chat)\.$/;
const MEDIA = /^<?(?:사진(?: \d+장)?|동영상|이모티콘|음성 ?메시지|연락처|지도|보이스톡.{0,20}|페이스톡.{0,20}|파일: ?.+|Photos?(?: \d+)?|\d+ [Pp]hotos|Video|Emoticons?|Stickers?|Voice [Mm]essage|File: ?.+)>?$/;
const GONE = /^(?:삭제된 메시지입니다|메시지가 삭제되었습니다|This message was deleted)\.?$/;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** 시각은 시간대와 상관없이 파일에 적힌 그대로 다루려고 UTC 숫자로 둠 */
const time = (y, m, d, half, h, min) => {
  const hour = half ? (h % 12) + (/오후|PM/.test(half) ? 12 : 0) : h;
  return Date.UTC(y, m - 1, d, hour, min);
};
const month = (name) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

/** 시각으로 시작하는 줄 → { at, rest }, 아니면 null */
function stamped(line) {
  let m = LINE_KO.exec(line);
  if (m) return { at: time(+m[1], +m[2], +m[3], m[4] ?? m[7], +m[5], +m[6]), rest: m[8] };
  m = LINE_OLD.exec(line);
  if (m) return { at: time(+m[5], +m[6], +m[7], m[1] ?? m[4], +m[2], +m[3]), rest: m[8] };
  m = LINE_EN.exec(line);
  if (m && month(m[1])) return { at: time(+m[3], month(m[1]), +m[2], m[4] ?? m[7], +m[5], +m[6]), rest: m[8] };
  return null;
}

function dayOf(text) {
  const [ko, en] = DAY_IN.map((re) => re.exec(text));
  if (ko) return [+ko[1], +ko[2], +ko[3]];
  return en && month(en[1]) ? [+en[3], month(en[1]), +en[2]] : null;
}

const kindOf = (text) => (MEDIA.test(text) ? 'media' : GONE.test(text) ? 'gone' : 'text');

/** 따옴표·줄바꿈이 든 csv */
function csvRows(text) {
  const rows = [[]];
  for (const m of text.matchAll(/("(?:[^"]|"")*"|[^,\r\n]*)(,|\r?\n|$)/g)) {
    if (!m[0] && !m[2] && m.index >= text.length) break;
    rows.at(-1).push(m[1].startsWith('"') ? m[1].slice(1, -1).replaceAll('""', '"') : m[1]);
    if (m[2] !== ',') rows.push([]);
  }
  return rows.filter((r) => r.length > 2);
}

/** 파일 글 → { title, saved, messages }. 카톡 파일이 아니면 Error */
export function readChat(raw) {
  const text = raw.replace(/^\ufeff/, '').replace(/[\u202f\u00a0]/g, ' ');
  const chat = { title: '', saved: '', messages: [] };
  if (/^"?Date"?,"?User"?,"?Message"?/i.test(text)) {
    for (const [when, who, said] of csvRows(text).slice(1)) {
      const t = stamped(when);
      if (t) chat.messages.push(who ? { at: t.at, who, text: said, kind: kindOf(said) } : { at: t.at, who: null, text: said, kind: 'notice' });
    }
  } else readLines(text.split(/\r?\n/), chat);
  for (const m of chat.messages) m.text = m.text.trimEnd();
  if (!chat.messages.some((m) => m.who)) throw new Error("카톡 대화 파일이 아닌 것 같아요. 대화방 설정의 '대화 내용 내보내기'로 받은 파일을 골라 주세요");
  return chat;
}

function readLines(lines, chat) {
  let day = null; // PC 는 날짜 줄이 따로 있고 말에는 시각만 있음
  let last = null;
  const add = (at, who, text, kind = kindOf(text)) => { last = { at, who, text, kind }; chat.messages.push(last); };
  for (const line of lines) {
    const pcDay = DAY_PC.exec(line);
    const newDay = pcDay ? dayOf(pcDay[1]) : null;
    if (newDay) { day = newDay; last = null; continue; }
    const said = day && line[0] === '[' ? LINE_PC.exec(line) : null;
    if (said) { add(time(...day, said[2] ?? said[5], +said[3], +said[4]), said[1], said[6]); continue; }
    const t = stamped(line);
    if (t) {
      if (!t.rest) continue; // 날짜가 바뀌었다고 적은 줄
      const m = /^(.+?) : ?(.*)$/.exec(t.rest);
      if (m) add(t.at, m[1], m[2]); else add(t.at, null, t.rest, 'notice');
      continue;
    }
    if (!chat.messages.length) {
      const title = TITLES.map((re) => re.exec(line)?.[1]).find(Boolean);
      if (title && !chat.title) { chat.title = title.trim(); continue; }
      const saved = SAVED.exec(line);
      if (saved) { chat.saved = saved[1].trim(); continue; }
    }
    if (DAY_ONLY.test(line)) { last = null; continue; }
    if (day && NOTICE.test(line)) { add(chat.messages.at(-1)?.at ?? time(...day, '', 0, 0), null, line.replace(/(습니다\.).*$/, '$1'), 'notice'); last = null; continue; }
    if (last) last.text += `\n${line}`; // 여러 줄로 쓴 말
  }
}

/** 글자로 바꿈: 요즘 파일은 UTF-8, 옛 PC 파일은 CP949·UTF-16 */
export function decode(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('euc-kr').decode(bytes); }
}

const key = (m) => `${m.at}|${m.who}|${m.text}`;
/** 나뉘어 저장된 파일(-1, -2 …)을 하나로. 겹치는 부분은 한 번만 */
export function join(chats) {
  if (chats.length === 1) return chats[0];
  const rooms = new Set(chats.map((c) => c.title).filter(Boolean));
  if (rooms.size > 1) throw new Error('서로 다른 대화방의 파일이 섞여 있어요. 한 대화방씩 골라 주세요');
  const list = [...chats].sort((a, b) => a.messages[0].at - b.messages[0].at);
  const have = new Map();
  const messages = [];
  for (const chat of list) {
    const mine = new Map();
    for (const m of chat.messages) {
      const k = key(m);
      const n = (mine.get(k) ?? 0) + 1;
      mine.set(k, n);
      if (n > (have.get(k) ?? 0)) { have.set(k, n); messages.push(m); }
    }
  }
  return { title: [...rooms][0] ?? '', saved: list.at(-1).saved, messages: messages.sort((a, b) => a.at - b.at) };
}

/** 말한 사람들 (많이 말한 순) */
export function people(messages) {
  const count = new Map();
  for (const { who } of messages) if (who) count.set(who, (count.get(who) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).map(([who]) => who);
}

/** 내가 누구인지: 안드로이드는 '회원님', 둘만의 대화면 방 이름이 상대방. 모르면 '' */
export function guessMe(names, title) {
  if (names.includes('회원님')) return '회원님';
  return names.length === 2 && names.includes(title) ? names.find((n) => n !== title) : '';
}
