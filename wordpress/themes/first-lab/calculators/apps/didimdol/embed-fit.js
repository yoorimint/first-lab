/* 글 안에 넣은 앱 계산기가 스스로 자기 칸(iframe) 높이를 내용에 맞춤 — 글 화면 스크립트가 안 돌아도 됨.
 * 12/1 운영자 휴대폰: 글 화면이 높이를 맞추는 스크립트가 돌지 않아 안쪽 스크롤·아래 빈칸이 남음 (같은 출처라 frameElement 를 바로 고칠 수 있음).
 * 앱을 다시 빌드해도 index.html 에 이 파일을 넣어야 함 — tests/test_calc_app.py 가 막음. */
(function () {
  var frame = null;
  try { frame = window.frameElement; } catch (err) { frame = null; }
  if (!frame) return;   // 따로 열었을 때는 아무것도 안 함
  var css = document.createElement('style');
  css.textContent = 'html.embed #app{padding-left:10px;padding-right:10px}';   // 휴대폰에서 좌우 여백 줄임
  (document.head || document.documentElement).appendChild(css);
  function fit() {
    if (!document.body) return;
    var h = Math.ceil(document.body.getBoundingClientRect().height);
    // 내용이 칸 밖으로 넘치면(본문 높이에 안 잡히는 결과 상자 등) 문서 전체 높이까지 늘림 — 12/1 운영자 '전문가 모드 밑에 잘리는 거 아닌가'
    var full = document.documentElement.scrollHeight;
    if (full > window.innerHeight + 1) h = Math.max(h, full);
    if (h > 200 && h < 20000 && frame.style.height !== h + 'px') frame.style.height = h + 'px';
  }
  // 앱 자체 문의 팝업(.sheet-wrap)은 칸 전체를 덮어 맨 아래(화면 밖)에 뜸 → 지금 보이는 부분에 맞춰 띄움
  // (12/1 운영자 '법무사 문의하기 이 사이트에서만 단독 팝업으로')
  function place() {
    var wrap = document.querySelector('.sheet-wrap');
    if (!wrap) return;
    try {
      var r = frame.getBoundingClientRect(), vh = window.parent.innerHeight;
      var top = Math.max(r.top, 0), bottom = Math.min(r.bottom, vh), h = Math.max(240, bottom - top);
      wrap.style.top = (top - r.top) + 'px';
      wrap.style.bottom = 'auto';
      wrap.style.height = h + 'px';
      var sheet = wrap.querySelector('.sheet');
      if (sheet) sheet.style.maxHeight = Math.floor(h * 0.9) + 'px';
    } catch (err) {}
  }
  try { new MutationObserver(place).observe(document.body, { childList: true, subtree: true }); } catch (err) {}
  try {
    window.parent.addEventListener('scroll', place, { passive: true });
    window.parent.addEventListener('resize', place);
  } catch (err) {}
  document.addEventListener('DOMContentLoaded', fit);
  window.addEventListener('load', fit);
  window.addEventListener('resize', fit);
  try { new ResizeObserver(fit).observe(document.documentElement); } catch (err) {}
  setInterval(fit, 1000);
  fit();
})();
