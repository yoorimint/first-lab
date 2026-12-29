<?php
/**
 * Plugin Name: First Lab - 웹 도구 페이지
 * Description: 브라우저에서 바로 쓰는 도구(견적서, PDF 등)를 도구 화면 + 설명 글이 있는 페이지로 보여 준다.
 *
 * 12/29 운영자 '완성되면 사이트에 올려라, seo geo aeo 생각해서 제목과 내용 풍부하게'.
 * 도구 하나 = 테마 tools/<도구>/ 폴더:
 *   pages.json   페이지 목록 (주소 → 제목·검색 제목·설명·기본 문서). 여기에 더하면 페이지가 저절로 생기고
 *                무료 도구 모음(/tools/)과 다른 도구 페이지 아래 목록에도 저절로 실린다 (group 묶음, menu 이름, short 한 줄)
 *                없앨 페이지는 removed 에 주소를 적음 → 휴지통으로 (목록에서 빠진 것만 보고 지우면 배포 도중 잘못 지울 수 있음)
 *   <주소>.html  설명 글. {app} 자리에 도구 화면, {files} 자리에 폴더 주소가 들어간다
 *   app.html     도구 화면, tool.css·js/ 모양과 동작 (자료는 방문자 브라우저 안에만 저장, 서버로 안 보냄)
 *   pages.json 의 uses: ["pdf"] = 그 도구의 모양(tool.css)과 부품(js/)을 같이 씀. {ui} 자리에는 함께 쓰는 창(pdf/ui.html)이 들어간다
 * tools/hub/ 는 도구 화면이 없는 모음 페이지 (type 이 'list'). {list} 자리에 목록이 들어간다.
 *   12/29 운영자 '나중에 계속 만드는 거는 어떻게 할라고' → 위 메뉴에는 '무료 도구' 하나만 두고 늘어나는 도구는 여기로.
 * 워드프레스 페이지에는 [firstlab_tool] 짧은 코드만 저장하고 내용은 파일에서 바로 읽는다 → 파일만 고쳐 올리면 바뀐다.
 */

defined( 'ABSPATH' ) || exit;

const FIRSTLAB_TOOLS_OPTION = 'firstlab_tool_pages'; // ['hash' => 마지막에 반영한 내용, 'ids' => [주소 => 페이지 번호]]
const FIRSTLAB_TOOLS_FAQ    = '자주 묻는 질문';

function firstlab_tools_path( string $rel = '' ): string {
	return get_stylesheet_directory() . '/tools/' . $rel;
}

function firstlab_tools_url( string $rel = '' ): string {
	return get_stylesheet_directory_uri() . '/tools/' . $rel;
}

/** 모든 도구 페이지: 주소 → 설정 (+ 'tool' => 폴더 이름). */
function firstlab_tool_pages(): array {
	static $pages = null;
	if ( null === $pages ) {
		$pages = array();
		foreach ( glob( firstlab_tools_path( '*/pages.json' ) ) ?: array() as $file ) {
			foreach ( (array) json_decode( (string) file_get_contents( $file ), true ) as $slug => $page ) {
				$pages[ $slug ] = $page + array( 'tool' => basename( dirname( $file ) ) );
			}
		}
	}
	return $pages;
}

/** 이 도구가 쓰는 폴더들: 빌려 쓰는 도구(uses) 먼저, 자기 것은 마지막 (모양을 덮어쓸 수 있게) */
function firstlab_tool_folders( array $page ): array {
	return array_merge( $page['uses'] ?? array(), array( $page['tool'] ) );
}

/** 지금 보는 도구 페이지의 주소 (도구 페이지가 아니면 ''). */
function firstlab_tool_current(): string {
	if ( ! is_page() ) {
		return '';
	}
	$slug = (string) get_queried_object()->post_name;
	return isset( firstlab_tool_pages()[ $slug ] ) ? $slug : '';
}

function firstlab_tool_article( string $slug ): string {
	$tool = firstlab_tool_pages()[ $slug ]['tool'];
	$html = (string) file_get_contents( firstlab_tools_path( "$tool/$slug.html" ) );
	return str_replace( '{files}', esc_url( firstlab_tools_url( $tool ) ), $html );
}

/** 설명 글의 '자주 묻는 질문' → [[질문, 답], ...] */
function firstlab_tool_faq( string $html ): array {
	$at = strpos( $html, '<h2>' . FIRSTLAB_TOOLS_FAQ . '</h2>' );
	if ( false === $at ) {
		return array();
	}
	preg_match_all( '#<h3>(.*?)</h3>\s*<p>(.*?)</p>#su', substr( $html, $at ), $m, PREG_SET_ORDER );
	return array_map( static fn( $qa ) => array( wp_strip_all_tags( $qa[1] ), wp_strip_all_tags( $qa[2] ) ), $m );
}

/* ---------- 페이지 만들기·맞추기 ---------- */

/** 화면에 보이는 내용(설정·글·도구 화면)이 바뀌었는지 보는 값. */
function firstlab_tools_hash(): string {
	$sum = '';
	foreach ( glob( firstlab_tools_path( '*/*.{json,html}' ), GLOB_BRACE ) ?: array() as $file ) {
		$sum .= basename( $file ) . md5_file( $file );
	}
	return md5( $sum );
}

/**
 * 내용이 바뀐 첫 접속에서 한 번: 페이지가 없으면 만들고, 있으면 제목·검색 정보·수정한 날을 맞춘다.
 * 관리자가 휴지통에 넣거나 비공개로 바꾼 페이지는 건드리지 않는다.
 */
function firstlab_tools_sync(): void {
	$hash  = firstlab_tools_hash();
	$saved = (array) get_option( FIRSTLAB_TOOLS_OPTION, array() );
	if ( wp_installing() || ( $saved['hash'] ?? '' ) === $hash ) {
		return;
	}
	$ids = (array) ( $saved['ids'] ?? array() );
	update_option( FIRSTLAB_TOOLS_OPTION, array( 'hash' => $hash, 'ids' => $ids ) ); // 동시에 온 접속이 또 만들지 않게 먼저 적음
	foreach ( firstlab_tool_pages() as $slug => $page ) {
		$found = get_page_by_path( $slug );
		$id    = $found ? $found->ID : (int) ( $ids[ $slug ] ?? 0 );
		if ( $id && 'publish' !== get_post_status( $id ) && false !== get_post_status( $id ) ) {
			continue;
		}
		if ( $found && ! isset( $ids[ $slug ] ) && ! str_contains( $found->post_content, '[firstlab_tool' ) ) {
			continue; // 같은 주소를 쓰는 다른 페이지가 이미 있음
		}
		$post = array(
			'post_type'    => 'page',
			'post_status'  => 'publish',
			'post_name'    => $slug,
			'post_title'   => $page['title'],
			'post_content' => "<!-- wp:shortcode -->\n[firstlab_tool]\n<!-- /wp:shortcode -->",
			'meta_input'   => array( // The SEO Framework 가 읽는 값
				'_genesis_title'         => $page['seo_title'],
				'_tsf_title_no_blogname' => 1,
				'_genesis_description'   => $page['description'],
				'_social_image_url'      => firstlab_tools_url( "{$page['tool']}/images/$slug-og.png" ),
			),
		);
		$ids[ $slug ] = $found ? wp_update_post( $post + array( 'ID' => $id ) ) : wp_insert_post( $post );
	}
	foreach ( array_merge( ...array_values( array_column( firstlab_tool_pages(), 'removed' ) ) ) as $slug ) {
		$old = get_page_by_path( $slug );
		if ( $old && $old->ID === (int) ( $ids[ $slug ] ?? 0 ) && str_contains( $old->post_content, '[firstlab_tool' ) ) { // 우리가 만든 페이지만
			wp_trash_post( $old->ID );
		}
		unset( $ids[ $slug ] );
	}
	update_option( FIRSTLAB_TOOLS_OPTION, array( 'hash' => $hash, 'ids' => array_filter( $ids ) ) );
}

/* ---------- 화면 ---------- */

/** 도구 페이지 목록 (묶음별). $skip: 지금 보는 페이지. */
function firstlab_tool_list( string $skip = '' ): string {
	$groups = array();
	foreach ( firstlab_tool_pages() as $slug => $page ) {
		if ( 'list' !== $page['type'] && $slug !== $skip ) {
			$groups[ $page['group'] ][] = '<li><a href="' . esc_url( home_url( "/$slug/" ) ) . '"><b>' . esc_html( $page['menu'] ) . '</b><span>' . esc_html( $page['short'] ) . '</span></a></li>';
		}
	}
	$html = '';
	foreach ( $groups as $name => $items ) {
		$html .= '<div class="fl-tools"><p class="fl-tools-name">' . esc_html( $name ) . '</p><ul>' . implode( '', $items ) . '</ul></div>';
	}
	return $html;
}

/** 도구 화면 + 설명 글. */
function firstlab_tool_render(): string {
	$slug = firstlab_tool_current();
	if ( '' === $slug ) {
		return '';
	}
	$page = firstlab_tool_pages()[ $slug ];
	if ( 'list' === $page['type'] ) {
		return str_replace( array( '<h3>', '{list}' ), array( '<h3 class="fl-q">', firstlab_tool_list() ), firstlab_tool_article( $slug ) );
	}
	$app  = str_replace(
		array( '{type}', '{ui}' ),
		array( esc_attr( $page['type'] ), (string) file_get_contents( firstlab_tools_path( 'pdf/ui.html' ) ) ),
		(string) file_get_contents( firstlab_tools_path( "{$page['tool']}/app.html" ) )
	);
	$html = str_replace( '<h3>', '<h3 class="fl-q">', firstlab_tool_article( $slug ) ); // 글의 h3 은 모두 질문
	if ( function_exists( 'firstlab_stack_table' ) ) { // 휴대폰에서 넓은 표를 다른 글처럼 줄마다 상자로 (first-lab-tables.php)
		$html = preg_replace_callback( '#<figure class="wp-block-table">.*?</figure>#s', static fn( $m ) => firstlab_stack_table( $m[0] ), $html );
	}
	return str_replace( '{app}', $app . firstlab_tool_scripts( $page ), $html ) . '<h2>다른 무료 도구</h2>' . firstlab_tool_list( $slug );
}

/**
 * 모듈 스크립트. 자바스크립트 파일은 브라우저가 30일 기억하므로 파일마다 내용 번호(?v=)를 붙인다 —
 * 모듈끼리 부르는 주소는 import map 으로 바꾼다 (모르는 옛 브라우저는 번호 없는 주소로 그대로 동작).
 */
function firstlab_tool_scripts( array $page ): string {
	$map = array();
	foreach ( firstlab_tool_folders( $page ) as $tool ) {
		foreach ( glob( firstlab_tools_path( "$tool/js/*.js" ) ) ?: array() as $file ) {
			$url         = firstlab_tools_url( "$tool/js/" . basename( $file ) );
			$map[ $url ] = $url . '?v=' . substr( md5_file( $file ), 0, 8 );
		}
	}
	return '<script type="importmap">' . wp_json_encode( array( 'imports' => $map ), JSON_UNESCAPED_SLASHES ) . '</script>'
		. '<script type="module" src="' . esc_url( $map[ firstlab_tools_url( "{$page['tool']}/js/app.js" ) ] ) . '"></script>';
}

/** 모음 페이지의 도구 목록 (구조화 데이터). */
function firstlab_tool_item_list( string $url ): array {
	$pages = array_filter( firstlab_tool_pages(), static fn( $p ) => 'list' !== $p['type'] );
	return array(
		'@type'           => 'ItemList',
		'@id'             => $url . '#list',
		'itemListElement' => array_map(
			static fn( $slug, $i ) => array( '@type' => 'ListItem', 'position' => $i + 1, 'name' => $pages[ $slug ]['menu'], 'url' => home_url( "/$slug/" ) ),
			array_keys( $pages ),
			array_keys( array_keys( $pages ) )
		),
	);
}

/** 구조화 데이터: 무료 웹 도구(모음 페이지면 목록) + 자주 묻는 질문. (페이지·탐색경로는 The SEO Framework 가 넣음) */
function firstlab_tool_schema( string $slug, string $url ): array {
	$page = firstlab_tool_pages()[ $slug ];
	$org  = array( '@id' => home_url( '/#/schema/Organization' ) );
	return array(
		'@context' => 'https://schema.org',
		'@graph'   => array(
			'list' === $page['type'] ? firstlab_tool_item_list( $url ) : array(
				'@type'               => 'WebApplication',
				'@id'                 => $url . '#app',
				'name'                => $page['app_name'],
				'url'                 => $url,
				'description'         => $page['description'],
				'applicationCategory' => $page['category'] ?? 'BusinessApplication',
				'operatingSystem'     => 'All',
				'browserRequirements' => 'JavaScript 필요',
				'inLanguage'          => 'ko-KR',
				'isAccessibleForFree' => true,
				'offers'              => array( '@type' => 'Offer', 'price' => 0, 'priceCurrency' => 'KRW' ),
				'featureList'         => $page['features'],
				'screenshot'          => firstlab_tools_url( "{$page['tool']}/images/$slug-og.png" ),
				'publisher'           => $org,
			),
			array(
				'@type'      => 'FAQPage',
				'@id'        => $url . '#faq',
				'inLanguage' => 'ko-KR',
				'mainEntity' => array_map(
					static fn( $qa ) => array(
						'@type'          => 'Question',
						'name'           => $qa[0],
						'acceptedAnswer' => array( '@type' => 'Answer', 'text' => $qa[1] ),
					),
					firstlab_tool_faq( firstlab_tool_article( $slug ) )
				),
			),
		),
	);
}

if ( function_exists( 'add_action' ) ) {
	add_action( 'init', 'firstlab_tools_sync', 20 );
	add_shortcode( 'firstlab_tool', 'firstlab_tool_render' );

	// 넓은 화면을 쓰는 전용 틀 (테마 templates/tool.html)
	add_filter(
		'page_template_hierarchy',
		static fn( $names ) => '' !== firstlab_tool_current() ? array_merge( array( 'tool.php' ), $names ) : $names
	);

	add_action(
		'wp_enqueue_scripts',
		static function (): void {
			$slug = firstlab_tool_current();
			if ( '' === $slug ) {
				return;
			}
			$read = '/assets/readability.css'; // 설명 글은 다른 글과 같은 모양으로
			wp_enqueue_style( 'firstlab-readability', get_stylesheet_directory_uri() . $read, array(), (string) filemtime( get_stylesheet_directory() . $read ) );
			wp_enqueue_style( 'firstlab-tool-font', 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+KR:wght@400;600;700&display=swap', array(), null ); // phpcs:ignore WordPress.WP.EnqueuedResourceParameters -- 문서 그림에 쓰는 글꼴
			$own = array_map( static fn( $tool ) => "$tool/tool.css", firstlab_tool_folders( firstlab_tool_pages()[ $slug ] ) );
			foreach ( array_merge( array( 'list.css' ), $own ) as $css ) {
				if ( is_file( firstlab_tools_path( $css ) ) ) {
					wp_enqueue_style( 'firstlab-tool-' . basename( 'list.css' === $css ? 'list' : dirname( $css ) ), firstlab_tools_url( $css ), array( 'firstlab-readability' ), substr( md5_file( firstlab_tools_path( $css ) ), 0, 8 ) );
				}
			}
		},
		20
	);

	add_action(
		'wp_head',
		static function (): void {
			$slug = firstlab_tool_current();
			if ( '' !== $slug ) {
				echo '<script type="application/ld+json">' . wp_json_encode( firstlab_tool_schema( $slug, get_permalink() ), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ) . '</script>' . "\n"; // phpcs:ignore WordPress.Security.EscapeOutput -- JSON 인코딩됨
			}
		},
		20
	);
}
