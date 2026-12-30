/** 글 파일 읽기. 엑셀·메모장에서 저장한 옛 한글 부호(EUC-KR)도. 글이 아니면 null */
export async function readPlain(file) {
  if (/^(image|video|audio)\//.test(file.type)) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { text = new TextDecoder(bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'euc-kr').decode(bytes); }
  return /[\0-\x08\x0e-\x1f]/.test(text) ? null : text;
}
