"""쿠팡 파트너스 위젯 (12/15 운영자): 글 첫 문단 아래·중간·끝에 하나씩 (wordpress/mu-plugins/first-lab-coupang.php)."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PLUGIN = ROOT / "wordpress" / "mu-plugins" / "first-lab-coupang.php"
SPEC = ROOT / "wordpress" / "themes" / "first-lab" / "coupang.json"


class CoupangSpecTest(unittest.TestCase):
    def test_spec(self):
        spec = json.loads(SPEC.read_text(encoding="utf-8"))
        self.assertTrue(1 <= len(spec["widgets"]) <= 3)
        self.assertTrue(spec["tracking_code"])
        self.assertTrue(spec["posts"] == "all" or all(isinstance(p, int) for p in spec["posts"]))


@unittest.skipUnless(shutil.which("php"), "php 없음")
class CoupangPlaceTest(unittest.TestCase):
    def test_php(self):
        r = subprocess.run(["php", str(ROOT / "tests" / "php" / "test_coupang.php"), str(PLUGIN)], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)


if __name__ == "__main__":
    unittest.main()
