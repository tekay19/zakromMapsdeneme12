import asyncio
import os
import socket
import sys
import unittest
from pathlib import Path

PYTHON_SERVICE_DIR = Path(__file__).resolve().parent
if str(PYTHON_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(PYTHON_SERVICE_DIR))

import main  # noqa: E402


def run(coro):
    return asyncio.run(coro)


class SsrfGuardTests(unittest.TestCase):
    def setUp(self):
        os.environ.pop("SCRAPER_ALLOW_PRIVATE_TARGETS", None)
        self._original_resolver = main.resolve_host_addresses
        main.clear_outbound_resolution_cache()

    def tearDown(self):
        main.resolve_host_addresses = self._original_resolver
        os.environ.pop("SCRAPER_ALLOW_PRIVATE_TARGETS", None)
        main.clear_outbound_resolution_cache()

    def test_blocks_private_loopback_and_metadata_literal_ips(self):
        for url in [
            "http://127.0.0.1/",
            "http://10.0.0.1/admin",
            "http://192.168.1.1/",
            "http://172.16.5.5/",
            "http://169.254.169.254/latest/meta-data/",
            "http://[::1]/",
            "http://0.0.0.0/",
            "http://[::ffff:127.0.0.1]/",
        ]:
            self.assertIsNotNone(run(main.assert_outbound_url_allowed(url)), url)

    def test_blocks_local_hostnames_without_resolving(self):
        async def never_called(_host):
            raise AssertionError("resolver must not be used for blocked hostnames")

        main.resolve_host_addresses = never_called
        for url in ["http://localhost/", "http://metadata.google.internal/", "http://printer.local/", "http://db.internal/"]:
            self.assertIsNotNone(run(main.assert_outbound_url_allowed(url)), url)

    def test_allows_public_literal_ip(self):
        self.assertIsNone(run(main.assert_outbound_url_allowed("http://93.184.216.34/")))

    def test_blocks_hostname_resolving_to_private_address(self):
        async def fake_resolver(_host):
            return ["93.184.216.34", "10.1.2.3"]  # one private answer is enough to block

        main.resolve_host_addresses = fake_resolver
        self.assertEqual(run(main.assert_outbound_url_allowed("https://rebind.example.com/")), "SSRF_BLOCKED_HOST")

    def test_allows_hostname_resolving_to_public_address(self):
        async def fake_resolver(_host):
            return ["93.184.216.34"]

        main.resolve_host_addresses = fake_resolver
        self.assertIsNone(run(main.assert_outbound_url_allowed("https://example.com/contact")))

    def test_fails_closed_when_dns_resolution_fails(self):
        async def failing_resolver(_host):
            raise socket.gaierror("no such host")

        main.resolve_host_addresses = failing_resolver
        self.assertEqual(run(main.assert_outbound_url_allowed("https://nope.example.com/")), "DNS_RESOLVE_FAILED")

    def test_rejects_non_http_schemes(self):
        self.assertIsNotNone(run(main.assert_outbound_url_allowed("file:///etc/passwd")))
        self.assertIsNotNone(run(main.assert_outbound_url_allowed("ftp://93.184.216.34/")))

    def test_env_override_allows_private_targets(self):
        os.environ["SCRAPER_ALLOW_PRIVATE_TARGETS"] = "true"
        self.assertIsNone(run(main.assert_outbound_url_allowed("http://127.0.0.1:8000/")))

    def test_next_redirect_url_resolves_relative_locations(self):
        self.assertEqual(main.next_redirect_url(301, "/contact", "https://example.com/x/y"), "https://example.com/contact")
        self.assertEqual(main.next_redirect_url(302, "https://other.example.com/", "https://example.com/"), "https://other.example.com/")
        self.assertIsNone(main.next_redirect_url(200, "/contact", "https://example.com/"))
        self.assertIsNone(main.next_redirect_url(301, None, "https://example.com/"))

    def test_default_bind_host_is_loopback(self):
        os.environ.pop("PYTHON_BIND_HOST", None)
        self.assertEqual(main.resolve_bind_host(), "127.0.0.1")


if __name__ == "__main__":
    unittest.main()
