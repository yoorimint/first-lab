<?php
// 앱 계산기 (calculators/apps/<id>/index.html → iframe) — tests/test_calc_app.py 가 실행. 워드프레스 없이 쓰는 함수만 흉내.
define( 'ABSPATH', '/' );
$GLOBALS['theme'] = $argv[2];   // 테마 폴더 (임시 복사본)
$GLOBALS['shortcodes'] = array();
function get_stylesheet_directory() { return $GLOBALS['theme']; }
function get_stylesheet_directory_uri() { return 'https://first-lab.kr/wp-content/themes/first-lab'; }
function add_shortcode( $tag, $fn ) { $GLOBALS['shortcodes'][ $tag ] = $fn; }
function sanitize_key( $s ) { return preg_replace( '/[^a-z0-9_\-]/', '', strtolower( (string) $s ) ); }
function esc_url( $s ) { return htmlspecialchars( (string) $s, ENT_QUOTES ); }
function esc_attr( $s ) { return htmlspecialchars( (string) $s, ENT_QUOTES ); }
function add_query_arg( $k, $v, $url ) { return $url . ( str_contains( $url, '?' ) ? '&' : '?' ) . $k . '=' . $v; }
function wp_enqueue_style() {}
function wp_enqueue_script() {}
require $argv[1];

$fails = array();
function check( string $name, bool $ok ) { global $fails; if ( ! $ok ) { $fails[] = $name; } }
$calc = $GLOBALS['shortcodes']['firstlab_calc'];

$one = $calc( array( 'id' => 'didimdol' ) );
check( '앱 계산기는 iframe', 1 === preg_match( '#<iframe src="https://first-lab\.kr/wp-content/themes/first-lab/calculators/apps/didimdol/index\.html\?v=\d+"#', $one ) );
check( 'iframe 제목은 app.json', str_contains( $one, 'title="디딤돌대출 계산기' ) );
check( '메시지 받는 스크립트: 같은 출처·우리 iframe 만', str_contains( $one, 'e.origin !== location.origin' ) && str_contains( $one, 'f.contentWindow === e.source' ) );
check( '상담: 글의 문의 상자 열고 답함 (없으면 답 안 함)', str_contains( $one, ".fl-consult" ) && str_contains( $one, "type: 'consult-ok'" ) && str_contains( $one, 'if (!form) return;' ) );
check( '높이는 터무니없는 값 거름', str_contains( $one, 'd.height > 200 && d.height < 20000' ) );
$two = $calc( array( 'id' => 'didimdol' ) );
check( '스크립트는 한 페이지에 한 번', str_contains( $two, '<iframe' ) && ! str_contains( $two, '<script>' ) );
check( '없는 계산기는 조용히 생략', '' === $calc( array( 'id' => 'no-such-calc' ) ) && '' === $calc( array( 'id' => '' ) ) );
check( 'defs 가 있으면 보통 계산기 (앱 아님)', str_contains( $calc( array( 'id' => 'loan-repayment' ) ), 'class="firstlab-calc"' ) );

echo $fails ? 'FAIL: ' . implode( ', ', $fails ) . "\n" : "OK\n";
exit( $fails ? 1 : 0 );
