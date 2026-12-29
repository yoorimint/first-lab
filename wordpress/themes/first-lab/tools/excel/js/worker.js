// 큰 파일을 읽는 동안 화면이 멈추지 않게 따로 돎
self.onmessage = async ({ data: { reader, opener, unlocker, bytes, name, password } }) => {
  try {
    const [XLSX, { openBook }] = await Promise.all([import(reader), import(opener)]);
    let book = openBook(XLSX, bytes, name);
    if (book.locked && password !== undefined) {
      const { bytes: open, wrong } = await (await import(unlocker)).unlock(bytes, password);
      book = open ? { ...openBook(XLSX, open, name), bytes: open } : { ...book, wrong: Boolean(wrong), strange: !wrong };
    }
    self.postMessage({ book });
  } catch (e) { self.postMessage({ failed: String(e?.stack ?? e) }); }
};
