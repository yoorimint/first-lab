<?php // 표를 휴대폰 카드로 바꾼 HTML 을 찍어 줌 (tests/test_tools.py)
define( "ABSPATH", "/" ); function add_filter() {} function add_action() {} function esc_attr( $s ) { return $s; } function wp_strip_all_tags( $s ) { return strip_tags( $s ); } require $argv[1];
echo firstlab_stack_table('<figure><table><thead><tr><th>하고 싶은 일</th><th>누를 단추</th><th>알아 둘 점</th></tr></thead><tbody><tr><td>여러 파일을 하나로 만들고 싶을 때</td><td class="a">합치기와 여러 가지 다른 것</td><td>사진도 함께 넣어요. <a href="#m">방법 보기</a></td></tr></tbody></table></figure>');
