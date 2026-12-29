// 하던 일을 이 브라우저에 넣어 두는 선반 (IndexedDB). 사진·소리 같은 큰 것도 들어감. 막아 둔 브라우저면 조용히 실패
/** shelf('fl-cards', 'work') → { put({ 이름: 값 }), get(이름), clear() } */
export function shelf(name, box) {
  const use = (mode, act) => new Promise((ok, fail) => {
    const opening = indexedDB.open(name, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(box);
    opening.onerror = () => fail(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const task = db.transaction(box, mode);
      const asked = act(task.objectStore(box));
      task.oncomplete = () => { db.close(); ok(asked?.result); };
      task.onerror = task.onabort = () => { db.close(); fail(task.error); };
    };
  });
  return {
    put: (values) => use('readwrite', (store) => { for (const [key, value] of Object.entries(values)) store.put(value, key); }).then(() => true, () => false),
    get: (key) => use('readonly', (store) => store.get(key)).catch(() => null),
    clear: () => use('readwrite', (store) => store.clear()).catch(() => {}),
  };
}

/** 넣은 날 → '12월 29일' */
export const dayOf = (time) => { const day = new Date(time); return `${day.getMonth() + 1}월 ${day.getDate()}일`; };
