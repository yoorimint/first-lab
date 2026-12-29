<?php
// 두 기기 만나기 쪽지함: 번호·쪽지·막기 (tests/test_tools.py 가 'php -d sys_temp_dir=빈 폴더' 로 실행)
define( 'ABSPATH', '/' );
$_SERVER['REQUEST_METHOD'] = 'GET';
require $argv[1];

$fails = array();
function check( string $name, bool $ok ) { global $fails; if ( ! $ok ) { $fails[] = $name; } }
$ask  = static fn( array $a, string $from = '1.1.1.1' ) => firstlab_meet_answer( $a, $from );
$room = str_repeat( 'ab', 16 );

check( '빈 시험 폴더에서 시작', array() === glob( firstlab_meet_dir() . '/*' ) );
list( $s, $r ) = $ask( array( 'do' => 'open', 'room' => $room ) );
$code = $r['code'] ?? '';
check( '여섯 자리 번호', 200 === $s && 1 === preg_match( '/^\d{6}$/', $code ) );
check( '번호로 방 찾기', array( 200, array( 'room' => $room ) ) === $ask( array( 'do' => 'join', 'code' => $code ) ) );
$ask( array( 'do' => 'shut', 'room' => str_repeat( 'cd', 16 ), 'code' => $code ) );
check( '남의 방에서는 번호를 못 없앰', 200 === $ask( array( 'do' => 'join', 'code' => $code ) )[0] );
$ask( array( 'do' => 'shut', 'room' => $room, 'code' => $code ) );
check( '이어지면 번호가 없어짐', 404 === $ask( array( 'do' => 'join', 'code' => $code ) )[0] );

check( '아직 상대가 없음', array( 'box' => null ) === $ask( array( 'do' => 'swap', 'room' => $room, 'side' => 'host', 'box' => '{"id":"h"}' ) )[1] );
check( '상대 쪽지를 가져옴', array( 'box' => '{"id":"h"}' ) === $ask( array( 'do' => 'swap', 'room' => $room, 'side' => 'guest', 'box' => '{"id":"g"}' ) )[1] );
check( '보기만 해도 내 쪽지는 그대로', '{"id":"g"}' === $ask( array( 'do' => 'swap', 'room' => $room, 'side' => 'host' ) )[1]['box'] && '{"id":"h"}' === $ask( array( 'do' => 'swap', 'room' => $room, 'side' => 'guest' ) )[1]['box'] );
touch( firstlab_meet_dir() . '/' . $room . '-guest', time() - FIRSTLAB_MEET_LIFE - 5 );
check( '10분 지난 쪽지는 안 보임', null === $ask( array( 'do' => 'swap', 'room' => $room, 'side' => 'host' ) )[1]['box'] );
$ask( array( 'do' => 'open', 'room' => $room ) );
check( '지난 쪽지는 치워짐', ! file_exists( firstlab_meet_dir() . '/' . $room . '-guest' ) );

foreach ( array(
	'이상한 방 이름' => array( 'do' => 'swap', 'room' => '../../etc/passwd', 'side' => 'host', 'box' => 'x' ),
	'이상한 자리'   => array( 'do' => 'swap', 'room' => $room, 'side' => '../x', 'box' => 'x' ),
	'너무 긴 쪽지'  => array( 'do' => 'swap', 'room' => $room, 'side' => 'host', 'box' => str_repeat( 'x', FIRSTLAB_MEET_BOX + 1 ) ),
	'글이 아닌 쪽지' => array( 'do' => 'swap', 'room' => $room, 'side' => 'host', 'box' => array( 1 ) ),
	'모르는 일'     => array( 'do' => 'x' ),
	'빈 물음'       => array(),
) as $name => $bad ) {
	check( $name, 400 === $ask( $bad )[0] );
}
check( '이상한 번호', 404 === $ask( array( 'do' => 'join', 'code' => '../../x' ), '2.2.2.2' )[0] );
for ( $i = 1; $i < FIRSTLAB_MEET_MISS; $i++ ) { $ask( array( 'do' => 'join', 'code' => '000000' ), '2.2.2.2' ); }
check( '번호 짐작을 막음', 429 === $ask( array( 'do' => 'join', 'code' => '000000' ), '2.2.2.2' )[0] && 404 === $ask( array( 'do' => 'join', 'code' => '000000' ), '3.3.3.3' )[0] );

$code = $ask( array( 'do' => 'open', 'room' => $room ) )[1]['code'];
check( '막힌 곳에서는 맞는 번호도 안 됨', 429 === $ask( array( 'do' => 'join', 'code' => $code ), '2.2.2.2' )[0] );
check( '막힌 곳에서도 QR 은 됨', array( 200, array( 'room' => $room ) ) === $ask( array( 'do' => 'join', 'code' => $code, 'key' => substr( $room, -10 ) ), '2.2.2.2' ) );
check( '열쇠가 틀리면 맞는 번호라도 안 됨', 404 === $ask( array( 'do' => 'join', 'code' => $code, 'key' => '0000000000' ), '4.4.4.4' )[0] );

$_SERVER['HTTP_HOST'] = 'first-lab.kr';
$_SERVER['HTTP_ORIGIN'] = 'https://first-lab.kr'; check( '우리 페이지', firstlab_meet_from_us() );
$_SERVER['HTTP_ORIGIN'] = 'https://evil.example'; check( '남의 페이지', ! firstlab_meet_from_us() );

if ( $fails ) { echo implode( "\n", $fails ), "\n"; exit( 1 ); }
echo "ok\n";
