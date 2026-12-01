<?php
/**
 * Plugin Name: First Lab - 계산기
 * Description: 본문의 [firstlab_calc id="..."] 를 계산기로 바꾼다. 계산기 파일은 테마의 calculators/ (구조는 calculators/calc.js 머리말 참고).
 *
 * 요율(data/<id>.json)은 화면에 data-rates 로 넣어 추가 요청 없이 계산한다.
 * 스크립트·스타일은 계산기가 들어간 페이지에서만 불러온다.
 *
 * 앱 계산기 (12/1 운영자 '디딤돌을 퍼스트랩에 글로'): defs 대신 calculators/apps/<id>/index.html 이 있으면 그 화면을 iframe 으로 넣는다.
 * 원본이 다른 저장소에 있는 큰 계산기용 — 디딤돌대출 계산기는 사주데이 toss-didim 을 `npm run build:firstlab` 으로 만든 것 (apps/<id>/app.json 에 원본).
 * 코드를 두 벌로 두지 않으려고 옮겨 쓰지 않는다. 같은 [firstlab_calc id] 라 독립 검수(calc:<id>)·계산기 홈 등 관문은 그대로 적용.
 * 높이·상담은 같은 출처 postMessage: {source:'firstlab-app', type:'height'|'consult'} → 높이 맞춤 / 글의 법무사 문의 상자(first-lab-consult.php) 열기.
 */

defined( 'ABSPATH' ) || exit;

function firstlab_calc_path( string $rel = '' ): string {
	return get_stylesheet_directory() . '/calculators' . $rel;
}

function firstlab_calc_url( string $rel = '' ): string {
	return get_stylesheet_directory_uri() . '/calculators' . $rel;
}

/** 파일이 바뀌면 주소가 바뀌어 브라우저·서버 캐시(30일)를 새로 받게 한다. */
function firstlab_calc_enqueue( string $handle, string $rel, array $deps = array() ): void {
	$version = (string) filemtime( firstlab_calc_path( $rel ) );
	if ( str_ends_with( $rel, '.css' ) ) {
		wp_enqueue_style( $handle, firstlab_calc_url( $rel ), $deps, $version );
	} else {
		wp_enqueue_script( $handle, firstlab_calc_url( $rel ), $deps, $version, true );
	}
}

/**
 * 계산기 요율 JSON. "links"(결과 행의 관련 글 주소)가 있으면 지금 공개된 글·페이지 주소만 남긴다 —
 * 대기열의 초안·예약 글 주소를 그대로 넣으면 방문자에게 404 가 보인다 (11/5 혜택 찾기: 관련 글 3편 모두 아직 비공개).
 */
function firstlab_calc_rates( string $rel ): string {
	$raw  = (string) file_get_contents( firstlab_calc_path( $rel ) );
	$data = json_decode( $raw, true );
	if ( ! is_array( $data ) || empty( $data['links'] ) || ! is_array( $data['links'] ) ) {
		return $raw;
	}
	foreach ( $data['links'] as $key => $path ) {
		$slug = trim( (string) $path, '/' );
		$post = '' === $slug ? null : get_page_by_path( $slug, OBJECT, array( 'post', 'page' ) );
		if ( ! $post || 'publish' !== get_post_status( $post ) ) {
			unset( $data['links'][ $key ] );
		}
	}
	return (string) wp_json_encode( $data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
}

/** 앱 계산기 iframe (+ 한 페이지에 한 번만 메시지 받는 스크립트). 앱이 없으면 ''. */
function firstlab_calc_app( string $id ): string {
	$index = "/apps/$id/index.html";
	if ( '' === $id || ! is_readable( firstlab_calc_path( $index ) ) ) {
		return '';
	}
	$meta  = json_decode( (string) @file_get_contents( firstlab_calc_path( "/apps/$id/app.json" ) ), true );
	$title = is_array( $meta ) && ! empty( $meta['title'] ) ? (string) $meta['title'] : '계산기';
	$src   = add_query_arg( 'v', (string) filemtime( firstlab_calc_path( $index ) ), firstlab_calc_url( $index ) );   // 다시 만들면 새로 받게
	$html  = sprintf(
		'<div class="firstlab-app"><iframe src="%s" title="%s" data-app="%s" style="display:block;width:100%%;height:%dpx;border:0" scrolling="no"></iframe>'
		. '<noscript>계산기는 자바스크립트를 켜야 동작합니다.</noscript></div>',
		esc_url( $src ),
		esc_attr( $title ),
		esc_attr( $id ),
		// 처음 높이 = 휴대폰에서 잰 앱 전체 높이 (app.json height) — 높이 맞춤 스크립트가 늦거나 못 돌아도 안쪽 스크롤 없이 다 보이게
		// (12/1 운영자 '글 안에서 계산기만 스크롤된다': 760px 로 시작해 휴대폰에서 안쪽 스크롤)
		max( 760, min( 6000, (int) ( is_array( $meta ) ? ( $meta['height'] ?? 0 ) : 0 ) ) )
	);
	static $listening = false;
	if ( ! $listening ) {
		$listening = true;
		$html     .= firstlab_calc_app_script();
	}
	return $html;
}

/** 앱 iframe 의 메시지 받기: 높이 맞춤, 상담 배너 → 글의 문의 상자 열기 (같은 출처·우리 iframe 이 보낸 것만). */
function firstlab_calc_app_script(): string {
	return <<<'JS'
<style>
/* 휴대폰: 글 여백 밖으로 화면 폭을 꽉 채움 (12/1 운영자 '양옆 여백 때문에 너무 짜부') */
/* 테마(블록 constrained)가 본문 블록 좌우 margin 을 !important 로 고정 → margin 대신 transform 으로 가운데 (12/1 margin 으로 했다가 오른쪽으로 절반 밀림) */
@media (max-width: 640px) { .firstlab-app { width: 100vw; max-width: none !important; position: relative; left: 50%; transform: translateX(-50%); } }
</style>
<script>
(function(){
  // 높이 맞춤을 앱의 알림에만 기대지 않고 글 화면이 직접 잰다 (같은 출처라 읽을 수 있음) —
  // 12/1 운영자 '글 안에 계산기가 왜 또 스크롤이 되지': 알림만으로는 실제 화면에서 높이가 안 맞음
  var INNER_CSS = 'html.embed #app{padding-left:10px;padding-right:10px}';
  function fit(frame){
    try {
      var doc = frame.contentDocument;
      if (!doc || !doc.body) return;
      if (!doc.getElementById('fl-embed-css')) {
        var st = doc.createElement('style'); st.id = 'fl-embed-css'; st.textContent = INNER_CSS;
        (doc.head || doc.documentElement).appendChild(st);
      }
      // 문서 높이(scrollHeight)는 칸 높이보다 작아지지 않아 처음 높이가 크면 줄지 않음 → 내용(body) 높이로
      var h = Math.ceil(doc.body.getBoundingClientRect().height);
      var full = doc.documentElement.scrollHeight;   // 칸 밖으로 넘치는 내용까지 (embed-fit.js 와 같음)
      if (full > frame.clientHeight + 1) h = Math.max(h, full);
      if (h > 200 && h < 20000 && frame.style.height !== h + 'px') frame.style.height = h + 'px';
    } catch (err) {}
  }
  function watch(frame){
    if (frame.dataset.flWatch) return;
    frame.dataset.flWatch = '1';
    frame.addEventListener('load', function(){
      fit(frame);
      try { new ResizeObserver(function(){ fit(frame); }).observe(frame.contentDocument.body); } catch (err) {}
    });
    fit(frame);
  }
  function all(){ Array.prototype.forEach.call(document.querySelectorAll('.firstlab-app iframe'), function(f){ watch(f); fit(f); }); }
  all();
  // 휴대폰 브라우저가 load·크기 변화 알림을 놓쳐도 맞도록 1초마다 다시 잼 (12/1 운영자 휴대폰에서 안쪽 스크롤 —
  // 안쪽 스크롤을 껐으니(scrolling=no) 결과를 펼쳐 길어져도 잘리지 않게 계속 봄. 높이 읽기만이라 가벼움)
  setInterval(all, 1000);
  document.addEventListener('DOMContentLoaded', all);
  window.addEventListener('load', all);
  window.addEventListener('resize', all);
  window.addEventListener('message', function(e){
    var d = e.data || {};
    if (e.origin !== location.origin || d.source !== 'firstlab-app') return;
    var frame = Array.prototype.find.call(document.querySelectorAll('.firstlab-app iframe'), function(f){ return f.contentWindow === e.source; });
    if (!frame) return;
    if (d.type === 'height' && d.height > 200 && d.height < 20000) { frame.style.height = Math.ceil(d.height) + 'px'; return; }
    if (d.type !== 'consult') return;
    var box = document.querySelector('.fl-consult');
    var form = box && box.querySelector('form[data-fl-consult]');
    if (!form) return;   // 문의 상자가 없는 화면 → 답하지 않으면 앱이 자기 문의창을 띄움
    var details = box.querySelector('details'); if (details) details.open = true;
    var price = form.elements['price'];
    if (price && !price.value && typeof d.price === 'string') price.value = d.price.slice(0, 30);
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    e.source.postMessage({ source: 'firstlab-page', type: 'consult-ok' }, location.origin);
  });
})();
</script>
JS;
}

add_shortcode(
	'firstlab_calc',
	static function ( $atts ): string {
		$id   = sanitize_key( (string) ( $atts['id'] ?? '' ) );
		$def  = "/defs/$id.js";
		$data = "/data/$id.json";
		if ( '' !== $id && ! is_readable( firstlab_calc_path( $def ) ) && '' !== ( $app = firstlab_calc_app( $id ) ) ) {
			return $app;
		}
		if ( '' === $id || ! is_readable( firstlab_calc_path( $def ) ) || ! is_readable( firstlab_calc_path( $data ) ) ) {
			return ''; // 없는 계산기는 조용히 생략 (글은 그대로 보임)
		}
		firstlab_calc_enqueue( 'firstlab-calc', '/calc.css' );
		firstlab_calc_enqueue( 'firstlab-calc', '/calc.js' );
		firstlab_calc_enqueue( "firstlab-calc-$id", $def, array( 'firstlab-calc' ) );

		return sprintf(
			'<div class="firstlab-calc" data-calc="%s" data-rates="%s"><noscript>계산기는 자바스크립트를 켜야 동작합니다.</noscript></div>',
			esc_attr( $id ),
			esc_attr( firstlab_calc_rates( $data ) )
		);
	}
);
