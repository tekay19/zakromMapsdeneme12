import asyncio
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
        self._previous_outbound_proxy = os.environ.get("OUTBOUND_PROXY_URL")
        self._previous_proxy_list = os.environ.get("PROXY_LIST")
        self._previous_playwright_proxy_enabled = os.environ.get("PLAYWRIGHT_PROXY_ENABLED")
        self._previous_playwright_proxy_url = os.environ.get("PLAYWRIGHT_PROXY_URL")
        self._previous_playwright_proxy_bypass = os.environ.get("PLAYWRIGHT_PROXY_BYPASS")
        self._previous_http_resolver = os.environ.get("EXTRACT_HTTP_RESOLVER")
        self._previous_http_force_ipv4 = os.environ.get("EXTRACT_HTTP_FORCE_IPV4")
        self._previous_stage2_enabled = os.environ.get("CRAWL_STAGE2_ENABLED")
        self._previous_stage2_skip_confidence = os.environ.get("CRAWL_STAGE2_SKIP_CONFIDENCE")
        self._previous_ocr_enabled = os.environ.get("CRAWL_OCR_ENABLED")
        self._previous_tesseract_cmd = os.environ.get("TESSERACT_CMD")

    def tearDown(self):
        if self._previous_forced is None:
            os.environ.pop("CRAWL_FORCED_EXTRA_FOLLOWUPS", None)
        else:
            os.environ["CRAWL_FORCED_EXTRA_FOLLOWUPS"] = self._previous_forced
        if self._previous_outbound_proxy is None:
            os.environ.pop("OUTBOUND_PROXY_URL", None)
        else:
            os.environ["OUTBOUND_PROXY_URL"] = self._previous_outbound_proxy
        if self._previous_proxy_list is None:
            os.environ.pop("PROXY_LIST", None)
        else:
            os.environ["PROXY_LIST"] = self._previous_proxy_list
        if self._previous_playwright_proxy_enabled is None:
            os.environ.pop("PLAYWRIGHT_PROXY_ENABLED", None)
        else:
            os.environ["PLAYWRIGHT_PROXY_ENABLED"] = self._previous_playwright_proxy_enabled
        if self._previous_playwright_proxy_url is None:
            os.environ.pop("PLAYWRIGHT_PROXY_URL", None)
        else:
            os.environ["PLAYWRIGHT_PROXY_URL"] = self._previous_playwright_proxy_url
        if self._previous_playwright_proxy_bypass is None:
            os.environ.pop("PLAYWRIGHT_PROXY_BYPASS", None)
        else:
            os.environ["PLAYWRIGHT_PROXY_BYPASS"] = self._previous_playwright_proxy_bypass
        if self._previous_http_resolver is None:
            os.environ.pop("EXTRACT_HTTP_RESOLVER", None)
        else:
            os.environ["EXTRACT_HTTP_RESOLVER"] = self._previous_http_resolver
        if self._previous_http_force_ipv4 is None:
            os.environ.pop("EXTRACT_HTTP_FORCE_IPV4", None)
        else:
            os.environ["EXTRACT_HTTP_FORCE_IPV4"] = self._previous_http_force_ipv4
        if self._previous_stage2_enabled is None:
            os.environ.pop("CRAWL_STAGE2_ENABLED", None)
        else:
            os.environ["CRAWL_STAGE2_ENABLED"] = self._previous_stage2_enabled
        if self._previous_stage2_skip_confidence is None:
            os.environ.pop("CRAWL_STAGE2_SKIP_CONFIDENCE", None)
        else:
            os.environ["CRAWL_STAGE2_SKIP_CONFIDENCE"] = self._previous_stage2_skip_confidence
        if self._previous_ocr_enabled is None:
            os.environ.pop("CRAWL_OCR_ENABLED", None)
        else:
            os.environ["CRAWL_OCR_ENABLED"] = self._previous_ocr_enabled
        if self._previous_tesseract_cmd is None:
            os.environ.pop("TESSERACT_CMD", None)
        else:
            os.environ["TESSERACT_CMD"] = self._previous_tesseract_cmd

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

    def test_discovery_finds_button_form_and_onclick_contact_links(self):
        os.environ["CRAWL_FORCED_EXTRA_FOLLOWUPS"] = "0"
        html = """
        <html><body>
          <button data-href="/contact-us">Contact us</button>
          <div onclick="window.location='/support'">Support</div>
          <form action="/about-team"><input type="text" name="message" /></form>
          <iframe src="/privacy"></iframe>
        </body></html>
        """
        soup = main.BeautifulSoup(html, "html.parser")
        links = main.collect_followup_pages(soup, "https://example.com", max_followups=6)

        self.assertIn("https://example.com/contact-us", links)
        self.assertIn("https://example.com/support", links)
        self.assertIn("https://example.com/about-team", links)
        self.assertIn("https://example.com/privacy", links)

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

    def test_form_signals_and_whatsapp_links_are_extracted(self):
        evidence: Dict[str, Set[str]] = {}
        socials: Dict[str, str] = {}
        html = """
        <html><body>
          <a href="tel:+90 555 111 22 33">Telefon</a>
          <a href="https://wa.me/905551112233?text=hello">WhatsApp</a>
          <form action="https://formsubmit.co/team@acme.co">
            <input type="hidden" name="recipientEmail" value="sales [at] acme [dot] co" />
          </form>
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
        self.assertIn("form_action", evidence["team@acme.co"])
        self.assertIn("sales@acme.co", evidence)
        self.assertIn("form_hidden_field", evidence["sales@acme.co"])
        self.assertEqual(socials.get("phone"), "+905551112233")
        self.assertEqual(socials.get("whatsapp"), "https://wa.me/905551112233?text=hello")

    def test_http_proxy_prefers_outbound_proxy_url_over_proxy_list(self):
        os.environ["OUTBOUND_PROXY_URL"] = "http://127.0.0.1:3128"
        os.environ["PROXY_LIST"] = "http://127.0.0.1:9999,http://127.0.0.1:8888"

        mode, proxies = main.resolve_http_proxy_candidates()

        self.assertEqual(mode, "outbound_proxy_url")
        self.assertEqual(proxies, ["http://127.0.0.1:3128"])

    def test_http_proxy_uses_proxy_list_when_outbound_missing(self):
        os.environ.pop("OUTBOUND_PROXY_URL", None)
        os.environ["PROXY_LIST"] = "http://127.0.0.1:9999,http://127.0.0.1:8888"

        mode, proxies = main.resolve_http_proxy_candidates()

        self.assertEqual(mode, "proxy_list")
        self.assertEqual(proxies, ["http://127.0.0.1:9999", "http://127.0.0.1:8888"])

    def test_playwright_proxy_uses_outbound_proxy_and_bypass(self):
        os.environ["PLAYWRIGHT_PROXY_ENABLED"] = "true"
        os.environ["OUTBOUND_PROXY_URL"] = "http://127.0.0.1:3128"
        os.environ["PLAYWRIGHT_PROXY_BYPASS"] = "127.0.0.1,localhost"

        config = main.resolve_playwright_proxy_config()

        self.assertTrue(config["enabled"])
        self.assertEqual(config["mode"], "outbound_proxy_url")
        self.assertEqual(config["proxy"]["server"], "http://127.0.0.1:3128")
        self.assertEqual(config["proxy"]["bypass"], "127.0.0.1,localhost")

    def test_http_session_diagnostics_use_threaded_resolver_and_ipv4_flag(self):
        os.environ["EXTRACT_HTTP_RESOLVER"] = "threaded"
        os.environ["EXTRACT_HTTP_FORCE_IPV4"] = "true"

        diagnostics = main.current_http_session_diagnostics()

        self.assertEqual(diagnostics["resolverMode"], "threaded")
        self.assertEqual(diagnostics["ipFamily"], "ipv4")

    def test_classify_failure_marks_could_not_contact_dns_servers_as_dns_error(self):
        error = main.classify_failure(
            "Cannot connect to host example.com:443 ssl:default [Could not contact DNS servers]"
        )

        self.assertEqual(error.code, "DNS_ERROR")
        self.assertTrue(error.retryable)

    def test_extract_ocr_emails_from_text_handles_plain_and_obfuscated(self):
        evidence: Dict[str, Set[str]] = {}

        found = main.extract_ocr_emails_from_text(
            "Email hello@acme.co sales [at] acme [dot] co",
            evidence,
        )

        self.assertEqual(found, 2)
        self.assertIn("hello@acme.co", evidence)
        self.assertIn("ocr_image", evidence["hello@acme.co"])
        self.assertIn("sales@acme.co", evidence)
        self.assertIn("ocr_image", evidence["sales@acme.co"])

    def test_current_ocr_diagnostics_can_be_disabled(self):
        os.environ["CRAWL_OCR_ENABLED"] = "false"

        diagnostics = main.current_ocr_diagnostics()

        self.assertFalse(diagnostics["ocrEnabled"])
        self.assertFalse(diagnostics["ocrAvailable"])
        self.assertEqual(diagnostics["ocrReason"], "disabled")

    def test_evaluate_stage2_decision_runs_for_no_emails(self):
        should_run, reason = main.evaluate_stage2_decision({}, remaining_pages=3)

        self.assertTrue(should_run)
        self.assertEqual(reason, "no_emails_found")

    def test_evaluate_stage2_decision_skips_for_high_confidence_results(self):
        os.environ["CRAWL_STAGE2_SKIP_CONFIDENCE"] = "55"
        evidence = {"team@acme.co": {"mailto", "json_ld"}}

        should_run, reason = main.evaluate_stage2_decision(evidence, remaining_pages=3)

        self.assertFalse(should_run)
        self.assertEqual(reason, "confidence_threshold_reached")

    def test_build_extract_load_policy_sheds_low_priority_stage2(self):
        policy = main.build_extract_load_policy(
            {"activeRequests": 20, "maxConcurrent": 24},
            "low_confidence_partial_result",
        )

        self.assertTrue(policy["degradeStage2"])
        self.assertFalse(policy["allowStage2"])
        self.assertTrue(policy["degradeOcr"])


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


class Stage2FlowTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self._previous_forced = os.environ.get("CRAWL_FORCED_EXTRA_FOLLOWUPS")
        self._previous_render_wait = os.environ.get("CRAWL_STAGE2_RENDER_WAIT_MS")
        os.environ["CRAWL_FORCED_EXTRA_FOLLOWUPS"] = "0"
        os.environ["CRAWL_STAGE2_RENDER_WAIT_MS"] = "0"

    def tearDown(self):
        if self._previous_forced is None:
            os.environ.pop("CRAWL_FORCED_EXTRA_FOLLOWUPS", None)
        else:
            os.environ["CRAWL_FORCED_EXTRA_FOLLOWUPS"] = self._previous_forced
        if self._previous_render_wait is None:
            os.environ.pop("CRAWL_STAGE2_RENDER_WAIT_MS", None)
        else:
            os.environ["CRAWL_STAGE2_RENDER_WAIT_MS"] = self._previous_render_wait

    async def test_run_stage2_collects_rendered_followups(self):
        responses = {
            "https://example.com": (
                """
                <html><body>
                  <div id="app"></div>
                  <a href="/contact">Contact</a>
                </body></html>
                """,
                None,
                "https://example.com",
            ),
            "https://example.com/contact": (
                """
                <html><body>
                  <div data-email="team@acme.co"></div>
                </body></html>
                """,
                None,
                "https://example.com/contact",
            ),
        }
        calls = []
        original_fetch_rendered_html = main.fetch_rendered_html

        async def fake_fetch_rendered_html(url, *args, **kwargs):
            calls.append(url)
            return responses[url]

        main.fetch_rendered_html = fake_fetch_rendered_html
        try:
            evidence: Dict[str, Set[str]] = {}
            socials: Dict[str, str] = {}
            result = await main.run_stage2(
                base_url="https://example.com",
                max_followups=2,
                timeout_sec=10,
                max_concurrency=2,
                allow_ocr=False,
                evidence=evidence,
                socials=socials,
            )
        finally:
            main.fetch_rendered_html = original_fetch_rendered_html

        self.assertEqual(
            calls,
            ["https://example.com", "https://example.com/contact"],
        )
        self.assertEqual(result["pagesVisited"], 2)
        self.assertEqual(result["diagnostics"]["followupCount"], 1)
        self.assertEqual(result["diagnostics"]["followupAttempted"], 1)
        self.assertEqual(result["diagnostics"]["followupSuccess"], 1)
        self.assertIn("team@acme.co", evidence)
        self.assertIn("contact_page_bonus", evidence["team@acme.co"])

    async def test_run_stage2_uses_ocr_when_rendered_html_has_no_email(self):
        responses = {
            "https://example.com": (
                """
                <html><body>
                  <a href="/contact">Contact</a>
                </body></html>
                """,
                None,
                "https://example.com",
            ),
            "https://example.com/contact": (
                "<html><body><img src=\"/mail.png\" alt=\"mail\" /></body></html>",
                None,
                "https://example.com/contact",
            ),
        }
        original_fetch_rendered_html = main.fetch_rendered_html
        original_current_ocr_diagnostics = main.current_ocr_diagnostics
        original_fetch_rendered_screenshot = main.fetch_rendered_screenshot
        original_extract_text_from_screenshot = main.extract_text_from_screenshot

        async def fake_fetch_rendered_html(url, *args, **kwargs):
            return responses[url]

        async def fake_fetch_rendered_screenshot(url, *args, **kwargs):
            marker = b"main" if url.endswith(".com") else b"contact"
            return marker, None, url

        def fake_current_ocr_diagnostics():
            return {
                "ocrEnabled": True,
                "ocrAvailable": True,
                "ocrReason": "ready",
                "tesseractCmd": "C:\\fake\\tesseract.exe",
                "ocrDependencyError": None,
            }

        def fake_extract_text_from_screenshot(image_bytes):
            if image_bytes == b"contact":
                return "rendered team@acme.co", None
            return "", None

        main.fetch_rendered_html = fake_fetch_rendered_html
        main.current_ocr_diagnostics = fake_current_ocr_diagnostics
        main.fetch_rendered_screenshot = fake_fetch_rendered_screenshot
        main.extract_text_from_screenshot = fake_extract_text_from_screenshot
        try:
            evidence: Dict[str, Set[str]] = {}
            socials: Dict[str, str] = {}
            result = await main.run_stage2(
                base_url="https://example.com",
                max_followups=2,
                timeout_sec=10,
                max_concurrency=2,
                allow_ocr=True,
                evidence=evidence,
                socials=socials,
            )
        finally:
            main.fetch_rendered_html = original_fetch_rendered_html
            main.current_ocr_diagnostics = original_current_ocr_diagnostics
            main.fetch_rendered_screenshot = original_fetch_rendered_screenshot
            main.extract_text_from_screenshot = original_extract_text_from_screenshot

        self.assertEqual(result["diagnostics"]["ocrAttemptedPages"], 2)
        self.assertEqual(result["diagnostics"]["ocrPagesWithEmails"], 1)
        self.assertIn("team@acme.co", evidence)
        self.assertIn("ocr_image", evidence["team@acme.co"])
        self.assertIn("contact_page_bonus", evidence["team@acme.co"])

    async def test_extract_contact_data_runs_stage2_when_stage1_is_empty(self):
        original_run_stage1 = main.run_stage1
        original_run_stage2 = main.run_stage2

        async def fake_run_stage1(**kwargs):
            return {
                "pagesVisited": 1,
                "metaTitle": "Example",
                "metaDescription": "",
                "diagnostics": {"attempted": True, "mainFetchOk": True, "followupCount": 0, "followupSuccess": 0},
            }

        async def fake_run_stage2(**kwargs):
            kwargs["evidence"]["hello@acme.co"] = {"visible_text", "contact_page_bonus"}
            return {
                "pagesVisited": 2,
                "metaTitle": "Example Rendered",
                "metaDescription": "Rendered description",
                "diagnostics": {"attempted": True, "mainFetchOk": True, "followupCount": 1, "followupSuccess": 1},
            }

        main.run_stage1 = fake_run_stage1
        main.run_stage2 = fake_run_stage2
        try:
            response = await main.extract_contact_data(main.ExtractRequest(url="https://example.com"))
        finally:
            main.run_stage1 = original_run_stage1
            main.run_stage2 = original_run_stage2

        self.assertTrue(response.ok)
        self.assertEqual(response.emails, ["hello@acme.co"])
        self.assertEqual(response.stagesUsed, ["stage1", "stage2"])
        self.assertEqual(response.pagesVisited, 3)
        self.assertGreaterEqual(response.stage2DurationMs, 0)
        self.assertEqual(response.diagnostics["stage2"]["triggerReason"], "no_emails_found")


class ExtractWorkControllerTests(unittest.IsolatedAsyncioTestCase):
    async def test_controller_deduplicates_same_url_inflight(self):
        controller = main.ExtractWorkController(
            max_concurrent=2,
            per_host_max_concurrent=1,
            queue_wait_timeout_ms=1000,
            local_cache_ttl_sec=30,
        )
        calls = 0

        async def fake_work(_meta):
            nonlocal calls
            calls += 1
            await asyncio.sleep(0.05)
            return main.ExtractResponse(
                ok=True,
                emails=["team@acme.co"],
                socials={},
                metaTitle="",
                metaDescription="",
                emailEvidence={},
                diagnostics={},
                stagesUsed=["stage1"],
                stage1DurationMs=1,
                stage2DurationMs=0,
                pagesVisited=1,
                durationMs=10,
                costEstimateUsd=0.0,
                error=None,
            )

        first, second = await asyncio.gather(
            controller.run("https://example.com", fake_work),
            controller.run("https://example.com", fake_work),
        )

        self.assertEqual(calls, 1)
        self.assertEqual(first[0].emails, ["team@acme.co"])
        self.assertEqual(second[0].emails, ["team@acme.co"])
        self.assertEqual({first[1]["executionMode"], second[1]["executionMode"]}, {"fresh", "inflight_dedupe_wait"})

    async def test_controller_serves_recent_memory_cache(self):
        controller = main.ExtractWorkController(
            max_concurrent=2,
            per_host_max_concurrent=1,
            queue_wait_timeout_ms=1000,
            local_cache_ttl_sec=30,
        )
        calls = 0

        async def fake_work(_meta):
            nonlocal calls
            calls += 1
            return main.ExtractResponse(
                ok=True,
                emails=["cache@acme.co"],
                socials={},
                metaTitle="",
                metaDescription="",
                emailEvidence={},
                diagnostics={},
                stagesUsed=["stage1"],
                stage1DurationMs=1,
                stage2DurationMs=0,
                pagesVisited=1,
                durationMs=10,
                costEstimateUsd=0.0,
                error=None,
            )

        await controller.run("https://example.com", fake_work)
        cached_response, cached_meta = await controller.run("https://example.com", fake_work)

        self.assertEqual(calls, 1)
        self.assertEqual(cached_response.emails, ["cache@acme.co"])
        self.assertEqual(cached_meta["executionMode"], "memory_cache")


if __name__ == "__main__":
    unittest.main()
