<?php
// 상담 문의 검사·배너 (tests/test_consult.py::ConsultPhpTest 가 실행). 워드프레스 없이 쓰는 함수만 흉내.
define( 'ABSPATH', '/' );
define( 'HOUR_IN_SECONDS', 3600 );
define( 'DAY_IN_SECONDS', 86400 );
function add_action() {}
function add_filter() {}
function wp_strip_all_tags( $s ) { return strip_tags( (string) $s ); }
function esc_html( $s ) { return htmlspecialchars( (string) $s, ENT_QUOTES ); }
function esc_attr( $s ) { return htmlspecialchars( (string) $s, ENT_QUOTES ); }
function wp_json_encode( $v ) { return json_encode( $v, JSON_UNESCAPED_UNICODE ); }
require $argv[1];

$fails = array();
function check( string $name, bool $ok ) { global $fails; if ( ! $ok ) { $fails[] = $name; } }

// 전화번호
check( '휴대폰 하이픈', '01012345678' === firstlab_consult_phone( '010-1234-5678' ) );
check( '서울 지역번호', '0212345678' === firstlab_consult_phone( '02) 1234-5678' ) );
check( '잘못된 번호', '' === firstlab_consult_phone( '12345' ) && '' === firstlab_consult_phone( '0101234567890' ) );
check( '보여 주기 꼴', '010-1234-5678' === firstlab_consult_phone_view( '01012345678' ) && '02-1234-5678' === firstlab_consult_phone_view( '0212345678' ) );

// 검사: 숨은 칸·빠른 제출·동의·전화·내용
$ok_in = array( 'name' => '<b>홍길동</b>', 'phone' => '010-1234-5678', 'address' => '서울 강남구 가나로 1', 'price' => '5억원', 'service' => '상속', 'text' => '상속 등기 절차가 궁금합니다', 'agree' => true, 'elapsed' => 5000, 'website' => '' );
list( $row, $err ) = firstlab_consult_validate( $ok_in, array( '등기', '상속' ) );
check( '정상 접수', '' === $err && '01012345678' === $row['phone'] && '홍길동' === $row['name'] && '상속' === $row['service'] );
check( '숨은 칸 채움 = 기계', '' !== firstlab_consult_validate( array_merge( $ok_in, array( 'website' => 'x' ) ), array() )[1] );
check( '너무 빠름 = 기계', '' !== firstlab_consult_validate( array_merge( $ok_in, array( 'elapsed' => 500 ) ), array() )[1] );
check( '동의 안 함', '' !== firstlab_consult_validate( array_merge( $ok_in, array( 'agree' => false ) ), array() )[1] );
check( '전화 틀림', '' !== firstlab_consult_validate( array_merge( $ok_in, array( 'phone' => '123' ) ), array() )[1] );
check( '내용 너무 짧음', '' !== firstlab_consult_validate( array_merge( $ok_in, array( 'text' => '네' ) ), array() )[1] );

// 구입하는 주택 주소·매매금액 (12/1 운영자 — 필수): 비면 안 받고, 적으면 태그·줄바꿈을 지우고 길이를 자른다
check( '주소 없으면 안 받음', str_contains( firstlab_consult_validate( array_merge( $ok_in, array( 'address' => '' ) ), array() )[1], '주택 주소' ) );
check( '주소가 너무 짧아도 안 받음', '' !== firstlab_consult_validate( array_merge( $ok_in, array( 'address' => '서울' ) ), array() )[1] );
check( '주소가 태그·공백뿐이면 안 받음', '' !== firstlab_consult_validate( array_merge( $ok_in, array( 'address' => "<b> </b>\n  " ) ), array() )[1] );
check( '매매금액 없으면 안 받음', str_contains( firstlab_consult_validate( array_merge( $ok_in, array( 'price' => '  ' ) ), array() )[1], '매매금액' ) );
// 근저당 말소(no_price): 매매금액을 받지 않음 — 비어도 접수, 보내와도 버림, 저장 글에 금액 줄 없음 (12/1 운영자)
$np  = array( '소유권 이전 등기', '근저당 말소' );
$rel = firstlab_consult_validate( array_merge( $ok_in, array( 'service' => '근저당 말소', 'price' => '' ) ), $np, array( '근저당 말소' ) );
check( '말소: 금액 없이 접수', '' === $rel[1] && '' === $rel[0]['price'] );
check( '말소: 보내온 금액은 버림', '' === firstlab_consult_validate( array_merge( $ok_in, array( 'service' => '근저당 말소', 'price' => '5억' ) ), $np, array( '근저당 말소' ) )[0]['price'] );
check( '말소: 저장 글에 매매금액 줄 없음 · 주소 줄은 있음', ! str_contains( firstlab_consult_body( $rel[0] ), '매매금액' ) && str_contains( firstlab_consult_body( $rel[0] ), '주택 주소: 서울 강남구 가나로 1' ) );
check( '말소도 주소는 필수', '' !== firstlab_consult_validate( array_merge( $ok_in, array( 'service' => '근저당 말소', 'address' => '' ) ), $np, array( '근저당 말소' ) )[1] );
check( '말소 아닌 분야는 금액 필수', '' !== firstlab_consult_validate( array_merge( $ok_in, array( 'service' => '소유권 이전 등기', 'price' => '' ) ), $np, array( '근저당 말소' ) )[1] );
check( '목록 밖 분야(기타로 바뀜)는 금액 필수', '' !== firstlab_consult_validate( array_merge( $ok_in, array( 'service' => '해킹', 'price' => '' ) ), $np, array( '근저당 말소' ) )[1] );
check( '금액 안 받는 분야: services 에 없는 이름은 무시', array( '근저당 말소' ) === firstlab_consult_no_price( array( 'services' => $np, 'no_price' => array( '근저당 말소', '없는 분야' ) ) ) );
check( '칸이 아예 없는 요청(예전 화면)도 안 받음', '' !== firstlab_consult_validate( array_diff_key( $ok_in, array( 'address' => 1, 'price' => 1 ) ), array() )[1] );
$home = firstlab_consult_validate( array_merge( $ok_in, array( 'address' => "<i>인천 서구</i>\n가나로 12   101동", 'price' => ' 4억 5,000만 원 ' ) ), array( '상속' ) )[0];
check( '주소: 태그·줄바꿈 정리', '인천 서구 가나로 12 101동' === $home['address'] );
check( '금액: 앞뒤 공백 정리', '4억 5,000만 원' === $home['price'] );
$body = firstlab_consult_body( $home );
check( '저장 글에 주소·금액 줄', str_contains( $body, "\n주택 주소: 인천 서구 가나로 12 101동\n매매금액: 4억 5,000만 원\n\n" ) && str_contains( $body, '연락처: 010-1234-5678' ) );
$long = firstlab_consult_validate( array_merge( $ok_in, array( 'address' => str_repeat( '가', 300 ), 'price' => str_repeat( '9', 300 ) ) ), array() )[0];
check( '주소·금액 길이 제한', FIRSTLAB_CONSULT_ADDR_MAX === mb_strlen( $long['address'] ) && FIRSTLAB_CONSULT_PRICE_MAX === mb_strlen( $long['price'] ) );
check( '목록 밖 분야는 기타', '기타' === firstlab_consult_validate( array_merge( $ok_in, array( 'service' => '해킹' ) ), array( '등기' ) )[0]['service'] );

// 붙일 글 고르기
$spec = array( 'match' => array( 'all' => false, 'tags' => array( '상속' ), 'keywords' => array( '등기' ) ) );
check( '태그로', firstlab_consult_matches( $spec, '아무 글', array( '상속' ) ) );
check( '제목으로', firstlab_consult_matches( $spec, '부동산 등기 비용', array() ) );
check( '해당 없음', ! firstlab_consult_matches( $spec, '연차수당 계산', array( '근로' ) ) );
check( '전체', firstlab_consult_matches( array( 'match' => array( 'all' => true ) ), '연차', array() ) );

// 배너: 전화 링크·동의문(보관 기간)·숨은 칸
$box = firstlab_consult_box( array( 'office' => array( 'name' => '가나법무사사무소', 'phone' => '02-123-4567', 'area' => '서울 강남', 'hours' => '평일 9~18시' ), 'services' => array( '등기', '상속' ) ) );
check( '전화 링크', str_contains( $box, 'href="tel:021234567"' ) );
check( '동의문 보관 기간', str_contains( $box, '접수 후 ' . FIRSTLAB_CONSULT_RETAIN_DAYS . '일 뒤 자동 삭제' ) && str_contains( $box, '받는 곳: 가나법무사사무소' ) );
check( '숨은 칸', str_contains( $box, 'name="website"' ) );
check( '주택 주소·매매금액 칸 (필수 표시)', str_contains( $box, '구입하는 주택 주소 (필수)<input name="address"' ) && str_contains( $box, '매매금액 (필수)<input name="price"' ) && ! str_contains( $box, '(선택)<input name="address"' ) );
$rbox = firstlab_consult_box( array( 'office' => array( 'name' => '가나법무사사무소', 'phone' => '' ), 'services' => array( '등기', '근저당 말소' ), 'no_price' => array( '근저당 말소' ) ) );
check( '폼에 금액 안 받는 분야 목록', str_contains( $rbox, 'data-no-price="[&quot;근저당 말소&quot;]"' ) && str_contains( $rbox, 'class="fl-consult-price"' ) );
$src = (string) file_get_contents( $argv[1] );
check( '숨긴 칸이 CSS 에 덮이지 않음', str_contains( $src, '.fl-consult-form label[hidden]{display:none}' ) );
check( '화면: 분야 바꾸면 금액 칸 숨김 · 숨기면 금액을 안 보냄', str_contains( $src, "addEventListener('change', syncPrice)" ) && str_contains( $src, "price:skipPrice() ? '' : el['price'].value" ) );
check( '동의문에 주소·매매금액 항목', str_contains( $box, '구입하는 주택 주소·매매금액, 문의 분야' ) );
check( '보내는 값에 주소·매매금액', str_contains( $src, "address:el['address'].value, price:" ) );
check( '퍼스트랩은 상담 안 함 안내', str_contains( $box, '퍼스트랩은 상담을 하지 않으며' ) );
$nophone = firstlab_consult_box( array( 'office' => array( 'name' => '가나법무사사무소', 'phone' => '' ), 'services' => array( '등기' ) ) );
check( '전화 없으면 전화 줄 없음', ! str_contains( $nophone, 'tel:' ) && str_contains( $nophone, 'data-fl-consult' ) );

// 전화 안내는 사무실 번호가 있을 때만, 번호와 함께 (12/1 운영자 '급하면 어디 전화하는데?' — 번호 없이 '전화 주세요'만 나왔음)
check( '번호 없으면 전화 안내 없음', '' === firstlab_consult_call_hint( array( 'office' => array( 'name' => '가', 'phone' => '' ) ) ) );
check( '번호 있으면 번호와 함께', ' 급하면 전화 주세요: 02-123-4567' === firstlab_consult_call_hint( array( 'office' => array( 'phone' => '021234567' ) ) ) );
$src_all = (string) file_get_contents( $argv[1] );
$code_only = (string) preg_replace( array( '#/\*.*?\*/#s', '#//[^\n]*#' ), '', $src_all );   // 주석 뺀 코드
check( '번호 없이 전화하라는 고정 문구 없음 (전화 안내는 call_hint 한 곳에서만)', 1 === substr_count( $code_only, '전화 주세요' ) && 0 === substr_count( $code_only, '전화로 문의' ) );

echo $fails ? 'FAIL: ' . implode( ', ', $fails ) . "\n" : "OK\n";
exit( $fails ? 1 : 0 );
