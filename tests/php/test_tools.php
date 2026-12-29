<?php
/* first-lab-tools.php 를 워드프레스 없이 돌려 결과를 JSON 으로 (tests/test_tools.py 가 읽음). */
define( 'ABSPATH', __DIR__ );
$THEME = dirname( __DIR__, 2 ) . '/wordpress/themes/first-lab';
$GLOBALS['db']      = array( 'posts' => array(), 'options' => array(), 'writes' => 0 );
$GLOBALS['current'] = '';

function get_stylesheet_directory() { return $GLOBALS['THEME']; }
function get_stylesheet_directory_uri() { return 'https://x.test/theme'; }
function home_url( $p = '' ) { return 'https://x.test' . $p; }
function esc_url( $u ) { return $u; }
function esc_html( $s ) { return htmlspecialchars( $s, ENT_QUOTES ); }
function esc_attr( $s ) { return htmlspecialchars( $s, ENT_QUOTES ); }
function wp_strip_all_tags( $s ) { return trim( strip_tags( $s ) ); }
function wp_json_encode( $d, $f = 0 ) { return json_encode( $d, $f ); }
function is_page() { return '' !== $GLOBALS['current']; }
function get_queried_object() { return (object) array( 'post_name' => $GLOBALS['current'] ); }
function wp_installing() { return false; }
function get_option( $k, $d = null ) { return $GLOBALS['db']['options'][ $k ] ?? $d; }
function update_option( $k, $v ) { $GLOBALS['db']['options'][ $k ] = $v; }
function get_page_by_path( $slug ) {
	foreach ( $GLOBALS['db']['posts'] as $p ) {
		if ( $p->post_name === $slug ) { return $p; }
	}
	return null;
}
function get_post_status( $id ) { return $GLOBALS['db']['posts'][ $id ]->post_status ?? false; }
function wp_insert_post( $a ) {
	$id = $a['ID'] ?? count( $GLOBALS['db']['posts'] ) + 1;
	$GLOBALS['db']['posts'][ $id ] = (object) ( array( 'ID' => $id ) + $a );
	$GLOBALS['db']['writes']++;
	return $id;
}
function wp_trash_post( $id ) { $GLOBALS['db']['posts'][ $id ]->post_status = 'trash'; }
function wp_update_post( $a ) { return wp_insert_post( $a ); }

require dirname( __DIR__, 2 ) . '/wordpress/mu-plugins/first-lab-tools.php';

$out = array( 'pages' => firstlab_tool_pages(), 'html' => array(), 'schema' => array(), 'other' => null, 'sync' => array() );
foreach ( array_keys( $out['pages'] ) as $slug ) {
	$GLOBALS['current']      = $slug;
	$out['html'][ $slug ]    = firstlab_tool_render();
	$out['schema'][ $slug ]  = firstlab_tool_schema( $slug, "https://x.test/$slug/" );
}
$GLOBALS['current'] = 'about';
$out['other']       = firstlab_tool_render();

$db = &$GLOBALS['db'];
firstlab_tools_sync();
$out['sync']['first'] = array( $db['writes'], array_values( array_map( static fn( $p ) => $p->post_name . ':' . $p->post_status, $db['posts'] ) ) );
firstlab_tools_sync();
$out['sync']['same'] = $db['writes'];                      // 그대로면 아무것도 안 씀
$db['options']['firstlab_tool_pages']['hash'] = 'old';
firstlab_tools_sync();
$out['sync']['changed'] = array( $db['writes'], count( $db['posts'] ) ); // 바뀌면 고치기만, 새로 안 만듦
// 없앤 주소: 우리가 만든 페이지만 휴지통으로
$ids = $db['options']['firstlab_tool_pages']['ids'];
foreach ( array( 'pdf-merge' => '[firstlab_tool]', 'pdf-split' => '손으로 쓴 글' ) as $slug => $content ) {
	$ids[ $slug ] = wp_insert_post( array( 'post_name' => $slug, 'post_status' => 'publish', 'post_content' => $content ) );
}
$db['options']['firstlab_tool_pages'] = array( 'hash' => 'old', 'ids' => $ids );
firstlab_tools_sync();
$out['sync']['removed'] = array( $db['posts'][ $ids['pdf-merge'] ]->post_status, $db['posts'][ $ids['pdf-split'] ]->post_status );
unset( $db['posts'][ $ids['pdf-merge'] ], $db['posts'][ $ids['pdf-split'] ] );
$db['options']['firstlab_tool_pages']['hash'] = 'old';
$db['posts'][1]->post_name   = 'x__trashed'; // 첫 페이지를 버림
$db['posts'][1]->post_status = 'trash';
firstlab_tools_sync();
$out['sync']['trashed'] = array( $db['posts'][1]->post_status, count( $db['posts'] ) ); // 관리자가 버린 것은 되살리지 않음
$GLOBALS['db'] = array( 'posts' => array( 900 => (object) array( 'ID' => 900, 'post_name' => 'estimate', 'post_status' => 'publish', 'post_content' => '다른 글' ) ), 'options' => array(), 'writes' => 0 );
firstlab_tools_sync();
$out['sync']['taken'] = $GLOBALS['db']['posts'][900]->post_content; // 같은 주소의 다른 페이지를 덮어쓰지 않음
echo json_encode( $out, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
