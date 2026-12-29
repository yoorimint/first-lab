"""도구 파일을 내보내는 서버 설정: 줄여 보내기, wasm 형식, 부품 30일 기억, 큰 조각 되풀이 받기 막기, 마이크 (12/30)."""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = (ROOT / "server/nginx/first-lab.conf").read_text(encoding="utf-8")
HTTP = (ROOT / "server/nginx/first-lab-http.conf").read_text(encoding="utf-8")
HEADERS = (ROOT / "server/nginx/first-lab-headers.conf").read_text(encoding="utf-8")
TOOLS = ROOT / "wordpress/themes/first-lab/tools"
LOCATIONS = [(re.compile(pattern, re.I if mark == "~*" else 0), body)
             for mark, pattern, body in re.findall(r"\n    location (~\*?) (\S+) \{\n(.*?)\n    \}", SITE, re.S)]


def block(url):
    """nginx 처럼 위에서부터 처음 맞는 자리"""
    return next((body for pattern, body in LOCATIONS if pattern.search(url)), "")


class ToolFiles(unittest.TestCase):
    def test_text_is_compressed(self):
        self.assertRegex(SITE, r"\n    gzip on;")
        for kind in ("text/css", "application/javascript", "application/wasm"):
            self.assertRegex(SITE, rf"gzip_types [^;]*{re.escape(kind)}")

    def test_every_vendor_file_is_remembered(self):
        for path in TOOLS.glob("*/vendor/*/**/*"):
            if path.suffix not in {".bin", ".gz", ".wasm", ".js", ".css", ".bcmap", ".pfb", ".ttf", ".icc", ".json"}:
                continue
            url = "/wp-content/themes/first-lab/tools/" + path.relative_to(TOOLS).as_posix()
            with self.subTest(url):
                body = block(url)
                self.assertIn("expires 30d;", body)
                self.assertIn("first-lab-headers.conf", body)  # expires 가 있는 자리는 보안 헤더를 따로 넣어야 함
                self.assertEqual("limit_req zone=firstlab_parts" in body, url.endswith(".gz.bin"))
                self.assertEqual("application/wasm wasm" in body, url.endswith(".wasm"))

    def test_limit_never_blocks_one_visitor(self):
        """한 사람이 모든 도구의 조각을 두 번씩 받아도 안 막혀야 함."""
        burst = int(re.search(r"zone=firstlab_parts burst=(\d+) nodelay", SITE)[1])
        self.assertGreaterEqual(burst, 2 * len(list(TOOLS.glob("*/vendor/**/*.gz.bin"))))
        self.assertIn("zone=firstlab_parts:10m rate=", HTTP)

    def test_microphone_only_for_us(self):
        self.assertIn("microphone=(self)", HEADERS)


if __name__ == "__main__":
    unittest.main()
