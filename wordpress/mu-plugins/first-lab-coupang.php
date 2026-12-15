<?php
/**
 * Plugin Name: First Lab - 쿠팡 파트너스 위젯
 * Description: 정해 둔 글에 쿠팡 파트너스 위젯 3개를 넣는다 — 목차 위·본문 중간·본문 끝. 저장된 글은 그대로, 화면에서만.
 *
 * 12/15 운영자 '애드센스 때려치우고 쿠파스 링크나 넣자 … 글 상단 첫문단 아래 하나 중단에 하나 하단에 하나'.
 * - 설정: 테마 coupang.json (켜기·글 번호 목록 또는 "all"·위젯 번호 3개·추적 코드). 글을 늘리려면 posts 만 고친다.
 * - 대가성 문구는 넣지 않음 (12/15 운영자 결정).
 */
defined( 'ABSPATH' ) || exit;

/** coupang.json → 설정. 꺼져 있거나 위젯이 없으면 null. */
function firstlab_coupang_spec(): ?array {
	static $spec = false;
	if ( false !== $spec ) {
		return $spec;
	}
	$spec = null;
	$file = function_exists( 'get_stylesheet_directory' ) ? get_stylesheet_directory() . '/coupang.json' : '';
	$data = $file && is_file( $file ) ? json_decode( (string) file_get_contents( $file ), true ) : null;
	if ( is_array( $data ) && ! empty( $data['enabled'] ) && ! empty( $data['widgets'] ) && ! empty( $data['tracking_code'] ) ) {
		$spec = $data;
	}
	return $spec;
}

/** 이 글에 넣는지 (posts 가 "all" 이면 모든 글). */
function firstlab_coupang_on( array $spec, int $post_id ): bool {
	$posts = $spec['posts'] ?? array();
	return 'all' === $posts || in_array( $post_id, array_map( 'intval', (array) $posts ), true );
}

/** 위젯 하나 (쿠팡이 준 코드 그대로 — g.js 가 스크립트 자리에 광고 틀을 만든다). */
function firstlab_coupang_widget( array $spec, int $id ): string {
	$opts = array(
		'id'           => $id,
		'template'     => (string) ( $spec['template'] ?? 'carousel' ),
		'trackingCode' => (string) $spec['tracking_code'],
		'width'        => (string) ( $spec['width'] ?? 300 ),
		'height'       => (string) ( $spec['height'] ?? 300 ),
		'tsource'      => '',
	);
	return '<div class="fl-coupang" style="margin:28px auto;text-align:center;max-width:100%;overflow:hidden">'
		. '<script src="https://ads-partners.coupang.com/g.js"></script>'
		. '<script>new PartnersCoupang.G(' . json_encode( $opts, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ) . ');</script></div>';
}

/**
 * 본문 첫 문단(</p>)이 끝나는 자리. 앞에 붙는 작성일 줄(firstlab-updated)·주제 모음 줄(fl-*)은 문단으로 치지 않음
 * (12/15: 작성일 줄 바로 아래에 붙어 '한눈에 보기' 요약 상자 위로 올라감). 없으면 null.
 */
function firstlab_coupang_first_para_end( string $html ): ?int {
	if ( ! preg_match_all( '/<p\b([^>]*)>/i', $html, $m, PREG_OFFSET_CAPTURE ) ) {
		return null;
	}
	foreach ( $m[0] as $i => $open ) {
		if ( preg_match( '/class="[^"]*(?:firstlab-updated|\bfl-)/', $m[1][ $i ][0] ) ) {
			continue;
		}
		$close = stripos( $html, '</p>', $open[1] );
		return false === $close ? null : $close + 4;
	}
	return null;
}

/**
 * 본문에 위젯 3개 자리 잡기: [0] 목차 바로 위(없으면 첫 소제목 위, 그것도 없으면 첫 문단 아래), [1] 본문 가운데 소제목(h2) 앞 — 소제목이 2개 미만이면 가운데 문단 뒤, [2] 본문 끝.
 * 위젯이 3개보다 적으면 있는 만큼만 (위 순서대로).
 */
function firstlab_coupang_place( string $html, array $boxes ): string {
	$top = $boxes[0] ?? '';
	$mid = $boxes[1] ?? '';
	$end = $boxes[2] ?? '';
	if ( '' !== $mid ) {
		preg_match_all( '/<h2\b/i', $html, $m, PREG_OFFSET_CAPTURE );
		$h2 = $m[0];
		if ( count( $h2 ) >= 2 ) {
			$pos  = $h2[ intdiv( count( $h2 ), 2 ) ][1];
			$html = substr( $html, 0, $pos ) . $mid . "\n" . substr( $html, $pos );
		} else {
			preg_match_all( '/<\/p>/i', $html, $p, PREG_OFFSET_CAPTURE );
			if ( count( $p[0] ) >= 3 ) {
				$pos  = $p[0][ intdiv( count( $p[0] ), 2 ) ][1] + 4;
				$html = substr( $html, 0, $pos ) . "\n" . $mid . substr( $html, $pos );
			} else {
				$end = $mid . $end;   // 문단이 너무 적으면 끝에 같이
			}
		}
	}
	if ( '' !== $top ) {
		// 맨 위: 목차 바로 위 (12/15 운영자 '상단을 목차 위에 두는 게 자연스럽지 않나') → 목차가 없으면 첫 소제목 위 → 소제목도 없으면 첫 문단 아래
		$at = stripos( $html, '<nav class="firstlab-toc"' );
		if ( false === $at ) {
			$at = stripos( $html, '<h2' );
		}
		if ( false !== $at ) {
			$html = substr( $html, 0, $at ) . $top . "\n" . substr( $html, $at );
		} else {
			$first = firstlab_coupang_first_para_end( $html );
			$html  = null === $first ? $top . $html : substr( $html, 0, $first ) . "\n" . $top . substr( $html, $first );
		}
	}
	return $html . $end;
}

if ( function_exists( 'add_filter' ) ) {
	add_filter(
		'the_content',
		static function ( $content ) {
			if ( ! is_singular( 'post' ) || ! in_the_loop() || ! is_main_query() ) {
				return $content;
			}
			$spec = firstlab_coupang_spec();
			if ( null === $spec || ! firstlab_coupang_on( $spec, (int) get_the_ID() ) ) {
				return $content;
			}
			$boxes = array();
			foreach ( array_slice( array_map( 'intval', (array) $spec['widgets'] ), 0, 3 ) as $id ) {
				$boxes[] = firstlab_coupang_widget( $spec, $id );
			}
			return firstlab_coupang_place( (string) $content, $boxes );
		},
		9 // 블록 본문이 만들어진 뒤, 관련 글·작성자 상자(10)·글 흐름(15)·상담(16)보다 먼저 — '본문 끝' 위젯이 관련 글 목록 위에 오게
	);
}
