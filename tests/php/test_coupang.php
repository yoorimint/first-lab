<?php
// 쿠팡 파트너스 위젯 자리 (tests/test_coupang.py 가 실행). 워드프레스 없이 쓰는 함수만.
define( 'ABSPATH', '/' );
require $argv[1];
$fails = array();
function check( string $name, bool $ok ) { global $fails; if ( ! $ok ) { $fails[] = $name; } }

$spec = array( 'enabled' => true, 'posts' => array( 1262 ), 'tracking_code' => 'AF0866991', 'widgets' => array( 11, 22, 33 ) );
check( '정한 글만', firstlab_coupang_on( $spec, 1262 ) && ! firstlab_coupang_on( $spec, 999 ) );
check( 'all 이면 모든 글', firstlab_coupang_on( array_merge( $spec, array( 'posts' => 'all' ) ), 999 ) );
$w = firstlab_coupang_widget( $spec, 11 );
check( '쿠팡 코드', str_contains( $w, 'https://ads-partners.coupang.com/g.js' ) && str_contains( $w, '"trackingCode":"AF0866991"' ) && str_contains( $w, '"id":11' ) );

$html = '<p>첫 문단</p><p>둘</p><h2>A</h2><p>a</p><h2>B</h2><p>b</p><h2>C</h2><p>c</p><h2>D</h2><p>d</p>';
$out  = firstlab_coupang_place( $html, array( '[T]', '[M]', '[E]' ) );
check( '목차 없으면 첫 소제목 위', str_contains( $out, "<p>둘</p>[T]\n<h2>A</h2>" ) );
$toc = firstlab_coupang_place( '<p>요약</p><nav class="firstlab-toc">목차</nav><h2>A</h2><p>a</p>', array( '[T]' ) );
check( '목차 바로 위', str_contains( $toc, "<p>요약</p>[T]\n<nav class=\"firstlab-toc\">" ) );
check( '가운데 소제목 앞', str_contains( $out, "<p>b</p>[M]\n<h2>C</h2>" ) );
check( '본문 끝', str_ends_with( $out, '<p>d</p>[E]' ) );
check( '하나씩만', 1 === substr_count( $out, '[T]' ) && 1 === substr_count( $out, '[M]' ) && 1 === substr_count( $out, '[E]' ) );
check( '문단이 적으면 가운데는 끝에', str_ends_with( firstlab_coupang_place( '<p>하나</p><p>둘</p>', array( '[T]', '[M]', '[E]' ) ), '[M][E]' ) );
$dated = firstlab_coupang_place( '<p class="firstlab-updated">작성 12월 15일</p><p class="fl-hub-link">모아 보기</p><p>한눈에 보기</p><p>더</p>', array( '[T]' ) );
check( '작성일·모아 보기 줄 말고 본문 첫 문단 아래', str_contains( $dated, "<p>한눈에 보기</p>\n[T]" ) );
check( '소제목 없으면 가운데 문단 뒤', str_contains( firstlab_coupang_place( '<p>1</p><p>2</p><p>3</p><p>4</p>', array( '[T]', '[M]', '[E]' ) ), "<p>3</p>\n[M]" ) );

echo $fails ? 'FAIL: ' . implode( ', ', $fails ) . "\n" : "OK\n";
exit( $fails ? 1 : 0 );
