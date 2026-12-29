// 이 기기(브라우저) 안에만 저장. 서버로 보내지 않음

const PREFIX = 'doctool:v1:';
const BACKUP_KEYS = ['profile', 'stamp', 'clients', 'docs'];

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch { return fallback; }
}

/** 저장되면 true (저장 공간이 없거나 막혀 있으면 false) */
function write(key, value) {
  try {
    if (value === null || value === undefined) localStorage.removeItem(PREFIX + key);
    else localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch { return false; }
}

export const store = {
  profile: () => read('profile', null),
  setProfile: (v) => write('profile', v),
  stamp: () => read('stamp', null),
  setStamp: (v) => write('stamp', v),
  clients: () => read('clients', []),
  docs: () => read('docs', []),
  setDocs: (v) => write('docs', v),
  /** 쓰던 문서는 페이지(견적서·거래명세서)마다 따로 */
  draft: (page) => read(`draft:${page}`, null),
  setDraft: (page, v) => write(`draft:${page}`, v),

  /** 거래처는 상호 기준으로 최근 것이 위로 */
  rememberClient(client) {
    if (!client.name.trim()) return true;
    return write('clients', [client, ...store.clients().filter((c) => c.name !== client.name)].slice(0, 300));
  },

  backup: () => ({ app: 'doctool', version: 1, ...Object.fromEntries(BACKUP_KEYS.map((k) => [k, read(k, null)])) }),

  /** 백업 파일 불러오기. 문서·거래처는 합치고(같은 것은 파일 쪽), 내 정보·도장은 비어 있을 때만 채움 */
  restore(data) {
    if (data?.app !== 'doctool' || !Array.isArray(data.docs ?? []) || !Array.isArray(data.clients ?? [])) throw new Error('이 도구에서 저장한 백업 파일이 아니에요');
    const merge = (mine, theirs, key) => [...theirs, ...mine.filter((m) => !theirs.some((t) => t[key] === m[key]))];
    const okDocs = (data.docs ?? []).filter((d) => d && typeof d.id === 'string' && Array.isArray(d.items) && d.client && d.supplier);
    const okClients = (data.clients ?? []).filter((c) => c && typeof c.name === 'string');
    const saved = write('docs', merge(store.docs(), okDocs, 'id')) && write('clients', merge(store.clients(), okClients, 'name'));
    if (!store.profile() && data.profile) write('profile', data.profile);
    if (!store.stamp() && /^data:image\/png;base64,/.test(data.stamp || '')) write('stamp', data.stamp);
    if (!saved) throw new Error('저장 공간이 모자라요');
    return okDocs.length;
  },
};
