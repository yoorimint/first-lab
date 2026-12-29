// 휴대폰↔컴퓨터 보내기: 조각이 섞이지 않고 그대로 도착하는지, 그만두기·끊김·이미 받은 것. node --test tests/test_send_tool.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

const JS = new URL('../wordpress/themes/first-lab/tools/send/js/', import.meta.url);
const { carry } = await import(new URL('carry.js', JS));
const { deviceOf, digitsOf, leftOf, linkIn, withName } = await import(new URL('device.js', JS));

/** 이어진 길 한 쌍 흉내: 보낸 차례대로, 조금 늦게 도착 */
function road() {
  const ends = [new EventTarget(), new EventTarget()];
  ends.forEach((me, i) => Object.assign(me, { readyState: 'open', bufferedAmount: 0, send(data) { const copy = typeof data === 'string' ? data : data.slice(0); setImmediate(() => { if (me.readyState === 'open') ends[1 - i].dispatchEvent(Object.assign(new Event('message'), { data: copy })); }); } }));
  return ends;
}
const log = (more = {}) => { const seen = []; return { seen, on: new Proxy(more, { get: (own, what) => own[what] ?? ((...a) => { seen.push([what, ...a]); }) }) }; };
const until = async (ok) => { for (let i = 0; i < 2000 && !ok(); i++) await new Promise((r) => { setTimeout(r, 2); }); assert.ok(ok(), '끝나지 않음'); };
const bytes = (n, seed) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed * 7 + (i >> 8)) & 255);

test('크기가 다른 파일 여럿이 차례대로, 내용 그대로', async () => {
  const [a, b] = road();
  const [mine, theirs] = [log(), log()];
  const [from, to] = [carry(a, mine.on), carry(b, theirs.on)];
  const sizes = [0, 1, 65535, 65536, 65537, 5 * 1024 * 1024];
  from.files(sizes.map((n, i) => ({ id: `f${i}`, file: new File([bytes(n, i)], `파일 ${i}`, { type: 'text/plain' }) })));
  await until(() => mine.seen.filter(([w]) => w === 'got').length === sizes.length);
  const files = theirs.seen.filter(([w]) => w === 'done').map(([, , f]) => f);
  assert.deepEqual(files.map((f) => f.name), sizes.map((_, i) => `파일 ${i}`));
  for (const [i, f] of files.entries()) assert.deepEqual(Buffer.from(await f.arrayBuffer()).equals(Buffer.from(bytes(sizes[i], i))), true, `${sizes[i]}`);
  from.end(); to.end();
});

test('받다가 그만두면 그 파일만 빠지고, 이미 받은 것은 다시 안 받음', async () => {
  const [a, b] = road();
  const mine = log();
  let to;
  const theirs = log({ begin: ({ id }) => id !== 'old', part(id) { if (id === 'no') to.refuse('no'); } });
  const from = carry(a, mine.on); to = carry(b, theirs.on);
  from.files([['old', 70000], ['no', 9 * 1024 * 1024], ['ok', 70000]].map(([id, n]) => ({ id, file: new File([bytes(n, 1)], id) })));
  await until(() => theirs.seen.some(([w, id]) => w === 'done' && id === 'ok'));
  assert.deepEqual(theirs.seen.filter(([w]) => w === 'done').map(([, id]) => id), ['ok']);
  await until(() => mine.seen.some(([w, id]) => w === 'refused' && id === 'no') && mine.seen.some(([w, id]) => w === 'got' && id === 'old'));
  from.end(); to.end();
});

test('끊기: 한 번만 알리고, 일부러 끊은 것과 가름. 이상한 말은 무시', () => {
  const { seen, on } = log();
  const [a] = road();
  carry(a, on);
  for (const data of ['{', 'null', '{"t":"constructor"}', '{"t":"end","id":"x"}']) a.dispatchEvent(Object.assign(new Event('message'), { data }));
  assert.deepEqual(seen, []);
  a.dispatchEvent(Object.assign(new Event('message'), { data: '{"t":"bye"}' })); a.dispatchEvent(new Event('close'));
  assert.deepEqual(seen.map(([w]) => w), ['bye', 'close']);
});

test('기기 이름, 남은 시간, 주소, 번호', () => {
  const of = (userAgent, maxTouchPoints = 0) => deviceOf({ userAgent, maxTouchPoints });
  assert.equal(of('Mozilla/5.0 (Linux; Android 14; SM-S921N) Mobile').name, '갤럭시');
  assert.equal(of('Mozilla/5.0 (Linux; Android 10; K) Mobile').name, '휴대폰');
  assert.deepEqual([of('(Macintosh; Intel Mac OS X)', 5).name, of('(Macintosh; Intel Mac OS X)').name, of('(iPhone; CPU)').apple, of('(Windows NT 10.0)').hand], ['아이패드', '맥', true, false]);
  assert.deepEqual(['아이폰', '갤럭시', '맥', 'PC'].map(withName), ['아이폰과', '갤럭시와', '맥과', 'PC와']);
  assert.deepEqual([leftOf(100, 0), leftOf(100, 10), leftOf(6000, 10)], ['', '10초 남음', '10분 남음']);
  assert.deepEqual([linkIn('보기 https://a.kr/b?c=1 끝'), linkIn('www.a.kr'), linkIn('javascript:alert(1)'), linkIn('그냥 글')], ['https://a.kr/b?c=1', 'https://www.a.kr/', null, null]);
  assert.equal(digitsOf('12-34 5678'), '123456');
});

test('휴대폰에서는 폴더 창을 쓰지 않음 (12/29 방문자: 갤럭시에서 모두 저장하기가 아무 일도 안 함)', async () => {
  const { readFileSync } = await import('node:fs');
  const app = readFileSync(new URL('app.js', JS), 'utf8');
  for (const line of app.split('\n').filter((l) => /if .*showDirectoryPicker/.test(l))) assert.match(line, /!me\.hand/);
});
