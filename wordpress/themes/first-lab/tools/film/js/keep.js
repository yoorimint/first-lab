// 만들던 영상을 이 브라우저에 넣어 둠 (파일까지). 마지막 것 하나만, 두 주 동안
import { shelf } from '../../pdf/js/shelf.js';

const HOLD = 14 * 24 * 60 * 60 * 1000;
const BIGGEST = 600e6; // 모두 더해 이보다 크면 넣지 않음
const store = shelf('fl-film', 'work');
let inside = new Set(); // 이미 넣은 파일들

/** sources: Map(key → { file }). 다 넣었으면 true */
export async function keep(film, sources) {
  const keys = [...new Set([...film.clips.map((c) => c.key), film.music?.key].filter(Boolean))];
  if (keys.reduce((n, k) => n + sources.get(k).file.size, 0) > BIGGEST) return false;
  const fresh = keys.filter((k) => !inside.has(k));
  const ok = await store.put({ ...Object.fromEntries(fresh.map((k) => [`file-${k}`, sources.get(k).file])), film: { ...film, day: Date.now() } });
  if (ok) for (const k of fresh) inside.add(k);
  return ok;
}
export async function kept() {
  const film = await store.get('film');
  if (film && Date.now() - film.day > HOLD) { await forget(); return null; }
  return film ?? null;
}
export async function keptFile(key) { const file = await store.get(`file-${key}`); if (file) inside.add(key); return file; }
export async function forget() { inside = new Set(); await store.clear(); }
