// 큰 파일을 읽는 동안 화면이 멈추지 않게 따로 돎
self.onmessage = async ({ data: { reader, opener, bytes, name } }) => {
  try {
    const [XLSX, { openBook }] = await Promise.all([import(reader), import(opener)]);
    self.postMessage({ book: openBook(XLSX, bytes, name) });
  } catch (e) { self.postMessage({ failed: String(e?.stack ?? e) }); }
};
