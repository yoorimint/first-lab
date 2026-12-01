"""앱 계산기 (calculators/apps/<id>/ — 다른 저장소에서 만든 큰 계산기를 iframe 으로, mu-plugins/first-lab-calculators.php).

디딤돌대출 계산기 = 사주데이 toss-didim 의 `npm run build:firstlab` 결과. 여기서는 그 결과물이 퍼스트랩에서 쓸 수 있는 모양인지 본다:
검색에 따로 안 뜨게(noindex), 파일 경로가 상대 경로(테마 폴더 안에서 열림), 원본 표시(app.json), 비밀값 없음, 사주데이 서버에서 규정값을 받음.
"""
from __future__ import annotations

import hashlib
import json
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
THEME = ROOT / "wordpress" / "themes" / "first-lab"
APPS = THEME / "calculators" / "apps"
PLUGIN = ROOT / "wordpress" / "mu-plugins" / "first-lab-calculators.php"


class AppBundleTest(unittest.TestCase):
    def test_each_app(self):
        apps = [p for p in APPS.iterdir() if p.is_dir()] if APPS.exists() else []
        for app in apps:
            with self.subTest(app=app.name):
                self.assertRegex(app.name, r"^[a-z0-9-]+$")
                self.assertFalse((THEME / "calculators" / "defs" / f"{app.name}.js").exists(), "defs 와 앱이 같은 id 면 보통 계산기가 이김")
                index = (app / "index.html").read_text(encoding="utf-8")
                self.assertIn('<meta name="robots" content="noindex">', index, "앱 화면만 따로 검색에 뜨지 않게 (검색 대상은 글)")
                refs = re.findall(r'(?:src|href)="([^"]+)"', index)
                self.assertTrue(refs)
                for ref in refs:
                    self.assertTrue(ref.startswith("./"), f"테마 폴더 안에서 열리게 상대 경로: {ref}")
                    self.assertTrue((app / ref[2:].split("?")[0]).is_file(), f"없는 파일: {ref}")  # ?v= 는 캐시 무효화
                meta = json.loads((app / "app.json").read_text(encoding="utf-8"))
                self.assertTrue(meta.get("title") and meta.get("source"), "app.json: 제목·원본")
                for js in app.glob("assets/*.js"):
                    text = js.read_text(encoding="utf-8", errors="ignore")
                    self.assertNotRegex(text, r"sk-ant-|AIza[0-9A-Za-z_-]{20}|BEGIN (RSA )?PRIVATE KEY", "공개 저장소 — 비밀값 금지")

    def test_didimdol(self):
        app = APPS / "didimdol"
        self.assertTrue((app / "index.html").is_file(), "디딤돌대출 계산기: 사주데이 toss-didim 에서 npm run build:firstlab")
        js = "".join(p.read_text(encoding="utf-8", errors="ignore") for p in app.glob("assets/*.js"))
        self.assertIn("https://sajuday.kr", js, "규정값은 사주데이 서버에서 (공식 출처 자동 반영)")
        self.assertIn("https://first-lab.kr/wp-json/firstlab/v1/consult", js, "따로 열었을 때 문의창이 보내는 곳")
        self.assertIn("firstlab-app", js, "글 안에서 높이·상담을 알리는 끼워 넣기 모드")


    def test_app_fits_its_own_frame(self):
        """12/1 운영자 휴대폰: 글 화면 스크립트가 안 돌아 안쪽 스크롤·빈칸 → 앱 안에서 자기 칸 높이를 맞춤.
        앱을 다시 빌드(npm run build:firstlab)하면 index.html 이 새로 생기므로 이 줄이 빠지면 여기서 막음."""
        for app in APPS.iterdir():
            if (app / "index.html").is_file():
                fit = (app / "embed-fit.js").read_text(encoding="utf-8")
                # 휴대폰 캐시가 30일이라 내용이 바뀌면 주소(?v=내용 해시 8자)도 바꿔야 새 파일을 받음 (12/1)
                v = hashlib.sha256((app / "embed-fit.js").read_bytes()).hexdigest()[:8]
                self.assertIn(f'src="./embed-fit.js?v={v}"', (app / "index.html").read_text(encoding="utf-8"), app.name)
                self.assertIn("window.frameElement", fit)
                self.assertIn("document.body.getBoundingClientRect().height", fit)
                self.assertIn("document.documentElement.scrollHeight", fit)  # 넘치는 내용(결과 상자)까지 — 12/1 전문가 모드
                self.assertIn(".sheet-wrap", fit)  # 앱 문의 팝업을 보이는 곳에 (12/1 '단독 팝업으로')

    def test_page_fits_app_itself(self):
        """12/1 운영자 '글 안에 계산기가 왜 또 스크롤이 되지 / 양옆 여백 때문에 너무 짜부':
        높이는 앱 알림에만 기대지 않고 글 화면이 직접 재고(같은 출처), 휴대폰에선 화면 폭을 꽉 채움."""
        src = PLUGIN.read_text(encoding="utf-8")
        script = src[src.index("function firstlab_calc_app_script"):]
        self.assertIn("frame.contentDocument", script)
        self.assertIn("ResizeObserver", script)
        self.assertIn("doc.body.getBoundingClientRect().height", script)  # 처음 높이가 커도 내용에 맞게 줄어듦
        self.assertRegex(script, r"@media \(max-width: 640px\) \{ \.firstlab-app \{ width: 100vw;[^}]*transform: translateX\(-50%\)")
        self.assertNotRegex(script, r"\.firstlab-app \{[^}]*margin-left: -50vw")  # 테마가 margin 을 !important 로 덮음 (12/1 오른쪽으로 밀림)
        self.assertIn("html.embed #app{padding-left:10px", script)
        self.assertIn("setInterval", script)
        self.assertNotIn("consult-ok", script)  # 글 화면은 문의에 답하지 않음 → 앱이 자기 팝업 (12/1 운영자 '단독 팝업으로')  # 휴대폰에서 load 알림을 놓쳐도 다시 잼
        self.assertIn('scrolling="no"', src)    # 안쪽 스크롤 막대 없음
        self.assertNotIn("height:760px", src)     # 처음 높이는 앱 전체 높이(app.json height)
        meta = json.loads((APPS / "didimdol" / "app.json").read_text(encoding="utf-8"))
        self.assertGreaterEqual(meta.get("height", 0), 3150, "휴대폰(320px)에서 잰 앱 전체 높이(안쪽 여백 줄이기 전 3,143px) 이상")


@unittest.skipUnless(shutil.which("php"), "php 없음")
class AppShortcodeTest(unittest.TestCase):
    def test_php(self):
        with tempfile.TemporaryDirectory() as tmp:
            theme = Path(tmp) / "first-lab"
            shutil.copytree(THEME / "calculators", theme / "calculators")
            r = subprocess.run(["php", str(ROOT / "tests" / "php" / "test_calc_app.php"), str(PLUGIN), str(theme)],
                               capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)


if __name__ == "__main__":
    unittest.main()
