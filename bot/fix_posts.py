"""이미 저장된 글 보정 (배포 때 자동 실행, 여러 번 실행해도 안전).

  - 일반 HTML 본문 → 블록 형식 (앱 편집기에서 표가 '?'로 보이던 문제)
  - 대표 이미지가 없거나, 봇 제목 카드가 옛 디자인이거나 글 제목이 바뀌었으면 새로 생성 (직접 올린 이미지는 유지)
  - 예전 'AI 생성 이미지' 캡션 제거
"""
import json
import re
import subprocess
import urllib.parse
from pathlib import Path

from .blocks import list_item, repair_lists, to_blocks
from .publisher import CARD_VERSION, set_featured_card, site_author_id
from . import wpbulk
from .settings import wp_cli


def _meta(pid: str, key: str) -> str:
    try:
        return wp_cli("post", "meta", "get", pid, key).strip()
    except subprocess.CalledProcessError:  # 값이 없으면 WP-CLI 가 오류로 끝남
        return ""


def _is_bot_card(att_id: str) -> bool:
    """봇이 만든 제목 카드인지 (직접 올린 이미지는 건드리지 않음)."""
    return "/card-" in wp_cli("eval", f"echo wp_get_attachment_url({int(att_id)});")


def _classify_uncategorized(posts: list[dict]) -> None:
    """'미분류' 글을 AI 로 분류 (설정의 글쓰기 AI 사용)."""
    from .categories import CATEGORIES, slug_of
    from .llm import make_llm
    from .settings import load_settings

    targets = []
    for p in posts:
        cats = set(wp_cli("post", "term", "list", str(p["ID"]), "category", "--field=name").split())
        if cats <= {"미분류", "Uncategorized"}:  # 한국어 설치본은 기본 카테고리 이름이 '미분류'
            targets.append(p)
    if not targets:
        return
    s = load_settings()
    llm = make_llm(s.provider, s.api_key, s.model, light=True)
    listing = "\n".join(f"{p['ID']}: {p['post_title']}" for p in targets)
    raw = llm.generate(
        f"블로그 글 제목을 보고 카테고리를 하나씩 고른다. 카테고리: {' / '.join(CATEGORIES)}\n"
        '출력은 JSON 객체 하나만: {"글ID": "카테고리"}', listing)
    result = json.loads(raw[raw.find("{"): raw.rfind("}") + 1])
    for pid, name in result.items():
        wp_cli("post", "term", "set", str(pid), "category", slug_of(str(name)), "--by=slug")
        print(f"[보정] {pid} 카테고리 → {name}")


PATCHES = Path(__file__).resolve().parent.parent / "wordpress" / "patches.json"
# 글을 통째로 다시 쓰면(갱신·쉬운 말 다듬기) 그때까지의 패치는 새 글에 녹은 것으로 보고 다시 적용하지 않음.
# 값 = 다시 쓸 때의 patches.json 항목 수 → 이 번호보다 앞 패치는 건너뜀, 뒤에 생긴 패치(새 검수)만 적용.
# (11/10 #1775 등: 예전 패치가 다시 쓴 문단·'한 줄 정리'를 옛 문단으로 덮어씀. 운영자 '변경된 글 기준으로 고쳐야지')
UPTO_META = "_firstlab_patches_upto"
PLAIN_MARK = "<strong>한 줄 정리"  # 쉬운 말로 다시 쓴 글 표시 (bot/patch_check.PLAIN_MARK 와 같음)


def patch_count() -> int:
    return len(json.loads(PATCHES.read_text(encoding="utf-8"))) if PATCHES.exists() else 0


def _upto(pid: str, bulk: dict[str, dict] | None) -> int:
    raw = (bulk or {}).get(pid, {}).get("meta", {}).get(UPTO_META, "") if bulk is not None else _meta(pid, UPTO_META)
    return int(raw) if str(raw).isdigit() else 0


def _backfill_upto(bulk: dict[str, dict], total: int) -> None:
    """이 장치 전에 이미 다시 쓴 글(본문 '한 줄 정리' 또는 갱신 기록)에 한 번 표시 — 이번 배포의 패치 적용이 끝난 뒤라 안전."""
    for pid, b in bulk.items():
        meta = b.get("meta", {})
        if meta.get(UPTO_META) or not (PLAIN_MARK in (b.get("content") or "") or meta.get("_firstlab_refreshed")):
            continue
        wp_cli("post", "meta", "update", pid, UPTO_META, str(total))
        meta[UPTO_META] = str(total)


_PARA_END = "<!-- /wp:paragraph -->"
_ITEM_END = "<!-- /wp:list-item -->"


def _para_block(text: str) -> re.Pattern:
    """이 글자만 든 문단 (블록 주석이 있으면 함께)."""
    return re.compile(rf"(?:<!-- wp:paragraph -->\s*)?<p>{re.escape(text)}</p>(?:\s*{re.escape(_PARA_END)})?")


def patch_content(content: str, patch: dict) -> str | None:
    """'find' 가 들어 있는 문단(<p>…</p>)을 고친 본문. 고칠 게 없으면(이미 적용됨) None.

    replace_paragraph: 문단 전체를 이 문장으로 교체 ("tag": "li" 면 목록 항목 하나를 교체)
    insert_after: 문단(블록) 바로 뒤에 이 내용을 블록으로 추가 (예: 계산기 [firstlab_calc id="..."], "tag": "li" 면 목록 항목으로)
    remove_block: true 면 find 가 든 블록(<!-- wp:… --> … <!-- /wp:… -->) 통째로 삭제 (근거 없는 표 등)
    remove_element: true 면 find 가 든 요소(tag, 예: 표의 한 줄 tr)만 삭제
    """
    if "insert_after" in patch and ("replace_paragraph" in patch or patch.get("remove_element")):
        # 바꾸기+넣기가 한 패치에 함께 있으면: 뒤에 넣고 나서 그 문단을 바꿈 (11/19: 넣기만 하고 바꾸기는 건너뛰어
        # 패치 29개 중 8곳에 고치기 전 문장이 남음 — #6935·#6955·#6966·#7063·#7065)
        ins = patch_content(content, {k: v for k, v in patch.items() if k not in ("replace_paragraph", "remove_element")})
        rep = patch_content(ins if ins is not None else content, {k: v for k, v in patch.items() if k != "insert_after"})
        return rep if rep is not None else ins
    if patch.get("remove_block"):
        block = re.search(r"<!-- wp:(?P<kind>[a-z/-]+)\b[^>]*-->(?:(?!<!-- /wp:(?P=kind) -->).)*?"
                          + re.escape(patch["find"]) + r".*?<!-- /wp:(?P=kind) -->\s*", content, flags=re.S)
        return content.replace(block.group(0), "", 1) if block else None
    tag = patch.get("tag", "p")
    # 안에 <strong> 같은 태그가 있어도 찾도록: '<p>' 부터 같은 문단의 '</p>' 까지.
    # 여는 태그의 속성(<h2 class="wp-block-heading"> 등)은 그대로 둔다
    find = patch["find"]
    if find.rstrip().endswith(f"</{tag}>"):
        # find 가 닫는 태그로 끝나면 그 문단에서 끝냄 — 안 그러면 '.*?</p>' 가 다음 문단까지 삼킴 (11/5 #51·#59·#70 다음 문단이 사라짐)
        core = find.rstrip()[: -len(f"</{tag}>")]
        m = re.search(rf"<{tag}(?P<attrs>\s[^>]*)?>(?:(?!</{tag}>).)*?" + re.escape(core) + rf"</{tag}>", content, flags=re.S)
    else:
        m = re.search(rf"<{tag}(?P<attrs>\s[^>]*)?>(?:(?!</{tag}>).)*?" + re.escape(find) + rf"(?:(?!</{tag}>).)*?</{tag}>",
                      content, flags=re.S)
    if "insert_after" in patch:
        text = patch["insert_after"]
        if m and tag == "li" and (stray := _para_block(text).search(content, m.end())):  # 1/1 #1165·#1601: 목록 안에 <p> 로 들어간 것은 빼고 항목으로 다시 넣음
            content = content[:stray.start()].rstrip() + "\n" + content[stray.end():].lstrip()
        if not m or text in content:
            return None
        block_end = _ITEM_END if tag == "li" else _PARA_END
        new = list_item(text) if tag == "li" else to_blocks(f"<p>{text}</p>")
        end = content.find(block_end, m.end())
        at = end + len(block_end) if end != -1 and not content[m.end():end].strip() else m.end()
        return f"{content[:at]}\n\n{new}{content[at:]}"
    if not m:
        return None
    if patch.get("remove_element"):  # 그 요소(표의 한 줄, 목록 한 항목 등)만 삭제
        return content.replace(m.group(0), "", 1)
    return content.replace(m.group(0), f"<{tag}{m.group('attrs') or ''}>{inner(patch['replace_paragraph'], tag)}</{tag}>")


def inner(text: str, tag: str) -> str:
    """고칠 문장에 겉 태그('<p>…</p>')까지 적었으면 벗김 — 그대로 넣으면 '<p><p>…</p></p>' 이중 문단이 됨 (11/5 #578)."""
    m = re.fullmatch(rf"\s*<{tag}(?:\s[^>]*)?>(.*)</{tag}>\s*", text, flags=re.S)
    return m.group(1) if m and f"<{tag}" not in m.group(1) else text


def unnest(content: str) -> str:
    """이미 생긴 이중 문단 '<p><p>…</p></p>' → '<p>…</p>'."""
    return re.sub(r"<p>(\s*)<p>((?:(?!</p>).)*)</p>(\s*)</p>", r"<p>\2</p>", content, flags=re.S)


def already_inserted(patches: list[dict], n: int, content: str) -> bool:
    """n번 패치가 넣은 문단을 뒤 패치가 고쳤거나 지웠고, 그 결과가 이미 글에 있음 → 다시 넣지 않음.
    12/30 #3465·#9469: 넣은 문단을 다음 검수에서 고치자, 배포 때마다 '아직 없다'며 또 넣고 고쳐 같은 문단이 15번 쌓임."""
    patch = patches[n]
    if "insert_after" not in patch:
        return False
    tag = "li" if patch.get("tag") == "li" else "p"
    first = now = f"<{tag}>{patch['insert_after']}</{tag}>"
    for later in patches[n + 1:]:
        if str(later.get("post")) != str(patch["post"]) or later.get("tag", "p") != tag or not later.get("find") or "insert_after" in later:
            continue
        changed = patch_content(now, later)
        now = now if changed is None else changed
    return now != first and (now.strip() == "" or inner(now, tag) in content)


_PARA_BLOCK = re.compile(r"<!-- wp:paragraph(?: [^>]*)? -->\s*<p(?:\s[^>]*)?>(?P<text>(?:(?!</p>).)*)</p>\s*<!-- /wp:paragraph -->\s*", re.S)


def drop_repeats(content: str) -> str:
    """바로 붙어 되풀이되는 같은 문단은 하나만 남김 (20자 이상 — 짧은 줄은 일부러 반복했을 수 있음)."""
    out, pos, last = [], 0, None
    for m in _PARA_BLOCK.finditer(content):
        same = last is not None and m.start() == last[0] and m["text"].strip() == last[1] and len(last[1]) >= 20
        out.append(content[pos:m.start()] if same else content[pos:m.end()])
        pos, last = m.end(), (m.end(), m["text"].strip())
    return "".join(out) + content[pos:]


def tidy_repeats(bulk: dict[str, dict]) -> None:
    """같은 문단이 되풀이된 글을 바로잡고 배포 기록에 남김."""
    for pid, post in bulk.items():
        fixed = drop_repeats(post["content"])
        if fixed != post["content"]:
            wp_cli("post", "update", pid, f"--post_content={fixed}")
            print(f"[보정] {pid} 되풀이된 문단 정리: {len(post['content'])}자 → {len(fixed)}자", flush=True)
            post["content"] = fixed


def apply_patches(bulk: dict[str, dict] | None = None) -> None:
    """wordpress/patches.json 의 글 수정 적용. 'find' 가 들어 있는 문단 전체를 교체 (이미 바뀌었으면 건너뜀).
    bulk: wpbulk.posts() 로 미리 읽은 글 (없으면 글마다 읽음). 고친 글은 bulk 에도 반영해 다음 패치가 이어서 본다."""
    if not PATCHES.exists():
        return
    patches = json.loads(PATCHES.read_text(encoding="utf-8"))
    for n, patch in enumerate(patches):
        pid = str(patch["post"])
        if "set_title" in patch or "set_excerpt" in patch:
            _patch_fields(pid, patch, bulk)
            continue
        if n < _upto(pid, bulk):  # 다시 쓰기 전 패치 → 새 글 기준이라 건너뜀
            continue
        if bulk is not None:
            if pid not in bulk:
                continue
            content = bulk[pid]["content"]
        else:
            try:
                content = wp_cli("post", "get", pid, "--field=post_content")
            except subprocess.CalledProcessError:
                continue
        if already_inserted(patches, n, content):
            continue
        updated = patch_content(content, patch)
        if updated is None and unnest(content) != content:  # 예전 패치가 만든 이중 문단 바로잡기
            updated = unnest(content)
        elif updated is not None:
            updated = unnest(updated)
        if updated == content:  # 바꿔도 같은 글 — 매번 저장하지 않게
            updated = None
        if updated is None:
            if "insert_after" in patch:  # 넣은 블록이 그대로 있는지 확인용 (편집기 저장으로 지워지면 다시 넣음)
                print(f"[확인] {pid} '{patch['insert_after']}' {content.count(patch['insert_after'])}개", flush=True)
            continue
        content = updated
        wp_cli("post", "update", pid, f"--post_content={content}")
        if bulk is not None:
            bulk[pid]["content"] = content
        kind = "블록 추가" if "insert_after" in patch else "문단 수정"
        print(f"[보정] {pid} {kind}: {patch['why']}")
    if bulk is not None:
        tidy_repeats(bulk)
        _backfill_upto(bulk, len(patches))


def _patch_fields(pid: str, patch: dict, bulk: dict[str, dict] | None = None) -> None:
    """제목·요약문 고치기: 지금 값이 from_title/from_excerpt 와 같을 때만 (나중에 다른 이유로 바뀐 값은 되돌리지 않음)."""
    for field, frm, to in (("post_title", "from_title", "set_title"), ("post_excerpt", "from_excerpt", "set_excerpt")):
        if to not in patch:
            continue
        short = "title" if field == "post_title" else "excerpt"
        if bulk is not None:
            if pid not in bulk:
                return
            current = str(bulk[pid][short]).strip()
        else:
            try:
                current = wp_cli("post", "get", pid, f"--field={field}").strip()
            except subprocess.CalledProcessError:
                return
        if current == patch.get(frm, "").strip() and current != patch[to]:
            wp_cli("post", "update", pid, f"--{field}={patch[to]}")
            if bulk is not None:
                bulk[pid][short] = patch[to]
            print(f"[보정] {pid} {'제목' if field == 'post_title' else '요약문'} 수정: {patch['why']}", flush=True)


_SET_AUTHOR_PHP = r"""
global $wpdb;
$n = $wpdb->update( $wpdb->posts, array( 'post_author' => %d ), array( 'post_author' => 0, 'post_type' => 'post' ) );
wp_cache_flush();
echo (int) $n;
"""


def fill_missing_author() -> None:
    """작성자 없이(0) 저장된 글에 사이트 작성자 지정. DB 직접 수정 → '마지막 업데이트' 날짜는 바뀌지 않음."""
    author = site_author_id()
    if not author:
        return
    n = wp_cli("eval", _SET_AUTHOR_PHP % int(author)).strip()
    if n not in ("", "0"):
        print(f"[보정] 작성자 없는 글 {n}개 → 사이트 작성자 지정")


def main() -> None:
    from .side_jobs import stale_maint_launch
    if stale_maint_launch():
        print("[보정] 옛 방식으로 줄 선 실행 — 건너뜀 (firstlab-maint 가 함)", flush=True)
        return
    bulk = wpbulk.posts()  # 글 본문·메타를 한 번에 (글마다 wp-cli 를 부르면 배포가 10분을 넘김)
    apply_patches(bulk)
    fill_missing_author()
    posts = [{"ID": int(pid), "post_title": b["title"], "post_name": b["name"], "meta": b["meta"], "thumb_url": b.get("thumb_url")}
             for pid, b in bulk.items()]
    for p in posts:
        pid = str(p["ID"])
        content = bulk[pid]["content"]
        if "AI 생성 이미지</figcaption>" in content:  # 예전 캡션 제거 (운영자 요청)
            content = content.replace('<figcaption class="wp-element-caption">AI 생성 이미지</figcaption>', "")
            wp_cli("post", "update", pid, f"--post_content={content}")
            print(f"[보정] {pid} 이미지 캡션 제거")
        content, n = repair_lists(content)   # 11/6 이전 변환이 깨뜨린 '목록 안 목록' (#872)
        if n:
            wp_cli("post", "update", pid, f"--post_content={content}")
            bulk[pid]["content"] = content
            print(f"[보정] {pid} 깨진 목록 안 목록 {n}곳 되살림")
        if "<!-- wp:" not in content and "<h2" in content:
            wp_cli("post", "update", pid, f"--post_content={to_blocks(content)}")
            print(f"[보정] {pid} 블록 형식 변환")
        else:
            print(f"[보정] {pid} 블록 형식 (이미 됨)")
        sync_card(p)
    try:
        _classify_uncategorized(posts)
    except Exception as e:  # noqa: BLE001
        print(f"[보정] 카테고리 분류 실패: {e}")


def sync_card(p: dict) -> bool:
    """대표 이미지가 없거나, 봇이 만든 제목 카드인데 디자인이 옛 버전이거나 제목이 바뀌었으면 다시 생성."""
    pid = str(p["ID"])
    meta = p.get("meta")
    thumb, card = (meta["_thumbnail_id"], meta["_firstlab_card"]) if meta else (_meta(pid, "_thumbnail_id"), _meta(pid, "_firstlab_card"))
    # 사진 주소·카드 제목도 한 번에 읽은 값으로 (11/19: 글마다 WP-CLI 를 불러 보정 fix_posts 가 배포마다 600초)
    url = p.get("thumb_url")
    bot_card = bool(card) or (bool(thumb) and ("/card-" in url if url is not None else _is_bot_card(thumb)))
    card_title = meta["_firstlab_card_title"] if meta and "_firstlab_card_title" in meta else _meta(pid, "_firstlab_card_title")
    title_changed = bot_card and card_title != p["post_title"]
    if not thumb or (bot_card and (card != CARD_VERSION or title_changed)):
        keyword = urllib.parse.unquote(p["post_name"]) or p["post_title"]
        set_featured_card(int(pid), p["post_title"], keyword)
        print(f"[보정] {pid} 대표 이미지(제목 카드 v{CARD_VERSION})")
        return True
    return False



if __name__ == "__main__":
    main()
