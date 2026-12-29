"""웹 도구 페이지 (mu-plugins/first-lab-tools.php, 테마 tools/): 화면·검색 정보·페이지 만들기·엑셀 양식·계산."""
from __future__ import annotations

import html
import json
import re
import shutil
import subprocess
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
THEME = ROOT / "wordpress" / "themes" / "first-lab"
TOOL = THEME / "tools" / "documents"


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
                self.assertIn(f'data-type="{page["type"]}"', page_html)
                self.assertNotRegex(page_html, r"\{(app|files|type)\}")
                self.assertNotIn("<iframe", page_html)  # 12/1 운영자: 글 안에서 또 스크롤되지 않게
                self.assertNotIn("<h1", page_html)       # 제목은 페이지 제목 하나만
                self.assertGreater(len(re.sub(r"<[^>]+>|\s", "", page_html)), 2500, "얇은 페이지로 보이지 않게")
                for path in re.findall(r'https://x\.test/theme/([^"?]+)', page_html):
                    self.assertTrue((THEME / path).is_file(), f"없는 파일: {path}")
                ids = re.findall(r'\sid="([^"]+)"', page_html)
                self.assertEqual(len(ids), len(set(ids)))

    def test_search_info(self):
        for slug, page in self.out["pages"].items():
            with self.subTest(slug=slug):
                self.assertFalse(slug.endswith("-calculator"), "이 꼬리는 검색에서 빠짐 (first-lab-calc-home.php)")
                self.assertLessEqual(len(page["seo_title"]), 40)
                self.assertTrue(60 <= len(page["description"]) <= 120, len(page["description"]))
                self.assertTrue((TOOL / f"images/{slug}-og.png").is_file())
                app, faq = self.out["schema"][slug]["@graph"]
                self.assertEqual(app["@type"], "WebApplication")
                shown = len(re.findall(r'<h3 class="fl-q">', self.out["html"][slug]))
                self.assertEqual(len(faq["mainEntity"]), shown, "화면의 질문과 구조화 데이터의 질문이 같아야 함")
                self.assertGreaterEqual(shown, 5)

    def test_modules_are_versioned(self):
        for page_html in self.out["html"].values():
            imports = json.loads(re.search(r'<script type="importmap">(.*?)</script>', page_html)[1])["imports"]
            self.assertEqual({Path(u).name for u in imports}, {p.name for p in (TOOL / "js").glob("*.js")})
            self.assertTrue(all(re.search(r"\?v=[0-9a-f]{8}$", v) for v in imports.values()))

    def test_sync_is_safe(self):
        sync = self.out["sync"]
        self.assertEqual(sync["first"], [2, ["estimate:publish", "transaction-statement:publish"]])
        self.assertEqual(sync["same"], 2)
        self.assertEqual(sync["changed"], [4, 2])
        self.assertEqual(sync["trashed"], ["trash", 2])
        self.assertEqual(sync["taken"], "다른 글")
        self.assertEqual(self.out["other"], "", "다른 페이지에서는 아무것도 안 함")

    def test_header_links_are_pages(self):
        header = (THEME / "parts/header.html").read_text(encoding="utf-8")
        for slug in self.out["pages"]:
            self.assertIn(f'"/{slug}/"', header, "머리글에서 찾아갈 수 있게")


class ToolFilesTest(unittest.TestCase):
    def test_calculation(self):
        run = subprocess.run(["node", "--test", str(ROOT / "tests/test_documents_tool.mjs")], capture_output=True, text=True)
        self.assertEqual(run.returncode, 0, run.stdout[-2000:] + run.stderr[-500:])

    def test_nothing_leaves_the_browser(self):
        """'적은 내용은 이 기기에만 저장' 약속: 보내는 코드가 들어오면 막음."""
        js = "".join(p.read_text(encoding="utf-8") for p in (TOOL / "js").glob("*.js"))
        self.assertNotRegex(js, r"\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|https?://")

    def test_css_stays_inside_tool(self):
        css = re.sub(r"/\*.*?\*/", "", (TOOL / "tool.css").read_text(encoding="utf-8"), flags=re.S)
        for selector in re.findall(r"([^{}]+)\{", css):
            if not selector.strip().startswith("@"):
                self.assertRegex(selector, r"\.dt|#(pages|items)|post-title", f"테마 전체에 번지는 규칙: {selector.strip()}")

    def test_excel_forms(self):
        for name, sheets in (("estimate-form", 1), ("statement-form", 2)):
            with zipfile.ZipFile(TOOL / f"files/{name}.xlsx") as z:
                xml = [html.unescape(z.read(f"xl/worksheets/sheet{i + 1}.xml").decode()) for i in range(sheets)]
            for sheet in xml:
                self.assertIn("ROUNDDOWN(F12/10,0)", sheet)  # 화면 도구처럼 줄마다 1원 미만 버림
                self.assertIn("SUM(G12:G26)", sheet)
                self.assertIn("일이삼사오육칠팔구", sheet)
            self.assertIn("부가세 별도,부가세 포함,부가세 없음", xml[0])


if __name__ == "__main__":
    unittest.main()
