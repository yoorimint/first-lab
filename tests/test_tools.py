"""웹 도구 페이지 (mu-plugins/first-lab-tools.php, 테마 tools/): 화면·검색 정보·페이지 만들기·엑셀 양식·계산."""
from __future__ import annotations

import html
import json
import re
import shutil
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
THEME = ROOT / "wordpress" / "themes" / "first-lab"
TOOLS = THEME / "tools"
TOOL = TOOLS / "documents"
APPS = {"documents": r"\.dt|#(pages|items)|post-title", "pdf": r"\.pt|#[a-z]", "hwp": r"\.(pt|hw)\b|\.hw-", "photo": r"\.(pt|ph)\b|\.ph-", "font": r"\.(pt|hf)\b|\.hf-", "video": r"\.(pt|vd)\b|\.vd-", "chat": r"\.(pt|kc)\b|\.kc-", "music": r"\.(pt|mu)\b|\.mu-", "mr": r"\.(pt|mr)\b|\.mr-", "voice": r"\.(pt|vo)\b|\.vo-", "excel": r"\.(pt|xl)\b|\.xl-", "dictation": r"\.(pt|dc)\b|\.dc-", "cards": r"\.(pt|cd)\b|\.cd-", "files": r"\.(pt|fr)\b|\.fr-", "ledger": r"\.(pt|lg)\b|\.lg-", "draw": r"\.(pt|dw)\b|\.dw-", "record": r"\.(pt|rc)\b|\.rc-", "send": r"\.(pt|sd)\b|\.sd-", "resume": r"\.(pt|rs)\b|\.rs-", "mark": r"\.(pt|mk)\b|\.mk-", "typing": r"\.(pt|ty)\b|\.ty-", "shrink": r"\.(pt|sk)\b|\.sk-", "upscale": r"\.(pt|up)\b|\.up-", "recall": r"\.(pt|rc)\b|\.rc-", "letters": r"\.(pt|lt)\b|\.lt-", "slides": r"\.(pt|sl)\b|\.sl-", "film": r"\.(pt|fm)\b|\.fm-", "sound": r"\.(pt|sn)\b|\.sn-", "unzip": r"\.(pt|uz)\b|\.uz-|#see\b", "chart": r"\.(pt|gr)\b|\.gr-", "translate": r"\.(pt|tl)\b|\.tl-", "subs": r"\.(pt|sy)\b|\.sy-", "diff": r"\.(pt|df)\b|\.df-|\.is-(add|cut)\b"}  # 도구 폴더 → tool.css 가 건드려도 되는 곳


@unittest.skipUnless(shutil.which("php"), "php 없음")
class ToolPagesTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        run = subprocess.run(["php", str(ROOT / "tests/php/test_tools.php")], capture_output=True, text=True, check=True)
        cls.out = json.loads(run.stdout)

    def test_page_has_tool_and_article(self):
        for slug, page_html in self.out["html"].items():
            page = self.out["pages"][slug]
            with self.subTest(slug=slug):
                if page["type"] != "list":
                    self.assertRegex(page_html, rf'data-(type|task)="{page["type"]}"')
                    self.assertGreater(len(re.sub(r"<[^>]+>|\s", "", page_html)), 1800, "얇은 페이지로 보이지 않게")
                self.assertNotRegex(page_html, r"\{(app|files|type|list)\}")
                self.assertNotIn("<iframe", page_html)  # 12/1 운영자: 글 안에서 또 스크롤되지 않게
                self.assertNotIn("<h1", page_html)       # 제목은 페이지 제목 하나만
                for path in re.findall(r'https://x\.test/theme/([^"?]+)', page_html):
                    self.assertTrue((THEME / path).is_file(), f"없는 파일: {path}")
                ids = re.findall(r'\sid="([^"]+)"', page_html)
                self.assertEqual(len(ids), len(set(ids)))

    def test_opening_says_what_it_does(self):
        """첫머리에 '무료이고 서버로 안 올라간다'를 되풀이하지 않음 (12/29 운영자). 궁금한 사람만 보게 자주 묻는 질문에."""
        for slug, page in self.out["pages"].items():
            if page["type"] == "list":
                continue
            with self.subTest(slug=slug):
                lead = re.search(r'<p class="\w+-lead">(.*?)</p>', self.out["html"][slug]).group(1)
                self.assertNotRegex(lead, r"무료|서버|회원가입")
                self.assertNotIn("서버", page["description"])

    def test_cut_notice_stays(self):
        """긴 파일의 뒤를 뺐다는 안내를 금방 사라지는 알림으로만 하지 않음 (12/29 방문자 kyung). 화면의 .pt-cut 에."""
        for path in TOOLS.glob("*/js/*.js"):
            self.assertNotRegex(path.read_text(), r"toast\([^\n]*(앞의|분만)", path)

    def test_search_info(self):
        for slug, page in self.out["pages"].items():
            with self.subTest(slug=slug):
                self.assertFalse(slug.endswith("-calculator"), "이 꼬리는 검색에서 빠짐 (first-lab-calc-home.php)")
                self.assertLessEqual(len(page["seo_title"]), 40)
                self.assertTrue(60 <= len(page["description"]) <= 120, len(page["description"]))
                self.assertTrue((TOOLS / page["tool"] / f"images/{slug}-og.png").is_file())
                app, faq = self.out["schema"][slug]["@graph"]
                self.assertEqual(app["@type"], "ItemList" if page["type"] == "list" else "WebApplication")
                shown = len(re.findall(r'<h3 class="fl-q">', self.out["html"][slug]))
                self.assertEqual(len(faq["mainEntity"]), shown, "화면의 질문과 구조화 데이터의 질문이 같아야 함")
                self.assertGreaterEqual(shown, 3 if page["type"] == "list" else 5)

    def test_modules_are_versioned(self):
        for slug, page in self.out["pages"].items():
            page_html = self.out["html"][slug]
            if page["type"] == "list":
                self.assertNotIn("<script", page_html)
                continue
            imports = json.loads(re.search(r'<script type="importmap">(.*?)</script>', page_html)[1])["imports"]
            self.assertEqual({Path(u).name for u in imports}, {p.name for folder in [*page.get("uses", []), page["tool"]] for p in (TOOLS / folder / "js").glob("*.js")})
            self.assertTrue(all(re.search(r"\?v=[0-9a-f]{8}$", v) for v in imports.values()))

    def test_sync_is_safe(self):
        sync = self.out["sync"]
        n = len(self.out["pages"])
        self.assertEqual(sync["first"], [n, [f"{slug}:publish" for slug in self.out["pages"]]])
        self.assertEqual(sync["same"], n)
        self.assertEqual(sync["changed"], [2 * n, n])
        self.assertEqual(sync["trashed"], ["trash", n])
        self.assertEqual(sync["taken"], "다른 글")
        self.assertEqual(self.out["other"], "", "다른 페이지에서는 아무것도 안 함")

    def test_every_tool_is_reachable(self):
        """위 메뉴에는 '무료 도구' 하나, 새로 만든 도구는 모음 페이지와 다른 도구 아래에 저절로 실림 (12/29 운영자)."""
        self.assertIn('"/tools/"', (THEME / "parts/header.html").read_text(encoding="utf-8"))
        link = lambda slug: f'href="https://x.test/{slug}/"'  # noqa: E731
        apps = [slug for slug, page in self.out["pages"].items() if page["type"] != "list"]
        for slug in apps:
            self.assertIn(link(slug), self.out["html"]["tools"])
            for other in apps:
                self.assertEqual(link(slug) in self.out["html"][other], slug != other, f"{other} 아래 목록의 {slug}")

    def test_removed_pages(self):
        """12/29 운영자 'pdf 주소 왜 쪼개놨노 … 나머지 주소 없애면 되지' → 우리가 만든 페이지만 없애고 남의 글은 건드리지 않음."""
        self.assertEqual(self.out["sync"]["removed"], ["trash", "publish"])
        for page in self.out["pages"].values():
            self.assertFalse(set(page.get("removed", [])) & set(self.out["pages"]))

    def test_one_page_per_screen(self):
        """같은 화면을 이름만 바꿔 여러 페이지로 쪼개지 않음 (견적서·거래명세서는 만드는 문서가 다름)."""
        self.assertEqual([s for s, p in self.out["pages"].items() if p["tool"] == "pdf"], ["pdf"])

    def test_links_between_pages(self):
        """글 안의 링크가 없는 도구 페이지·자리를 가리키지 않게."""
        known = set(self.out["pages"]) | {"calculators", "vat-calculator", quote("간이대지급금")}  # 뒤의 것은 공개된 글
        for slug, page_html in self.out["html"].items():
            for target, spot in re.findall(r'href="(?:/([^"/]+)/)?(?:#([^"]+))?"', page_html):
                self.assertIn(target or slug, known, f"{slug} 글의 링크")
                if spot:
                    self.assertIn(f'id="{spot}"', self.out["html"][target or slug], f"{slug} 글의 링크 #{spot}")

    def test_borrowed_styles_do_not_hit_own_ids(self):
        """12/30 소리 편집의 파일 목록 id 가 PDF 도구의 것(#fileList)과 같아, 가져다 쓴 모양이 섞여 휴대폰에서 이름이 두 글자만 보였음."""
        for page in self.out["pages"].values():
            screen = TOOLS / page["tool"] / "app.html"
            if not screen.is_file():
                continue
            ids = set(re.findall(r'\bid="([^"]+)"', screen.read_text(encoding="utf-8")))
            for other in page.get("uses", []):
                css = re.sub(r"/\*.*?\*/|\{[^{}]*\}", " ", (TOOLS / other / "tool.css").read_text(encoding="utf-8"), flags=re.S)
                with self.subTest(tool=page["tool"], uses=other):
                    self.assertEqual(ids & set(re.findall(r"#([A-Za-z][\w-]*)", css)), set())


class ToolFilesTest(unittest.TestCase):
    def test_calculation(self):
        for name in ("test_missing_names.mjs", "test_documents_tool.mjs", "test_pdf_tool.mjs", "test_hwp_tool.mjs", "test_photo_tool.mjs", "test_font_tool.mjs", "test_video_tool.mjs", "test_chat_tool.mjs", "test_music_tool.mjs", "test_mr_tool.mjs", "test_voice_tool.mjs", "test_excel_tool.mjs", "test_dictation_tool.mjs", "test_cards_tool.mjs", "test_files_tool.mjs", "test_ledger_tool.mjs", "test_draw_tool.mjs", "test_record_tool.mjs", "test_send_tool.mjs", "test_resume_tool.mjs", "test_mark_tool.mjs", "test_typing_tool.mjs", "test_shrink_tool.mjs", "test_upscale_tool.mjs", "test_recall_tool.mjs", "test_letters_tool.mjs", "test_slides_tool.mjs", "test_film_tool.mjs", "test_sound_tool.mjs", "test_unzip_tool.mjs", "test_chart_tool.mjs", "test_translate_tool.mjs", "test_subs_tool.mjs", "test_diff_tool.mjs"):
            run = subprocess.run(["node", "--test", str(ROOT / "tests" / name)], capture_output=True, text=True)
            self.assertEqual(run.returncode, 0, run.stdout[-2000:] + run.stderr[-500:])

    def test_shared_parts_are_imported(self):
        """12/29 암호 창을 함께 쓰는 곳으로 옮기고 PDF 쪽 import 를 빠뜨림 → 그 단추를 누를 때만 고장 나서 문법 검사로는 안 보임."""
        shared = set()
        for path in (*TOOLS.glob("pdf/js/ui.js"), *TOOLS.glob("excel/js/parts.js"), *TOOLS.glob("excel/js/libs.js"), *TOOLS.glob("pdf/js/shelf.js")):
            shared |= set(re.findall(r"^export (?:async )?(?:function|const) (\w+)", path.read_text(encoding="utf-8"), re.M))
        self.assertIn("askPassword", shared)
        for path in TOOLS.glob("*/js/*.js"):
            js = re.sub(r"//[^\n]*|/\*.*?\*/", "", path.read_text(encoding="utf-8"), flags=re.S)
            js = re.sub(r"'(?:[^'\\\n]|\\.)*'", "''", js)
            for name in sorted(shared):
                if not re.search(rf"(?<![\w.$]){name}\(", js):
                    continue
                known = re.search(rf"import\s*{{[^}}]*\b{name}\b[^}}]*}}|(?:function\*?|const|let|class)\s+{name}\b|[{{(,]\s*{name}\s*(?=[,}})=:])|\b{name}\s*(?:,\s*\w+\s*)*\)?\s*=>|(?:const|let)\s[^;\n]*\b{name}\b\s*[=,}}\]]|^\s*(?:async )?{name}\([^)]*\)\s*{{", js, re.M)
                self.assertTrue(known, f"{path.relative_to(TOOLS)}: {name} 을 쓰는데 불러오지 않음")

    def test_nothing_leaves_the_browser(self):
        """'파일과 내용은 서버로 보내지 않음' 약속: 보내는 코드·바깥 주소가 들어오면 막음 (문서 규격 이름표 주소는 빼고 봄)."""
        for app in APPS:
            for path in (TOOLS / app / "js").glob("*.js"):
                js = re.sub(r"http://(?:schemas\.openxmlformats\.org/|www\.w3\.org/(?:2000/svg|1999/xhtml)|www\.daisy\.org/z3986/2005/ncx/|www\.idpf\.org/200[67]/op[fs]|purl\.org/dc/elements/1\.1/)", "", path.read_text(encoding="utf-8"))
                self.assertNotRegex(js, r"XMLHttpRequest|sendBeacon|WebSocket|https?://", path.name)
                if path.parent.parent.name == "send" and path.name == "link.js":
                    self.assertEqual(js.count("fetch("), 1)
                    self.assertIn("const HERE = '/wp-json/firstlab/v1/meet';", js)
                    self.assertEqual(set(re.findall(r"ask\(\{ do: '(\w+)', ([^}]*)\}", js)), {("open", "room "), ("shut", "room, code "), ("join", "code, key "), ("swap", "room, side, ...(box && { box: JSON.stringify(box) ")},
                                     "두 기기를 이어 주는 쪽지 말고는 서버로 못 보냄")
                    self.assertNotIn("turn:", js, "파일이 남의 서버를 거쳐 가게 됨")
                    continue
                for call in re.findall(r"\bfetch\([^\n]*", js):
                    self.assertRegex(call, r"^fetch\(at\(", f"{path.name}: 우리 vendor 파일만 받을 수 있음")

    def test_vendor_files_have_licenses(self):
        """가져다 쓴 프로그램은 라이선스 글을 함께 둠. 폴더 이름의 판 번호가 바뀌어야 방문자 브라우저가 새로 받음."""
        for folder in TOOLS.glob("*/vendor/*"):
            if folder.is_dir():
                self.assertRegex(folder.name, r"-\d+\.\d+\.\d+$")
                self.assertTrue(list(folder.glob("LICENSE*")), f"라이선스 없음: {folder.name}")

    def test_css_stays_inside_tool(self):
        files = {TOOLS / app / "tool.css": own for app, own in APPS.items()} | {TOOLS / "list.css": r"\.fl-tools"}
        for path, own in files.items():
            css = re.sub(r"/\*.*?\*/", "", path.read_text(encoding="utf-8"), flags=re.S)
            for selector in re.findall(r"([^{}]+)\{", css):
                if not selector.strip().startswith(("@", "to", "from")):
                    self.assertRegex(selector, own, f"테마 전체에 번지는 규칙: {selector.strip()}")

    def test_style_names_do_not_clash(self):
        """12/29 도구 폴더 이름이 font 라 웹 글꼴과 이름이 겹쳐 그 도구의 모양이 통째로 빠졌음."""
        php = (ROOT / "wordpress/mu-plugins/first-lab-tools.php").read_text(encoding="utf-8")
        fixed = set(re.findall(r"wp_enqueue_style\( 'firstlab-tool-([a-z]+)'", php))
        self.assertEqual(fixed & {folder.name for folder in TOOLS.iterdir() if folder.is_dir()}, set())

    def test_no_lookbehind(self):
        """옛 아이폰(16.3 이하)은 (?<= 가 하나만 있어도 도구 전체가 안 열림."""
        for path in TOOLS.glob("*/js/*.js"):
            self.assertNotRegex(path.read_text(encoding="utf-8"), r"\(\?<[=!]", path.name)

    def test_excel_forms(self):
        for name, sheets in (("estimate-form", 1), ("statement-form", 2)):
            with zipfile.ZipFile(TOOL / f"files/{name}.xlsx") as z:
                xml = [html.unescape(z.read(f"xl/worksheets/sheet{i + 1}.xml").decode()) for i in range(sheets)]
            for sheet in xml:
                self.assertIn("ROUNDDOWN(F12/10,0)", sheet)  # 화면 도구처럼 줄마다 1원 미만 버림
                self.assertIn("SUM(G12:G26)", sheet)
                self.assertIn("일이삼사오육칠팔구", sheet)
            self.assertIn("부가세 별도,부가세 포함,부가세 없음", xml[0])


class EasyToUse(unittest.TestCase):
    """12/29 운영자 '쓰기 편하고 직관적이어야 계속 방문한다' — 기준은 CLAUDE.md '도구 만들 때'."""

    TOOLS = sorted((ROOT / "wordpress/themes/first-lab/tools").glob("*/app.html"))

    def test_few_fields_at_first(self):
        """처음부터 펼쳐진 칸은 8개까지 (품목 칸 3개는 js 가 만듦, 한 종류 문서에만 나오는 칸은 빼고 셈)."""
        for app in self.TOOLS:
            shown = re.sub(r"<(dialog|details)\b.*?</\1>|<fieldset data-only.*?</fieldset>", "", app.read_text(), flags=re.S)
            fields = re.findall(r'<(?:textarea|select|input(?![^>]*type="(?:radio|file|checkbox)"))\b', shown)
            self.assertLessEqual(len(fields), 8, app)

    def test_file_picker_cancel_keeps_window_open(self):
        """창 안에서 사진 고르기를 취소하면 그 신호(cancel)가 창까지 올라와 편집 화면이 닫히던 것."""
        for app in self.TOOLS:
            code = "\n".join(p.read_text() for p in (app.parent / "js").glob("*.js"))
            for name, inner in re.findall(r'<dialog id="(\w+)"[^>]*>(.*?)</dialog>', app.read_text(), flags=re.S):
                for line in re.findall(rf"\$\('{name}'\)\.addEventListener\('cancel'.*", code):
                    self.assertTrue('type="file"' not in inner or "e.target" in line, f"{app}: {name}")

    def test_buttons_say_what_they_do(self):
        for app in self.TOOLS:
            for attrs, inner in re.findall(r"<button\b([^>]*)>(.*?)</button>", app.read_text(), flags=re.S):
                self.assertTrue(re.sub(r"<[^>]+>", "", inner).strip() or "aria-label" in attrs, f"{app}: 이름 없는 단추")

    def test_written_like_a_person(self):
        """12/29 운영자 '전문가가 적는데 초보도 찰떡같이 알아듣게, 요자가 왜 이렇게 많노' → 설명은 합니다체, 표는 견줄 숫자가 있을 때만."""
        for page in (ROOT / "wordpress/themes/first-lab/tools").glob("*/*.html"):
            if page.name in ("app.html", "ui.html"):
                continue
            text = re.sub(r"<h([23])\b.*?</h\1>", "", page.read_text())
            plain = re.sub(r"<[^>]+>", "", text)
            yo = [e for e in re.findall(r"[^\s]*요(?=[.\n]|$)", plain) if not e.endswith("세요")]
            self.assertEqual(yo, [], f"{page.name}: 설명은 '~습니다'로")
            self.assertLessEqual(text.count("<table"), 2, page.name)

    def test_short_lead(self):
        """도구가 첫 화면에 보이게, 위 설명은 짧게."""
        for page in (ROOT / "wordpress/themes/first-lab/tools").glob("*/*.html"):
            text = page.read_text()
            if "{app}" in text:
                lead = re.sub(r"<[^>]+>", "", text.split("{app}")[0]).strip()
                self.assertLessEqual(len(lead), 90, page)


@unittest.skipUnless(shutil.which("php"), "php 없음")
class MeetTest(unittest.TestCase):
    def test_two_devices_find_each_other(self):
        """파일 보내기: 번호는 한 번만, 10분만, 짐작은 막고, 이상한 이름으로 서버 파일을 못 건드림."""
        with tempfile.TemporaryDirectory() as empty:
            r = subprocess.run(["php", "-d", f"sys_temp_dir={empty}", str(ROOT / "tests/php/test_meet.php"), str(ROOT / "wordpress/mu-plugins/first-lab-meet.php")],
                               capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)


@unittest.skipUnless(shutil.which("php"), "php 없음")
class PhoneTableTest(unittest.TestCase):
    def test_cell_text_and_link_stay_together(self):
        """12/29 운영자 화면: 카드로 바뀐 표에서 '사진도 함께 넣어요. / 방법 보기' 가 두 칸처럼 갈라짐."""
        out = subprocess.run(["php", str(ROOT / "tests/php/test_tables.php"), str(ROOT / "wordpress/mu-plugins/first-lab-tables.php")],
                             capture_output=True, text=True, check=True).stdout
        self.assertIn('<div class="fl-cell">사진도 함께 넣어요. <a href="#m">방법 보기</a></div></td>', out)
        self.assertEqual(out.count("<td"), out.count("fl-cell"))


if __name__ == "__main__":
    unittest.main()
