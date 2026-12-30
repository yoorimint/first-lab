// 워드 문서를 읽는 부품. 처음 쓸 때 한 번만 받음
const at = (path) => new URL(`../vendor/${path}`, import.meta.url).href;
let loading;
export function mammoth() {
  loading ??= import(at('mammoth-1.13.1/mammoth.browser.min.js')).then(() => globalThis.mammoth).catch((e) => { loading = null; throw e; });
  return loading;
}
