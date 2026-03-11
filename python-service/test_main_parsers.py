import os
import sys
import unittest
from pathlib import Path
from typing import Dict, Set




PYTHON_SERVICE_DIR = Path(__file__).resolve().parent
if str(PYTHON_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(PYTHON_SERVICE_DIR))

import main  # noqa: E402


def encode_cfemail(email: str, key: int = 0x42) -> str:
    parts = [key] + [ord(ch) ^ key for ch in email]
    return "".join(f"{byte:02x}" for byte in parts)


class ParserLayerTests(unittest.TestCase):
    def setUp(self):
        self._previous_forced = os.environ.get("CRAWL_FORCED_EXTRA_FOLLOWUPS")

    def tearDown(self):
        if self._previous_forced is None:
            os.environ.pop("CRAWL_FORCED_EXTRA_FOLLOWUPS", None)
        else:
            os.environ["CRAWL_FORCED_EXTRA_FOLLOWUPS"] = self._previous_forced

    def test_discovery_scans_multilang_and_forced_paths(self):
        os.environ["CRAWL_FORCED_EXTRA_FOLLOWUPS"] = "3"
        html = """
        <html><body>
          <a href="/iletisim">Bize Ulasin</a>
          <a href="/company">Hakkimizda</a>
          <a href="/normal">Normal</a>
        </body></html>
        """
        soup = main.BeautifulSoup(html, "html.parser")
        links = main.collect_followup_pages(soup, "https://example.com", max_followups=4)

        self.assertIn("https://example.com/iletisim", links)
        self.assertIn("https://example.com/contact", links)
        self.assertIn("https://example.com/about", links)

    def test_discovery_deduplicates_tracking_variants_and_skips_assets(self):
        html = """
        <html><body>
          <a href="/contact?ref=nav">Contact</a>
          <a href="/contact#footer">Contact again</a>
          <a href="/brochure.pdf">Brochure</a>
        </body></html>
        """
        soup = main.BeautifulSoup(html, "html.parser")
        links = main.collect_followup_pages(soup, "https://example.com", max_followups=4)

        self.assertEqual(links.count("https://example.com/contact"), 1)
        self.assertNotIn("https://example.com/brochure.pdf", links)

    def test_obfuscation_and_script_concat_extract(self):
        evidence: Dict[str, Set[str]] = {}
        socials: Dict[str, str] = {}
        html = """
        <html><body>
          <p>Email: sales [at] acme [dot] co</p>
          <script>const mail = 'sales' + '@' + 'acme.co';</script>
        </body></html>
        """

        main.process_html_content(
            html=html,
            page_url="https://example.com/contact",
            evidence=evidence,
            socials=socials,
            add_contact_bonus=False,
        )

        self.assertIn("sales@acme.co", evidence)
        self.assertIn("obfuscated_text", evidence["sales@acme.co"])
        self.assertIn("script_concat", evidence["sales@acme.co"])

    def test_cloudflare_cfemail_decode(self):
        evidence: Dict[str, Set[str]] = {}
        socials: Dict[str, str] = {}
        encoded = encode_cfemail("info@acme.co")
        html = f"""
        <html><body>
          <a class="__cf_email__" data-cfemail="{encoded}">[email protected]</a>
        </body></html>
        """

        main.process_html_content(
            html=html,
            page_url="https://example.com",
            evidence=evidence,
            socials=socials,
            add_contact_bonus=False,
        )

        self.assertIn("info@acme.co", evidence)
        self.assertIn("cloudflare_cfemail", evidence["info@acme.co"])

    def test_json_ld_extracts_email_phone_and_same_as_social(self):
        evidence: Dict[str, Set[str]] = {}
        socials: Dict[str, str] = {}
        html = """
        <html><head>
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "Organization",
              "email": "team@acme.co",
              "sameAs": ["https://www.linkedin.com/company/example"],
              "contactPoint": {
                "@type": "ContactPoint",
                "telephone": "+90 212 555 00 00"
              }
            }
          </script>
        </head><body></body></html>
        """

        main.process_html_content(
            html=html,
            page_url="https://example.com",
            evidence=evidence,
            socials=socials,
            add_contact_bonus=False,
        )

        self.assertIn("team@acme.co", evidence)
        self.assertIn("json_ld", evidence["team@acme.co"])
        self.assertEqual(socials.get("phone"), "+90 212 555 00 00")
        self.assertEqual(
            socials.get("linkedin"),
            "https://www.linkedin.com/company/example",
        )

    def test_visible_text_ignores_script_and_style_noise(self):
        evidence: Dict[str, Set[str]] = {}
        socials: Dict[str, str] = {}
        html = """
        <html>
          <head>
            <style>.hero::after { content: "style@noise.test"; }</style>
          </head>
          <body>
            <script>window.debugEmail = "debug@noise.test";</script>
            <p>Reach us at support@acme.co</p>
          </body>
        </html>
        """

        main.process_html_content(
            html=html,
            page_url="https://example.com",
            evidence=evidence,
            socials=socials,
            add_contact_bonus=False,
        )

        self.assertIn("support@acme.co", evidence)
        self.assertNotIn("debug@noise.test", evidence)
        self.assertNotIn("style@noise.test", evidence)

    def test_attribute_sources_extract_more_emails_without_extra_fetches(self):
        evidence: Dict[str, Set[str]] = {}
        socials: Dict[str, str] = {}
        html = """
        <html><body>
          <div data-email="team@acme.co"></div>
          <button data-user="sales" data-domain="acme.co">Email Sales</button>
          <form action="mailto:hello@acme.co"></form>
        </body></html>
        """

        main.process_html_content(
            html=html,
            page_url="https://example.com/contact",
            evidence=evidence,
            socials=socials,
            add_contact_bonus=False,
        )

        self.assertIn("team@acme.co", evidence)
        self.assertIn("sales@acme.co", evidence)
        self.assertIn("hello@acme.co", evidence)
        self.assertIn("obfuscated_text", evidence["sales@acme.co"])
        self.assertIn("mailto", evidence["hello@acme.co"])


class Stage1FlowTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self._previous_forced = os.environ.get("CRAWL_FORCED_EXTRA_FOLLOWUPS")
        os.environ["CRAWL_FORCED_EXTRA_FOLLOWUPS"] = "0"

    def tearDown(self):
        if self._previous_forced is None:
            os.environ.pop("CRAWL_FORCED_EXTRA_FOLLOWUPS", None)
        else:
            os.environ["CRAWL_FORCED_EXTRA_FOLLOWUPS"] = self._previous_forced

    async def test_run_stage1_stops_after_primary_followup_when_confident(self):
        responses = {
            "https://example.com": (
                """
                <html><body>
                  <a href="/contact">Contact</a>
                  <a href="/about">About</a>
                  <a href="/team">Team</a>
                </body></html>
                """,
                None,
                200,
            ),
            "https://example.com/contact": (
                """
                <html><body>
                  <a href="mailto:info@acme.co">Email</a>
                  <a href="mailto:sales@acme.co">Sales</a>
                </body></html>
                """,
                None,
                200,
            ),
            "https://example.com/about": ("<html><body>About</body></html>", None, 200),
            "https://example.com/team": ("<html><body>Team</body></html>", None, 200),
        }
        calls = []
        original_fetch_html = main.fetch_html

        async def fake_fetch_html(url, *args, **kwargs):
            calls.append(url)
            return responses[url]

        main.fetch_html = fake_fetch_html
        try:
            evidence: Dict[str, Set[str]] = {}
            socials: Dict[str, str] = {}
            result = await main.run_stage1(
                base_url="https://example.com",
                max_followups=3,
                timeout_sec=10,
                max_concurrency=3,
                evidence=evidence,
                socials=socials,
            )
        finally:
            main.fetch_html = original_fetch_html

        self.assertEqual(
            calls,
            ["https://example.com", "https://example.com/contact"],
        )
        self.assertEqual(result["pagesVisited"], 2)
        self.assertEqual(result["diagnostics"]["followupCount"], 3)
        self.assertEqual(result["diagnostics"]["followupAttempted"], 1)
        self.assertEqual(result["diagnostics"]["followupSuccess"], 1)
        self.assertEqual(
            result["diagnostics"]["followupEarlyStop"],
            "high_confidence_primary_followup",
        )
        self.assertIn("info@acme.co", evidence)
        self.assertIn("sales@acme.co", evidence)

    async def test_run_stage1_continues_after_single_email_to_collect_more(self):
        responses = {
            "https://example.com": (
                """
                <html><body>
                  <a href="/contact">Contact</a>
                  <a href="/about">About</a>
                  <a href="/team">Team</a>
                </body></html>
                """,
                None,
                200,
            ),
            "https://example.com/contact": (
                '<html><body><a href="mailto:info@acme.co">Email</a></body></html>',
                None,
                200,
            ),
            "https://example.com/about": (
                '<html><body><a href="mailto:sales@acme.co">Sales</a></body></html>',
                None,
                200,
            ),
            "https://example.com/team": ("<html><body>Team</body></html>", None, 200),
        }
        calls = []
        original_fetch_html = main.fetch_html

        async def fake_fetch_html(url, *args, **kwargs):
            calls.append(url)
            return responses[url]

        main.fetch_html = fake_fetch_html
        try:
            evidence: Dict[str, Set[str]] = {}
            socials: Dict[str, str] = {}
            result = await main.run_stage1(
                base_url="https://example.com",
                max_followups=3,
                timeout_sec=10,
                max_concurrency=3,
                evidence=evidence,
                socials=socials,
            )
        finally:
            main.fetch_html = original_fetch_html

        self.assertEqual(
            calls,
            [
                "https://example.com",
                "https://example.com/contact",
                "https://example.com/about",
            ],
        )
        self.assertEqual(result["diagnostics"]["followupAttempted"], 2)
        self.assertEqual(result["diagnostics"]["followupSuccess"], 2)
        self.assertEqual(
            result["diagnostics"]["followupEarlyStop"],
            "high_confidence_followup",
        )
        self.assertIn("info@acme.co", evidence)
        self.assertIn("sales@acme.co", evidence)


if __name__ == "__main__":
    unittest.main()
