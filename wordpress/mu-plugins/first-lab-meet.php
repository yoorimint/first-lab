<?php
/**
 * Plugin Name: First Lab - 두 기기 만나기
 * Description: '휴대폰↔컴퓨터 파일 보내기'(tools/send)에서 두 기기가 서로를 찾을 때 쓰는 쪽지함. 파일은 여기를 지나지 않는다.
 *
 * POST /wp-json/firstlab/v1/meet  (JSON)
 *   {do:'open', room}             → {code}  여섯 자리 번호를 만들어 방에 붙임 (10분)
 *   {do:'join', code, key}        → {room}  번호로 방 찾기. key 는 QR 에만 담는 방 이름 끝 10자 (맞으면 남이 많이 틀린 것과 상관없이)
 *   {do:'shut', room, code}       → {}      이어졌으니 번호를 없앰 (다른 사람이 못 들어오게)
 *   {do:'swap', room, side, box}  → {box}   내 쪽지를 두고 상대 쪽지를 가져옴 (box 를 빼면 보기만)
 * 쪽지는 연결에 쓰는 짧은 글뿐이고 10분 뒤 지운다. 잦은 물음이라 테마·글을 불러오기 전에 답하고 끝낸다. DB 에 쓰지 않는다.
 */

defined( 'ABSPATH' ) || exit;

const FIRSTLAB_MEET_PATH  = '/wp-json/firstlab/v1/meet';
const FIRSTLAB_MEET_LIFE  = 600;   // 초
const FIRSTLAB_MEET_BOX   = 12000; // 쪽지 하나의 최대 글자
const FIRSTLAB_MEET_FILES = 3000;  // 한꺼번에 둘 수 있는 쪽지·번호 (폭주 막기)
const FIRSTLAB_MEET_MISS  = 60;    // 한 곳에서 10분 동안 틀릴 수 있는 번호 (남의 번호 짐작 막기. 휴대폰은 여럿이 한 주소를 쓰니 넉넉히)

/** 쪽지를 두는 곳. 못 만들면 '' */
function firstlab_meet_dir(): string {
	$dir = rtrim( sys_get_temp_dir(), '/' ) . '/first-lab-meet';
	return is_dir( $dir ) || @mkdir( $dir, 0700 ) || is_dir( $dir ) ? $dir : '';
}

/** 10분 안에 둔 것만. 없으면 null */
function firstlab_meet_read( string $name ): ?string {
	$file = firstlab_meet_dir() . '/' . $name;
	clearstatcache( true, $file );
	if ( ! is_file( $file ) || time() - (int) @filemtime( $file ) > FIRSTLAB_MEET_LIFE ) {
		return null;
	}
	$text = @file_get_contents( $file );
	return false === $text ? null : $text;
}

/** 반쯤 적힌 쪽지를 상대가 읽지 않게 다 적은 뒤 이름을 바꿈 */
function firstlab_meet_write( string $name, string $text ): bool {
	$file = firstlab_meet_dir() . '/' . $name;
	$temp = $file . '.' . bin2hex( random_bytes( 4 ) );
	return false !== @file_put_contents( $temp, $text ) && @rename( $temp, $file );
}

/** 지난 쪽지 치우기 → 남은 개수 */
function firstlab_meet_sweep(): int {
	$left = 0;
	foreach ( (array) glob( firstlab_meet_dir() . '/*' ) as $file ) {
		if ( time() - (int) @filemtime( $file ) > FIRSTLAB_MEET_LIFE ) {
			@unlink( $file );
		} else {
			++$left;
		}
	}
	return $left;
}

/** 물음 하나에 답함 → [상태 번호, 답] */
function firstlab_meet_answer( array $ask, string $from ): array {
	$room  = (string) ( $ask['room'] ?? '' );
	$known = 1 === preg_match( '/^[a-f0-9]{32}$/', $room );
	if ( '' === firstlab_meet_dir() ) {
		return array( 503, array( 'error' => 'off' ) );
	}
	switch ( (string) ( $ask['do'] ?? '' ) ) {
		case 'open':
			if ( ! $known ) {
				break;
			}
			if ( firstlab_meet_sweep() > FIRSTLAB_MEET_FILES ) {
				return array( 503, array( 'error' => 'full' ) );
			}
			for ( $i = 0; $i < 20; $i++ ) {
				$code = (string) random_int( 100000, 999999 );
				if ( null === firstlab_meet_read( 'code-' . $code ) && firstlab_meet_write( 'code-' . $code, $room ) ) {
					return array( 200, array( 'code' => $code ) );
				}
			}
			return array( 503, array( 'error' => 'full' ) );
		case 'join':
			$code   = (string) ( $ask['code'] ?? '' );
			$counts = 'miss-' . md5( $from );
			$missed = (int) firstlab_meet_read( $counts );
			$found  = preg_match( '/^\d{6}$/', $code ) ? firstlab_meet_read( 'code-' . $code ) : null;
			$key    = $ask['key'] ?? null;
			if ( null !== $found && is_string( $key ) && hash_equals( substr( $found, -10 ), $key ) ) {
				return array( 200, array( 'room' => $found ) );
			}
			if ( $missed >= FIRSTLAB_MEET_MISS ) {
				return array( 429, array( 'error' => 'many' ) );
			}
			if ( null === $found || null !== $key ) {
				firstlab_meet_write( $counts, (string) ( $missed + 1 ) );
				return array( 404, array( 'error' => 'none' ) );
			}
			return array( 200, array( 'room' => $found ) );
		case 'shut':
			$code = (string) ( $ask['code'] ?? '' );
			if ( ! $known || ! preg_match( '/^\d{6}$/', $code ) ) {
				break;
			}
			if ( firstlab_meet_read( 'code-' . $code ) === $room ) {
				@unlink( firstlab_meet_dir() . '/code-' . $code );
			}
			return array( 200, array( 'ok' => true ) );
		case 'swap':
			$side = (string) ( $ask['side'] ?? '' );
			$box  = $ask['box'] ?? null;
			if ( ! $known || ! in_array( $side, array( 'host', 'guest' ), true ) || ( null !== $box && ( ! is_string( $box ) || strlen( $box ) > FIRSTLAB_MEET_BOX ) ) ) {
				break;
			}
			if ( null !== $box ) {
				firstlab_meet_write( $room . '-' . $side, $box );
			}
			return array( 200, array( 'box' => firstlab_meet_read( $room . '-' . ( 'host' === $side ? 'guest' : 'host' ) ) ) );
	}
	return array( 400, array( 'error' => 'bad' ) );
}

/** 우리 페이지에서 온 물음만 */
function firstlab_meet_from_us(): bool {
	$origin = (string) ( $_SERVER['HTTP_ORIGIN'] ?? '' );
	return '' === $origin || (string) parse_url( $origin, PHP_URL_HOST ) === strtok( (string) ( $_SERVER['HTTP_HOST'] ?? '' ), ':' );
}

if ( 'POST' === ( $_SERVER['REQUEST_METHOD'] ?? '' ) && FIRSTLAB_MEET_PATH === rtrim( (string) strtok( (string) ( $_SERVER['REQUEST_URI'] ?? '' ), '?' ), '/' ) ) {
	$firstlab_meet_ask = json_decode( (string) file_get_contents( 'php://input', false, null, 0, FIRSTLAB_MEET_BOX * 2 ), true );
	list( $firstlab_meet_code, $firstlab_meet_reply ) = firstlab_meet_from_us()
		? firstlab_meet_answer( is_array( $firstlab_meet_ask ) ? $firstlab_meet_ask : array(), (string) ( $_SERVER['REMOTE_ADDR'] ?? '' ) )
		: array( 403, array( 'error' => 'bad' ) );
	http_response_code( $firstlab_meet_code );
	header( 'Content-Type: application/json; charset=utf-8' );
	header( 'Cache-Control: no-store' );
	echo json_encode( $firstlab_meet_reply );
	exit;
}
