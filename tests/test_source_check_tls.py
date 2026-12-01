import ssl
import unittest
import urllib.error
from unittest import mock

from bot import source_check


class LegacyTlsTest(unittest.TestCase):
    """11/30 yongin.go.kr: 옛 TLS 라 handshake failure → 근거 '못 엶'으로 관문 보류. 한 번 더 옛 설정으로 연다."""

    def test_retries_with_legacy_context_on_ssl_error(self):
        calls = []

        def fake(req, timeout=None, context=None):
            calls.append(context)
            if context is None:
                raise urllib.error.URLError(ssl.SSLError(1, "sslv3 alert handshake failure"))
            return "ok"

        with mock.patch("urllib.request.urlopen", fake):
            self.assertEqual(source_check._urlopen("req", 5), "ok")
        self.assertEqual(len(calls), 2)
        self.assertIsInstance(calls[1], ssl.SSLContext)

    def test_other_errors_not_retried(self):
        def fake(req, timeout=None, context=None):
            raise urllib.error.URLError(ConnectionRefusedError())

        with mock.patch("urllib.request.urlopen", fake):
            with self.assertRaises(urllib.error.URLError):
                source_check._urlopen("req", 5)


if __name__ == "__main__":
    unittest.main()
