import asyncio
import ipaddress
import json
import math
import os
import random
import re
import shutil
import socket
import time
import urllib.parse
from collections import deque
from contextlib import asynccontextmanager
from html import unescape
from io import BytesIO
from typing import Any, Awaitable, Callable, Dict, List, Optional, Set, Tuple
from urllib.parse import unquote, urljoin, urlparse

from aiohttp import ClientError, ClientSession, ClientTimeout, TCPConnector
from aiohttp.resolver import ThreadedResolver
from bs4 import BeautifulSoup, Comment
from fastapi import FastAPI
from pydantic import BaseModel


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await get_http_session()
    try:
        yield
    finally:
        await close_http_session()
        await _browser_pool.shutdown()


app = FastAPI(lifespan=lifespan)

# ─────────────────────────────────────────────────
#   Configuration
# ─────────────────────────────────────────────────

def parse_int_env(key: str, default: int, min_val: Optional[int] = None, max_val: Optional[int] = None) -> int:
    try:
        val = int(os.getenv(key, str(default)))
        if min_val is not None:
            val = max(min_val, val)
        if max_val is not None:
            val = min(max_val, val)
        return val
    except Exception:
        return default

def parse_float_env(key: str, default: float, min_val: Optional[float] = None) -> float:
    try:
        parsed = float(os.getenv(key, str(default)))
        if min_val is not None:
            parsed = max(min_val, parsed)
        return parsed
    except Exception:
        return default

def parse_bool_env(key: str, default: bool) -> bool:
    val = os.getenv(key)
    if not val:
        return default
    return val.strip().lower() in ("true", "1", "yes", "on")

HTML_MAX_BYTES = parse_int_env("CRAWL_HTML_MAX_BYTES", 2000000)  # Configurable limit (default 2MB)
INLINE_SCRIPT_SCAN_LIMIT = parse_int_env("EXTRACT_INLINE_SCRIPT_SCAN_LIMIT", 40, 1, 200)
INLINE_SCRIPT_MAX_BYTES = parse_int_env("EXTRACT_INLINE_SCRIPT_MAX_BYTES", 12000, 512, 200000)
HTTP_POOL_LIMIT = parse_int_env("EXTRACT_HTTP_POOL_LIMIT", 100, 10, 500)
HTTP_POOL_PER_HOST = parse_int_env("EXTRACT_HTTP_POOL_PER_HOST", 10, 1, 100)
HTTP_DNS_CACHE_TTL_SEC = parse_int_env("EXTRACT_HTTP_DNS_CACHE_TTL_SEC", 300, 0, 3600)
EXTRACT_MAX_CONCURRENT_REQUESTS = parse_int_env("EXTRACT_MAX_CONCURRENT_REQUESTS", 24, 1, 200)
EXTRACT_PER_HOST_MAX_CONCURRENT_REQUESTS = parse_int_env("EXTRACT_PER_HOST_MAX_CONCURRENT_REQUESTS", 3, 1, 25)
EXTRACT_QUEUE_WAIT_TIMEOUT_MS = parse_int_env("EXTRACT_QUEUE_WAIT_TIMEOUT_MS", 4000, 0, 60000)
EXTRACT_LOCAL_RESULT_CACHE_TTL_SEC = parse_int_env("EXTRACT_LOCAL_RESULT_CACHE_TTL_SEC", 300, 0, 3600)
EARLY_EXIT_CONFIDENCE = parse_int_env("EXTRACT_EARLY_EXIT_CONFIDENCE", 35, 0, 100)
EARLY_EXIT_EMAIL_COUNT = parse_int_env("EXTRACT_EARLY_EXIT_EMAIL_COUNT", 1, 1, 10)
TARGET_EMAIL_COUNT = parse_int_env("EXTRACT_TARGET_EMAIL_COUNT", 3, 1, 10)
HIGH_CONFIDENCE_SKIP_EMAILS = parse_int_env("EXTRACT_HIGH_CONFIDENCE_SKIP_EMAILS", 2, 1, 10)
REQUEST_ACCEPT_LANGUAGE = "en-US,en;q=0.5,tr;q=0.3"
HIGH_CONFIDENCE_SOURCES = {"mailto", "json_ld", "cloudflare_cfemail", "form_action"}
SUPPORTED_PROXY_SCHEMES = {"http", "https", "socks4", "socks5"}
PLAYWRIGHT_DEFAULT_BYPASS = "127.0.0.1,localhost"
DEFAULT_TESSERACT_WINDOWS_PATHS = (
    r"C:\Program Files\Tesseract-OCR\tesseract.exe",
    r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
)

def normalize_proxy_url(value: Optional[str]) -> Optional[str]:
    raw = (value or "").strip()
    if not raw:
        return None
    try:
        parsed = urlparse(raw)
    except Exception:
        return None

    if parsed.scheme.lower() not in SUPPORTED_PROXY_SCHEMES:
        return None
    if not parsed.hostname:
        return None
    return parsed.geturl()

def parse_proxy_list(raw: Optional[str]) -> List[str]:
    proxies: List[str] = []
    seen: Set[str] = set()
    for item in (raw or "").split(","):
        normalized = normalize_proxy_url(item)
        if not normalized or normalized in seen:
            continue
        seen.add(normalized)
        proxies.append(normalized)
    return proxies

def redact_proxy_url(proxy_url: Optional[str]) -> Optional[str]:
    normalized = normalize_proxy_url(proxy_url)
    if not normalized:
        return None
    parsed = urlparse(normalized)
    auth = "***@" if parsed.username or parsed.password else ""
    return f"{parsed.scheme}://{auth}{parsed.netloc.split('@')[-1]}"

def resolve_http_proxy_candidates() -> Tuple[str, List[str]]:
    outbound_proxy = normalize_proxy_url(os.getenv("OUTBOUND_PROXY_URL"))
    if outbound_proxy:
        return "outbound_proxy_url", [outbound_proxy]

    proxy_pool = parse_proxy_list(os.getenv("PROXY_LIST"))
    if proxy_pool:
        return "proxy_list", proxy_pool

    return "none", []

def _pick_proxy() -> Optional[str]:
    _, proxy_pool = resolve_http_proxy_candidates()
    return random.choice(proxy_pool) if proxy_pool else None

def current_http_proxy_diagnostics() -> Dict[str, Any]:
    mode, proxies = resolve_http_proxy_candidates()
    selected = proxies[0] if proxies else None
    session_diagnostics = current_http_session_diagnostics()
    return {
        "proxyMode": mode,
        "proxy": redact_proxy_url(selected),
        "proxyCount": len(proxies),
        "resolverMode": session_diagnostics["resolverMode"],
        "ipFamily": session_diagnostics["ipFamily"],
    }


def resolve_http_resolver_mode() -> str:
    raw = (os.getenv("EXTRACT_HTTP_RESOLVER") or "threaded").strip().lower()
    if raw in {"threaded", "system"}:
        return "threaded"
    return "default"


def resolve_http_ip_family() -> int:
    force_ipv4 = parse_bool_env("EXTRACT_HTTP_FORCE_IPV4", os.name == "nt")
    return socket.AF_INET if force_ipv4 else socket.AF_UNSPEC


def current_http_session_diagnostics() -> Dict[str, Any]:
    return {
        "resolverMode": resolve_http_resolver_mode(),
        "ipFamily": "ipv4" if resolve_http_ip_family() == socket.AF_INET else "any",
    }


def current_playwright_proxy_diagnostics() -> Dict[str, Any]:
    proxy_config = resolve_playwright_proxy_config()
    return {
        "playwrightProxyMode": proxy_config.get("mode"),
        "playwrightProxy": proxy_config.get("redacted"),
        "playwrightProxyBypass": proxy_config.get("bypass"),
    }


def resolve_tesseract_cmd() -> Optional[str]:
    explicit = (os.getenv("TESSERACT_CMD") or "").strip()
    candidates: List[str] = []
    if explicit:
        candidates.append(explicit)

    discovered = shutil.which("tesseract")
    if discovered:
        candidates.append(discovered)

    local_appdata = os.getenv("LOCALAPPDATA") or ""
    if local_appdata:
        candidates.append(os.path.join(local_appdata, "Programs", "Tesseract-OCR", "tesseract.exe"))

    candidates.extend(DEFAULT_TESSERACT_WINDOWS_PATHS)

    seen: Set[str] = set()
    for candidate in candidates:
        normalized = os.path.normpath(candidate)
        if normalized in seen:
            continue
        seen.add(normalized)
        if os.path.exists(normalized):
            return normalized

    return None


def current_ocr_diagnostics() -> Dict[str, Any]:
    enabled = parse_bool_env("CRAWL_OCR_ENABLED", True)
    tesseract_cmd = resolve_tesseract_cmd()
    pytesseract_available = False
    pillow_available = False
    dependency_error = None

    try:
        import pytesseract  # type: ignore
        from PIL import Image  # type: ignore  # noqa: F401
        pytesseract_available = pytesseract is not None
        pillow_available = True
    except Exception as exc:
        dependency_error = str(exc) or exc.__class__.__name__

    available = bool(enabled and tesseract_cmd and pytesseract_available and pillow_available)
    reason = "ready"
    if not enabled:
        reason = "disabled"
    elif not tesseract_cmd:
        reason = "tesseract_missing"
    elif not pytesseract_available or not pillow_available:
        reason = "python_dependency_missing"

    return {
        "ocrEnabled": enabled,
        "ocrAvailable": available,
        "ocrReason": reason,
        "tesseractCmd": tesseract_cmd,
        "ocrDependencyError": dependency_error,
    }

def resolve_playwright_proxy_config() -> Dict[str, Any]:
    enabled = parse_bool_env("PLAYWRIGHT_PROXY_ENABLED", False)
    bypass = (os.getenv("PLAYWRIGHT_PROXY_BYPASS") or PLAYWRIGHT_DEFAULT_BYPASS).strip()
    if not enabled:
        return {
            "enabled": False,
            "mode": "disabled",
            "proxy": None,
            "redacted": None,
            "bypass": bypass,
            "fingerprint": "disabled",
        }

    explicit_proxy = normalize_proxy_url(os.getenv("PLAYWRIGHT_PROXY_URL"))
    if explicit_proxy:
        return {
            "enabled": True,
            "mode": "playwright_proxy_url",
            "proxy": {"server": explicit_proxy, "bypass": bypass},
            "redacted": redact_proxy_url(explicit_proxy),
            "bypass": bypass,
            "fingerprint": json.dumps({"server": explicit_proxy, "bypass": bypass}, sort_keys=True),
        }

    http_mode, http_proxies = resolve_http_proxy_candidates()
    if http_proxies:
        selected_proxy = http_proxies[0]
        return {
            "enabled": True,
            "mode": "proxy_list" if http_mode == "proxy_list" else "outbound_proxy_url",
            "proxy": {"server": selected_proxy, "bypass": bypass},
            "redacted": redact_proxy_url(selected_proxy),
            "bypass": bypass,
            "fingerprint": json.dumps({"server": selected_proxy, "bypass": bypass}, sort_keys=True),
        }

    return {
        "enabled": False,
        "mode": "none",
        "proxy": None,
        "redacted": None,
        "bypass": bypass,
        "fingerprint": "none",
    }

# Improvement #5: Expanded User-Agent pool (20 modern agents)
USER_AGENTS = [
    # Chrome 124-126 (Win/Mac/Linux)
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    # Firefox 126-128 (Win/Mac/Linux)
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:128.0) Gecko/20100101 Firefox/128.0",
    "Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:126.0) Gecko/20100101 Firefox/126.0",
    # Edge 126 (Win/Mac)
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0",
    # Safari (Mac/iOS)
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Safari/605.1.15",
    # Opera (Win/Mac)
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36 OPR/111.0.0.0",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36 OPR/111.0.0.0",
    # Brave
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Brave/126",
    # Mobile agents
    "Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
    # Samsung Internet
    "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36",
    # Vivaldi
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Vivaldi/6.8",
]

def _random_ua() -> str:
    return random.choice(USER_AGENTS)

EMAIL_REGEX = re.compile(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}")
BLOCKLIST_TOKENS = {
    ".png", ".jpg", ".jpeg", ".gif", ".svg",
    "noreply", "no-reply", "example.com", "domain.com",
}
CONTACT_HINTS = (
    "contact", "support", "customer-service", "help", "about", "team",
    "imprint", "legal", "privacy", "career", "careers", "jobs",
    "iletisim", "iletişim", "hakkimizda", "hakkımızda", "ekibimiz",
    "gizlilik", "kariyer", "impressum", "contacto", "contatto", 
    "näher", "kontakt", "infocentrum"
)
FORCED_FOLLOWUP_PATHS = (
    "/contact", "/iletisim", "/impressum", "/about",
    "/impressum"
)
FOLLOWUP_PRIORITY_HINTS = (
    ("contact", 100),
    ("iletisim", 100),
    ("impressum", 95),
    ("imprint", 95),
    ("support", 90),
    ("help", 80),
    ("about", 55),
    ("team", 45),
    ("privacy", 10),
    ("career", 5),
    ("jobs", 5),
    ("kariyer", 5),
)
SOCIAL_MATCHERS = {
    "facebook": ("facebook.com",),
    "instagram": ("instagram.com",),
    "twitter": ("twitter.com", "x.com"),
    "linkedin": ("linkedin.com",),
    "whatsapp": ("wa.me", "api.whatsapp.com", "web.whatsapp.com", "whatsapp://"),
}
NON_HTML_PATH_EXTENSIONS = (
    ".jpg", ".jpeg", ".png", ".gif", ".svg", ".webp",
    ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".zip",
    ".rar", ".7z", ".mp3", ".mp4", ".avi", ".mov",
    ".css", ".js", ".json", ".xml",
)
NON_VISIBLE_PARENT_TAGS = {"script", "style", "noscript", "template", "svg"}
ATTRIBUTE_EMAIL_ATTRS = (
    "href",
    "content",
    "value",
    "action",
    "onclick",
    "aria-label",
    "title",
    "alt",
    "data-email",
    "data-mail",
    "data-contact",
    "data-value",
)
URL_CANDIDATE_ATTRS = (
    "href",
    "data-href",
    "data-url",
    "data-link",
    "data-target",
    "routerlink",
    "formaction",
    "action",
    "src",
)
FORM_SIGNAL_HINTS = (
    "email",
    "mail",
    "recipient",
    "reply",
    "contact",
    "support",
    "sales",
    "info",
    "hello",
    "team",
    "office",
)
PHONE_LABEL_HINTS = ("phone", "telefon", "tel", "gsm", "mobile", "whatsapp")
WHATSAPP_HOST_TOKENS = ("wa.me", "api.whatsapp.com", "web.whatsapp.com", "whatsapp://")

OBFUSCATED_AT_PATTERN = re.compile(
    r"(\[\s*at\s*\]|\(\s*at\s*\)|\s+at\s+|\(\s*@\s*\)|\[\s*@\s*\]|＠)",
    re.I,
)
OBFUSCATED_DOT_PATTERN = re.compile(
    r"(\[\s*dot\s*\]|\(\s*dot\s*\)|\s+dot\s+|。|．)",
    re.I,
)

SCRIPT_CONCAT_PATTERNS = [
    re.compile(
        r"['\"]([a-zA-Z0-9._%+-]+)['\"]\s*\+\s*['\"]@['\"]\s*\+\s*['\"]([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})['\"]"
    ),
    re.compile(r"['\"]([a-zA-Z0-9._%+-]+@)['\"]\s*\+\s*['\"]([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})['\"]"),
]
ONCLICK_URL_PATTERNS = [
    re.compile(r"""(?:window\.)?location(?:\.href)?\s*=\s*['"]([^'"]+)['"]""", re.I),
    re.compile(r"""window\.open\(\s*['"]([^'"]+)['"]""", re.I),
    re.compile(r"""location\.assign\(\s*['"]([^'"]+)['"]""", re.I),
]

SOURCE_CONFIDENCE_WEIGHTS = {
    "json_ld": 40,
    "mailto": 35,
    "cloudflare_cfemail": 25,
    "script_concat": 25,
    "obfuscated_text": 25,
    "visible_text": 20,
    "ocr_image": 18,
    "form_action": 30,
    "form_hidden_field": 22,
    "contact_page_bonus": 10,
}


class ExtractRequest(BaseModel):
    url: str


class BrowserSmokeRequest(BaseModel):
    url: str


class ExtractError(BaseModel):
    code: str
    message: str
    retryable: bool


class ExtractResponse(BaseModel):
    ok: bool
    emails: List[str]
    socials: Dict[str, str]
    metaTitle: str
    metaDescription: str
    emailEvidence: Dict[str, List[str]] = {}
    diagnostics: Dict[str, Any] = {}
    stagesUsed: List[str] = []
    stage1DurationMs: int = 0
    stage2DurationMs: int = 0
    pagesVisited: int
    durationMs: int
    costEstimateUsd: float = 0.0
    error: Optional[ExtractError] = None


class ExtractWorkController:
    def __init__(
        self,
        *,
        max_concurrent: int,
        per_host_max_concurrent: int,
        queue_wait_timeout_ms: int,
        local_cache_ttl_sec: int,
    ):
        self._max_concurrent = max(1, max_concurrent)
        self._per_host_max_concurrent = max(1, per_host_max_concurrent)
        self._queue_wait_timeout_ms = max(0, queue_wait_timeout_ms)
        self._local_cache_ttl_sec = max(0, local_cache_ttl_sec)
        self._global_semaphore = asyncio.Semaphore(self._max_concurrent)
        self._lock = asyncio.Lock()
        self._host_semaphores: Dict[str, asyncio.Semaphore] = {}
        self._host_active: Dict[str, int] = {}
        self._inflight: Dict[str, asyncio.Task[Tuple[ExtractResponse, Dict[str, Any]]]] = {}
        self._cache: Dict[str, Tuple[float, ExtractResponse]] = {}
        self._active_requests = 0

    def _clone_response(self, response: ExtractResponse) -> ExtractResponse:
        return response.model_copy(deep=True)

    def _cache_response(self, key: str, response: ExtractResponse) -> None:
        if self._local_cache_ttl_sec <= 0:
            return
        if response.error and response.error.retryable:
            return
        self._cache[key] = (time.monotonic() + self._local_cache_ttl_sec, self._clone_response(response))

    def _get_cached_response(self, key: str) -> Optional[ExtractResponse]:
        cached = self._cache.get(key)
        if not cached:
            return None
        expires_at, response = cached
        if expires_at <= time.monotonic():
            self._cache.pop(key, None)
            return None
        return self._clone_response(response)

    async def _get_host_semaphore(self, host: str) -> asyncio.Semaphore:
        async with self._lock:
            semaphore = self._host_semaphores.get(host)
            if semaphore is None:
                semaphore = asyncio.Semaphore(self._per_host_max_concurrent)
                self._host_semaphores[host] = semaphore
            return semaphore

    async def _enter_limits(self, host: str) -> Dict[str, Any]:
        queue_started = time.monotonic()
        await asyncio.wait_for(self._global_semaphore.acquire(), timeout=max(self._queue_wait_timeout_ms, 1) / 1000.0 if self._queue_wait_timeout_ms > 0 else None)
        host_semaphore = await self._get_host_semaphore(host)
        remaining_timeout_ms = max(0, self._queue_wait_timeout_ms - int((time.monotonic() - queue_started) * 1000))
        try:
            await asyncio.wait_for(
                host_semaphore.acquire(),
                timeout=max(remaining_timeout_ms, 1) / 1000.0 if self._queue_wait_timeout_ms > 0 else None,
            )
        except Exception:
            self._global_semaphore.release()
            raise

        async with self._lock:
            self._active_requests += 1
            self._host_active[host] = self._host_active.get(host, 0) + 1
            active_requests = self._active_requests
            host_active_requests = self._host_active[host]

        return {
            "host": host,
            "hostSemaphore": host_semaphore,
            "queueWaitMs": int((time.monotonic() - queue_started) * 1000),
            "activeRequests": active_requests,
            "hostActiveRequests": host_active_requests,
            "maxConcurrent": self._max_concurrent,
            "perHostMaxConcurrent": self._per_host_max_concurrent,
        }

    async def _leave_limits(self, token: Dict[str, Any]) -> None:
        host = str(token.get("host") or "")
        host_semaphore = token.get("hostSemaphore")
        if isinstance(host_semaphore, asyncio.Semaphore):
            host_semaphore.release()
        self._global_semaphore.release()

        async with self._lock:
            self._active_requests = max(0, self._active_requests - 1)
            if host:
                next_count = max(0, self._host_active.get(host, 0) - 1)
                if next_count > 0:
                    self._host_active[host] = next_count
                else:
                    self._host_active.pop(host, None)

    def load_snapshot(self) -> Dict[str, Any]:
        active = max(0, self._active_requests)
        return {
            "activeRequests": active,
            "maxConcurrent": self._max_concurrent,
            "saturation": round(active / self._max_concurrent, 4) if self._max_concurrent > 0 else 0.0,
            "perHostMaxConcurrent": self._per_host_max_concurrent,
        }

    async def run(
        self,
        normalized_url: str,
        work: "Callable[[Dict[str, Any]], Awaitable[ExtractResponse]]",
    ) -> Tuple[ExtractResponse, Dict[str, Any]]:
        cached = self._get_cached_response(normalized_url)
        if cached:
            return cached, {
                "executionMode": "memory_cache",
                "queueWaitMs": 0,
                **self.load_snapshot(),
            }

        existing: Optional[asyncio.Task[Tuple[ExtractResponse, Dict[str, Any]]]] = None
        created = False
        async with self._lock:
            existing = self._inflight.get(normalized_url)
            if existing is None:
                host = urlparse(normalized_url).hostname.lower()

                async def runner() -> Tuple[ExtractResponse, Dict[str, Any]]:
                    token = await self._enter_limits(host)
                    try:
                        response = await work(token)
                        self._cache_response(normalized_url, response)
                        return response, {
                            "executionMode": "fresh",
                            **token,
                            **self.load_snapshot(),
                        }
                    finally:
                        await self._leave_limits(token)

                existing = asyncio.create_task(runner())
                self._inflight[normalized_url] = existing
                created = True

        try:
            response, meta = await existing
            if created:
                return self._clone_response(response), meta
            return self._clone_response(response), {
                **meta,
                "executionMode": "inflight_dedupe_wait",
            }
        finally:
            if created:
                async with self._lock:
                    if self._inflight.get(normalized_url) is existing:
                        self._inflight.pop(normalized_url, None)


_extract_work_controller = ExtractWorkController(
    max_concurrent=EXTRACT_MAX_CONCURRENT_REQUESTS,
    per_host_max_concurrent=EXTRACT_PER_HOST_MAX_CONCURRENT_REQUESTS,
    queue_wait_timeout_ms=EXTRACT_QUEUE_WAIT_TIMEOUT_MS,
    local_cache_ttl_sec=EXTRACT_LOCAL_RESULT_CACHE_TTL_SEC,
)


def normalize_url(url: str) -> str:
    clean = (url or "").strip()
    if not clean:
        return ""
    if not clean.startswith(("http://", "https://")):
        clean = f"https://{clean}"
    return clean


def is_valid_http_url(url: str) -> bool:
    try:
        parsed = urlparse(url)
        return parsed.scheme in {"http", "https"} and bool(parsed.netloc)
    except Exception:
        return False


# ─────────────────────────────────────────────────
#   Outbound request guard (SSRF)
#
#   Every URL this service fetches ultimately comes from data an attacker can
#   influence (a business website found on Google Maps). The Node bridge does a
#   pre-check, but it resolves DNS in another process at another time, so the
#   service must protect itself: validate the *resolved* addresses right before
#   each request and again on every redirect hop.
# ─────────────────────────────────────────────────

OUTBOUND_MAX_REDIRECTS = parse_int_env("EXTRACT_MAX_REDIRECTS", 5)
OUTBOUND_RESOLUTION_CACHE_TTL_SEC = 60
_BLOCKED_HOSTNAMES = {"localhost", "metadata", "metadata.google.internal", "instance-data", "ip6-localhost"}
_BLOCKED_HOST_SUFFIXES = (".localhost", ".local", ".internal", ".home.arpa", ".lan")
_outbound_resolution_cache: Dict[str, Tuple[float, Optional[str]]] = {}


def clear_outbound_resolution_cache() -> None:
    _outbound_resolution_cache.clear()


def allow_private_outbound_targets() -> bool:
    return parse_bool_env("SCRAPER_ALLOW_PRIVATE_TARGETS", False)


def _is_public_ip(value: str) -> bool:
    try:
        addr = ipaddress.ip_address(str(value).strip().strip("[]").split("%")[0])
    except ValueError:
        return False
    if addr.version == 6 and addr.ipv4_mapped is not None:
        return _is_public_ip(str(addr.ipv4_mapped))
    return bool(addr.is_global) and not addr.is_multicast


def _is_blocked_hostname(host: str) -> bool:
    lowered = host.lower().rstrip(".")
    if not lowered or lowered in _BLOCKED_HOSTNAMES:
        return True
    return lowered.endswith(_BLOCKED_HOST_SUFFIXES)


async def resolve_host_addresses(host: str) -> List[str]:
    loop = asyncio.get_running_loop()
    infos = await loop.getaddrinfo(host, None, type=socket.SOCK_STREAM)
    return sorted({str(info[4][0]) for info in infos})


async def assert_outbound_url_allowed(url: str) -> Optional[str]:
    """Return an error code when the URL must not be fetched, None when it is safe."""
    try:
        parsed = urlparse(url)
    except Exception:
        return "INVALID_URL"
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        return "INVALID_URL"
    if parsed.username or parsed.password:
        return "SSRF_BLOCKED_CREDENTIALS"

    host = (parsed.hostname or "").strip()
    if allow_private_outbound_targets():
        return None
    if _is_blocked_hostname(host):
        return "SSRF_BLOCKED_HOST"

    literal_host = host.strip("[]")
    try:
        ipaddress.ip_address(literal_host.split("%")[0])
        return None if _is_public_ip(literal_host) else "SSRF_BLOCKED_HOST"
    except ValueError:
        pass

    now = time.time()
    cached = _outbound_resolution_cache.get(host.lower())
    if cached and cached[0] > now:
        return cached[1]

    try:
        addresses = await resolve_host_addresses(host)
    except Exception:
        # Fail closed: an unresolvable host is not worth a blind connection attempt.
        return "DNS_RESOLVE_FAILED"

    verdict: Optional[str] = None
    if not addresses or any(not _is_public_ip(address) for address in addresses):
        verdict = "SSRF_BLOCKED_HOST"
    _outbound_resolution_cache[host.lower()] = (now + OUTBOUND_RESOLUTION_CACHE_TTL_SEC, verdict)
    return verdict


def next_redirect_url(status: int, location: Optional[str], base_url: str) -> Optional[str]:
    """Absolute redirect target for a 3xx response, or None when there is nothing to follow."""
    if status not in (301, 302, 303, 307, 308) or not location:
        return None
    return urljoin(base_url, str(location).strip())


async def _ssrf_route_guard(route) -> None:
    """Playwright request interceptor: drop any navigation/subresource to a non-public host."""
    try:
        blocked = await assert_outbound_url_allowed(route.request.url)
    except Exception:
        blocked = "SSRF_GUARD_ERROR"
    if blocked:
        await route.abort("blockedbyclient")
    else:
        await route.continue_()


def resolve_bind_host() -> str:
    """The service is unauthenticated; only the local Node worker should reach it."""
    return (os.environ.get("PYTHON_BIND_HOST") or "127.0.0.1").strip() or "127.0.0.1"


def build_request_headers(*, accept: str = "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8") -> Dict[str, str]:
    return {
        "User-Agent": _random_ua(),
        "Accept": accept,
        "Accept-Language": REQUEST_ACCEPT_LANGUAGE,
        "Accept-Encoding": "gzip, deflate",
        "Connection": "keep-alive",
        "Upgrade-Insecure-Requests": "1",
    }


async def get_http_session() -> ClientSession:
    session = getattr(app.state, "http_session", None)
    session_config = getattr(app.state, "http_session_config", None)
    desired_config = current_http_session_diagnostics()
    if session and not session.closed and session_config == desired_config:
        return session
    if session and not session.closed:
        await session.close()

    timeout = ClientTimeout(total=None, connect=10, sock_connect=10, sock_read=30)
    resolver = ThreadedResolver() if resolve_http_resolver_mode() == "threaded" else None
    connector = TCPConnector(
        limit=HTTP_POOL_LIMIT,
        limit_per_host=HTTP_POOL_PER_HOST,
        ttl_dns_cache=HTTP_DNS_CACHE_TTL_SEC,
        enable_cleanup_closed=True,
        family=resolve_http_ip_family(),
        resolver=resolver,
    )
    session = ClientSession(timeout=timeout, connector=connector)
    app.state.http_session = session
    app.state.http_session_config = desired_config
    return session


async def close_http_session() -> None:
    session = getattr(app.state, "http_session", None)
    if session and not session.closed:
        await session.close()
    app.state.http_session = None
    app.state.http_session_config = None


async def fetch_html(
    url: str,
    timeout_sec: int,
    max_retries: int = 2,
    *,
    method: str = "GET",
    data: Optional[bytes] = None,
    accept: str = "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
    extra_headers: Optional[Dict[str, str]] = None,
) -> Tuple[Optional[str], Optional[str], Optional[int]]:
    session = await get_http_session()

    for attempt in range(max_retries + 1):
        if attempt > 0:
            backoff = min(2 ** (attempt - 1), 8)
            await asyncio.sleep(backoff + random.uniform(0, 0.35))

        proxy = _pick_proxy()
        headers = build_request_headers(accept=accept)
        if extra_headers:
            headers.update(extra_headers)

        try:
            request_timeout = ClientTimeout(total=max(3, timeout_sec))
            current_url = url
            current_method = method
            current_data = data
            retry_server_error = False

            # Redirects are followed by hand so every hop goes through the SSRF guard.
            for hop in range(OUTBOUND_MAX_REDIRECTS + 1):
                blocked = await assert_outbound_url_allowed(current_url)
                if blocked:
                    return None, blocked, None

                async with session.request(
                    current_method,
                    current_url,
                    data=current_data,
                    headers=headers,
                    proxy=proxy,
                    allow_redirects=False,
                    timeout=request_timeout,
                ) as response:
                    status = int(response.status)
                    redirect_target = next_redirect_url(status, response.headers.get("Location"), current_url)
                    if redirect_target:
                        if hop >= OUTBOUND_MAX_REDIRECTS:
                            return None, "TOO_MANY_REDIRECTS", status
                        current_url = redirect_target
                        if status in (301, 302, 303) and current_method.upper() not in ("GET", "HEAD"):
                            current_method = "GET"
                            current_data = None
                        continue

                    content_type = str(response.headers.get("Content-Type", "")).lower()
                    if status >= 400 and status < 500:
                        return None, f"HTTP {status}", status
                    if status >= 500:
                        if attempt >= max_retries:
                            return None, f"HTTP {status}", status
                        retry_server_error = True
                        break
                    if content_type and "text/html" not in content_type and "application/xhtml+xml" not in content_type:
                        return None, "UNSUPPORTED_CONTENT_TYPE", status
                    raw = await response.read()
                    if len(raw) > HTML_MAX_BYTES:
                        raw = raw[:HTML_MAX_BYTES]
                    charset = response.charset or "utf-8"
                    try:
                        return raw.decode(charset, errors="ignore"), None, status
                    except Exception:
                        return raw.decode("utf-8", errors="ignore"), None, status

            if retry_server_error:
                continue
            return None, "TOO_MANY_REDIRECTS", None
        except asyncio.TimeoutError:
            if attempt >= max_retries:
                return None, "NETWORK_TIMEOUT", None
        except ClientError as exc:
            message = str(exc) or "ClientError"
            if attempt >= max_retries:
                return None, message, None
        except Exception as exc:
            return None, str(exc) or "UNKNOWN", None

    return None, "UNKNOWN", None


def clean_email(email: str) -> Optional[str]:
    candidate = email.lower().strip().strip(".,;:!?()[]{}<>\"'")
    if len(candidate) < 6 or len(candidate) > 120:
        return None
    if candidate.count("@") != 1:
        return None
    if any(token in candidate for token in BLOCKLIST_TOKENS):
        return None
    local_part, domain = candidate.split("@", 1)
    if not local_part or not domain:
        return None
    if domain.startswith(".") or domain.endswith("."):
        return None
    if ".." in candidate or "." not in domain:
        return None
    return candidate


def add_email_source(evidence: Dict[str, Set[str]], email: str, source: str) -> None:
    cleaned = clean_email(email)
    if not cleaned:
        return
    evidence.setdefault(cleaned, set()).add(source)


def extract_plain_emails(text: str, evidence: Dict[str, Set[str]], source: str = "visible_text") -> None:
    for raw in EMAIL_REGEX.findall(text or ""):
        add_email_source(evidence, raw, source)


def extract_obfuscated_emails(
    text: str,
    evidence: Dict[str, Set[str]],
    source: str = "obfuscated_text",
) -> None:
    if not text:
        return
    normalized = OBFUSCATED_AT_PATTERN.sub("@", text)
    normalized = OBFUSCATED_DOT_PATTERN.sub(".", normalized)
    normalized = re.sub(r"\s*@\s*", "@", normalized)
    normalized = re.sub(r"\s*\.\s*", ".", normalized)
    extract_plain_emails(normalized, evidence, source)


def decode_cloudflare_cfemail(encoded: str) -> Optional[str]:
    try:
        data = bytes.fromhex((encoded or "").strip())
        if len(data) < 2:
            return None
        key = data[0]
        decoded = "".join(chr(byte ^ key) for byte in data[1:])
        return decoded
    except Exception:
        return None


def extract_cloudflare_emails(soup: BeautifulSoup, evidence: Dict[str, Set[str]]) -> None:
    for node in soup.select("[data-cfemail]"):
        encoded = node.get("data-cfemail")
        if not encoded:
            continue
        decoded = decode_cloudflare_cfemail(str(encoded))
        if decoded:
            add_email_source(evidence, decoded, "cloudflare_cfemail")
    for node in soup.find_all("a", href=True):
        href = str(node.get("href", "")).strip()
        match = re.search(r"/cdn-cgi/l/email-protection(?:\?[^#]*)?#([0-9a-fA-F]+)", href)
        if not match:
            continue
        decoded = decode_cloudflare_cfemail(match.group(1))
        if decoded:
            add_email_source(evidence, decoded, "cloudflare_cfemail")


def extract_script_concat_emails(soup: BeautifulSoup, evidence: Dict[str, Set[str]]) -> None:
    scanned = 0
    for script in soup.find_all("script"):
        if script.get("src"):
            continue
        script_text = script.string or script.get_text(" ", strip=False) or ""
        if not script_text:
            continue
        if len(script_text) > INLINE_SCRIPT_MAX_BYTES:
            continue
        scanned += 1
        if scanned > INLINE_SCRIPT_SCAN_LIMIT:
            break
        script_text = unescape(script_text)
        for pattern in SCRIPT_CONCAT_PATTERNS:
            for match in pattern.findall(script_text):
                if isinstance(match, tuple) and len(match) == 2:
                    email = f"{match[0]}{match[1]}" if match[0].endswith("@") else f"{match[0]}@{match[1]}"
                    add_email_source(evidence, email, "script_concat")


def parse_meta(soup: BeautifulSoup) -> Tuple[str, str]:
    title = soup.title.string.strip() if soup.title and soup.title.string else ""
    description = ""
    meta_desc = soup.find("meta", attrs={"name": re.compile(r"^description$", re.I)})
    if meta_desc and meta_desc.get("content"):
        description = str(meta_desc.get("content")).strip()
    return title, description


def is_same_host(candidate_url: str, root_url: str) -> bool:
    try:
        c = urlparse(candidate_url)
        r = urlparse(root_url)
        return c.netloc == r.netloc
    except Exception:
        return False


def resolve_candidate_url(href: str, base_url: str) -> Optional[str]:
    absolute = urljoin(base_url, href)
    if not is_valid_http_url(absolute):
        return None
    if not is_same_host(absolute, base_url):
        return None
    parsed = urlparse(absolute)
    normalized_path = parsed.path or "/"
    if any(normalized_path.lower().endswith(ext) for ext in NON_HTML_PATH_EXTENSIONS):
        return None
    normalized = parsed._replace(fragment="", query="", params="", path=normalized_path)
    return normalized.geturl()


def normalize_contact_url(raw_url: str, base_url: str) -> Optional[str]:
    absolute = urljoin(base_url, raw_url)
    parsed = urlparse(absolute)
    if parsed.scheme not in {"http", "https", "mailto", "tel", "whatsapp"}:
        return None
    return absolute


def extract_urls_from_inline_js(value: str) -> List[str]:
    if not value:
        return []
    matches: List[str] = []
    seen: Set[str] = set()
    for pattern in ONCLICK_URL_PATTERNS:
        for match in pattern.findall(value):
            candidate = str(match or "").strip()
            if not candidate or candidate in seen:
                continue
            seen.add(candidate)
            matches.append(candidate)
    return matches


def iter_node_candidate_url_values(node: Any) -> List[str]:
    values: List[str] = []
    seen: Set[str] = set()

    for attr_name in URL_CANDIDATE_ATTRS:
        raw_value = node.get(attr_name)
        if raw_value is None:
            continue
        raw_values = raw_value if isinstance(raw_value, (list, tuple)) else [raw_value]
        for value in raw_values:
            if not isinstance(value, str):
                continue
            candidate = value.strip()
            if not candidate or candidate in seen:
                continue
            seen.add(candidate)
            values.append(candidate)

    for attr_name, raw_value in node.attrs.items():
        attr_lower = str(attr_name or "").lower()
        if attr_lower in URL_CANDIDATE_ATTRS:
            continue
        if not any(token in attr_lower for token in ("href", "url", "link", "target")):
            continue
        raw_values = raw_value if isinstance(raw_value, (list, tuple)) else [raw_value]
        for value in raw_values:
            if not isinstance(value, str):
                continue
            candidate = value.strip()
            if not candidate or candidate in seen:
                continue
            seen.add(candidate)
            values.append(candidate)

    onclick = node.get("onclick")
    if isinstance(onclick, str):
        for candidate in extract_urls_from_inline_js(onclick):
            if candidate in seen:
                continue
            seen.add(candidate)
            values.append(candidate)

    return values


def normalize_contact_phone(raw: str) -> Optional[str]:
    candidate = unescape(unquote(raw or "")).strip()
    if not candidate:
        return None
    prefix = "+" if candidate.startswith("+") else ""
    digits = re.sub(r"\D+", "", candidate)
    if digits.startswith("00"):
        digits = digits[2:]
        prefix = "+"
    if len(digits) < 7 or len(digits) > 15:
        return None
    return f"{prefix}{digits}" if prefix else digits


def extract_phone_from_contact_url(url: str) -> Optional[str]:
    parsed = urlparse(url)
    scheme = parsed.scheme.lower()
    host = (parsed.netloc or "").lower()

    if scheme == "tel":
        return normalize_contact_phone(parsed.path or parsed.netloc)

    if scheme == "whatsapp" or any(token in host for token in WHATSAPP_HOST_TOKENS):
        query = urllib.parse.parse_qs(parsed.query)
        for key in ("phone", "phone_number"):
            if key in query:
                maybe_phone = normalize_contact_phone(query.get(key, [""])[0])
                if maybe_phone:
                    return maybe_phone
        path = (parsed.path or "").strip("/")
        maybe_phone = normalize_contact_phone(path)
        if maybe_phone:
            return maybe_phone

    return None


def collect_socials(
    soup: BeautifulSoup,
    base_url: str,
    socials: Dict[str, str],
    evidence: Dict[str, Set[str]],
) -> None:
    for node in soup.find_all(True):
        for raw_url in iter_node_candidate_url_values(node):
            absolute = normalize_contact_url(raw_url, base_url)
            if not absolute:
                continue
            lower = absolute.lower()

            if lower.startswith("mailto:"):
                maybe_email = clean_email(unquote(lower.replace("mailto:", "").split("?")[0]))
                if maybe_email:
                    socials.setdefault("email", maybe_email)
                    add_email_source(evidence, maybe_email, "mailto")
                continue

            if lower.startswith("tel:"):
                maybe_phone = extract_phone_from_contact_url(absolute)
                if maybe_phone and "phone" not in socials:
                    socials["phone"] = maybe_phone
                continue

            if any(token in lower for token in WHATSAPP_HOST_TOKENS):
                socials.setdefault("whatsapp", absolute)
                maybe_phone = extract_phone_from_contact_url(absolute)
                if maybe_phone and "phone" not in socials:
                    socials["phone"] = maybe_phone

            for platform, tokens in SOCIAL_MATCHERS.items():
                if platform in socials:
                    continue
                if any(token in lower for token in tokens):
                    socials[platform] = absolute


def extract_attribute_emails(soup: BeautifulSoup, evidence: Dict[str, Set[str]]) -> None:
    for node in soup.find_all(True):
        data_user = node.get("data-user") or node.get("data-name")
        data_domain = node.get("data-domain") or node.get("data-host")
        if isinstance(data_user, str) and isinstance(data_domain, str):
            add_email_source(evidence, f"{data_user.strip()}@{data_domain.strip()}", "obfuscated_text")

        for attr_name in ATTRIBUTE_EMAIL_ATTRS:
            raw_value = node.get(attr_name)
            if raw_value is None:
                continue

            values = raw_value if isinstance(raw_value, (list, tuple)) else [raw_value]
            for value in values:
                if not isinstance(value, str):
                    continue

                normalized = unescape(value).strip()
                if not normalized:
                    continue

                lower = normalized.lower()
                if "mailto:" in lower:
                    maybe_email = clean_email(unquote(lower.split("mailto:", 1)[1].split("?", 1)[0]))
                    if maybe_email:
                        add_email_source(evidence, maybe_email, "mailto")

                if "@" in normalized:
                    extract_plain_emails(normalized, evidence, "visible_text")

                if any(token in lower for token in ("[at]", "(at)", " at ", "[dot]", "(dot)", " dot ")):
                    extract_obfuscated_emails(normalized, evidence)


def extract_form_signals(
    soup: BeautifulSoup,
    page_url: str,
    evidence: Dict[str, Set[str]],
    socials: Dict[str, str],
) -> None:
    for form in soup.find_all("form"):
        action = str(form.get("action", "")).strip()
        if action:
            decoded_action = unescape(unquote(action))
            extract_plain_emails(decoded_action, evidence, "form_action")
            extract_obfuscated_emails(decoded_action, evidence, "form_action")
            absolute_action = normalize_contact_url(action, page_url)
            if absolute_action:
                extract_plain_emails(absolute_action, evidence, "form_action")
                maybe_phone = extract_phone_from_contact_url(absolute_action)
                if maybe_phone and "phone" not in socials:
                    socials["phone"] = maybe_phone

        for node in form.find_all(True):
            node_hint_parts = [
                str(node.get("name", "")),
                str(node.get("id", "")),
                str(node.get("class", "")),
                str(node.get("placeholder", "")),
                str(node.get("aria-label", "")),
                str(node.get("data-recipient", "")),
                str(node.get("data-to", "")),
                str(node.get("data-email-to", "")),
                str(node.get("data-mailto", "")),
                str(node.get("data-reply-to", "")),
                str(node.get("data-contact-email", "")),
            ]
            hint_blob = " ".join(part for part in node_hint_parts if part).lower()
            if not any(token in hint_blob for token in FORM_SIGNAL_HINTS):
                continue

            for attr_name, raw_value in node.attrs.items():
                raw_values = raw_value if isinstance(raw_value, (list, tuple)) else [raw_value]
                for value in raw_values:
                    if not isinstance(value, str):
                        continue
                    normalized = unescape(unquote(value)).strip()
                    if not normalized:
                        continue
                    if "@" in normalized:
                        extract_plain_emails(normalized, evidence, "form_hidden_field")
                    lower = normalized.lower()
                    if any(token in lower for token in ("[at]", "(at)", " at ", "[dot]", "(dot)", " dot ")):
                        extract_obfuscated_emails(normalized, evidence, "form_hidden_field")
                    maybe_phone = extract_phone_from_contact_url(normalized)
                    if maybe_phone and any(token in attr_name.lower() for token in PHONE_LABEL_HINTS) and "phone" not in socials:
                        socials["phone"] = maybe_phone


def parse_json_ld_candidates(raw: str) -> List[Any]:
    text = (raw or "").strip()
    if not text:
        return []

    candidates: List[Any] = []
    attempts = [text]
    if text.startswith("<!--"):
        attempts.append(text.replace("<!--", "").replace("-->", "").strip())

    for attempt in attempts:
        try:
            parsed = json.loads(attempt)
            if isinstance(parsed, list):
                candidates.extend(parsed)
            else:
                candidates.append(parsed)
            break
        except Exception:
            continue

    return candidates


def maybe_collect_social_from_url(url: str, socials: Dict[str, str]) -> None:
    lower = (url or "").lower()
    if any(token in lower for token in WHATSAPP_HOST_TOKENS):
        socials.setdefault("whatsapp", url)
        maybe_phone = extract_phone_from_contact_url(url)
        if maybe_phone and "phone" not in socials:
            socials["phone"] = maybe_phone
    for platform, tokens in SOCIAL_MATCHERS.items():
        if platform in socials:
            continue
        if any(token in lower for token in tokens):
            socials[platform] = url


def normalize_phone(raw: str) -> Optional[str]:
    candidate = re.sub(r"\s+", " ", (raw or "").strip())
    if not candidate:
        return None
    if not re.search(r"\d", candidate):
        return None
    return candidate[:80]


def walk_structured_data(node: Any, evidence: Dict[str, Set[str]], socials: Dict[str, str]) -> None:
    if isinstance(node, list):
        for item in node:
            walk_structured_data(item, evidence, socials)
        return

    if not isinstance(node, dict):
        return

    for email_key in ("email", "emails"):
        value = node.get(email_key)
        if isinstance(value, str):
            cleaned = value.replace("mailto:", "").strip()
            add_email_source(evidence, cleaned, "json_ld")
        elif isinstance(value, list):
            for entry in value:
                if isinstance(entry, str):
                    add_email_source(evidence, entry.replace("mailto:", "").strip(), "json_ld")

    for phone_key in ("telephone", "phone"):
        value = node.get(phone_key)
        if isinstance(value, str):
            normalized_phone = normalize_phone(value)
            if normalized_phone and "phone" not in socials:
                socials["phone"] = normalized_phone
        elif isinstance(value, list):
            for entry in value:
                if not isinstance(entry, str):
                    continue
                normalized_phone = normalize_phone(entry)
                if normalized_phone and "phone" not in socials:
                    socials["phone"] = normalized_phone
                    break

    same_as = node.get("sameAs")
    if isinstance(same_as, str):
        maybe_collect_social_from_url(same_as, socials)
    elif isinstance(same_as, list):
        for entry in same_as:
            if isinstance(entry, str):
                maybe_collect_social_from_url(entry, socials)

    for value in node.values():
        if isinstance(value, (dict, list)):
            walk_structured_data(value, evidence, socials)


def extract_structured_data(soup: BeautifulSoup, evidence: Dict[str, Set[str]], socials: Dict[str, str]) -> None:
    for script in soup.find_all("script"):
        script_type = str(script.get("type", "")).lower()
        if "ld+json" not in script_type:
            continue

        raw = script.string or script.get_text(" ", strip=False) or ""
        for candidate in parse_json_ld_candidates(raw):
            walk_structured_data(candidate, evidence, socials)


def followup_priority(combined: str, absolute: str) -> int:
    score = 0
    for token, weight in FOLLOWUP_PRIORITY_HINTS:
        if token in combined:
            score = max(score, weight)
    depth_penalty = max(0, absolute.count("/") - 3)
    return score - depth_penalty


def collect_followup_pages(soup: BeautifulSoup, base_url: str, max_followups: int) -> List[str]:
    ranked_links: List[Tuple[int, str]] = []
    seen: Set[str] = {base_url}

    for node in soup.find_all(True):
        text = node.get_text(" ", strip=True).lower()
        aria_label = str(node.get("aria-label", "")).lower()
        title = str(node.get("title", "")).lower()
        class_name = str(node.get("class", "")).lower()
        node_id = str(node.get("id", "")).lower()

        for raw_href in iter_node_candidate_url_values(node):
            lower_href = raw_href.lower()
            if lower_href.startswith(("javascript:", "mailto:", "tel:", "whatsapp:")):
                continue

            combined = f"{lower_href} {text} {aria_label} {title} {class_name} {node_id}"
            if not any(hint in combined for hint in CONTACT_HINTS):
                continue

            absolute = resolve_candidate_url(raw_href, base_url)
            if not absolute or absolute in seen:
                continue

            seen.add(absolute)
            ranked_links.append((followup_priority(combined, absolute), absolute))

    forced_extras = parse_int_env(
        "CRAWL_FORCED_EXTRA_FOLLOWUPS",
        min(3, len(FORCED_FOLLOWUP_PATHS)),
        0,
        len(FORCED_FOLLOWUP_PATHS),
    )
    forced_added = 0
    for forced_path in FORCED_FOLLOWUP_PATHS:
        if forced_added >= forced_extras:
            break
        absolute = resolve_candidate_url(forced_path, base_url)
        if not absolute:
            continue
        if absolute in seen:
            continue
        seen.add(absolute)
        ranked_links.append((followup_priority(forced_path, absolute), absolute))
        forced_added += 1

    ranked_links.sort(key=lambda item: (-item[0], len(item[1]), item[1]))
    links: List[str] = []
    for _, absolute in ranked_links:
        if absolute in links:
            continue
        links.append(absolute)
        if len(links) >= max_followups:
            break

    return links


def should_skip_followups(evidence: Dict[str, Set[str]]) -> bool:
    if len(evidence) < EARLY_EXIT_EMAIL_COUNT:
        return False

    if len(evidence) >= TARGET_EMAIL_COUNT:
        return True

    confidence = compute_stage_confidence(evidence)
    if confidence < EARLY_EXIT_CONFIDENCE:
        return False

    high_confidence_emails = count_high_confidence_emails(evidence)

    if high_confidence_emails >= HIGH_CONFIDENCE_SKIP_EMAILS:
        return True

    return False


def count_high_confidence_emails(evidence: Dict[str, Set[str]]) -> int:
    return sum(
        1
        for sources in evidence.values()
        if HIGH_CONFIDENCE_SOURCES.intersection(sources)
    )


def looks_like_dns_failure(lower: str) -> bool:
    return any(
        token in lower
        for token in (
            "getaddrinfo",
            "could not contact dns servers",
            "enotfound",
            "name or service not known",
            "temporary failure in name resolution",
            "nodename nor servname provided",
            "no address associated with hostname",
            "failed to resolve host",
        )
    )


def classify_failure(message: str, status_code: Optional[int] = None) -> ExtractError:
    lower = (message or "").lower()

    if status_code is not None:
        if 400 <= status_code < 500:
            return ExtractError(code="HTTP_4XX", message=message, retryable=False)
        if status_code >= 500:
            return ExtractError(code="HTTP_5XX", message=message, retryable=True)

    if "timeout" in lower or "timed out" in lower:
        return ExtractError(code="NETWORK_TIMEOUT", message=message, retryable=True)
    if looks_like_dns_failure(lower):
        return ExtractError(code="DNS_ERROR", message=message, retryable=True)
    if "robots" in lower:
        return ExtractError(code="ROBOTS_DENIED", message=message, retryable=False)
    if (
        "connection refused" in lower
        or "service unavailable" in lower
        or "cannot connect to host" in lower
        or "connect call failed" in lower
        or "server disconnected" in lower
    ):
        return ExtractError(code="SERVICE_UNAVAILABLE", message=message, retryable=True)
    if "unsupported_content_type" in lower:
        return ExtractError(code="HTTP_4XX", message=message, retryable=False)

    return ExtractError(code="UNKNOWN", message=message or "Unknown extraction failure", retryable=True)


def normalize_email_evidence(evidence: Dict[str, Set[str]]) -> Dict[str, List[str]]:
    return {email: sorted(list(sources)) for email, sources in sorted(evidence.items(), key=lambda item: item[0])}


def merge_email_evidence_sets(target: Dict[str, Set[str]], incoming: Optional[Dict[str, Set[str]]]) -> None:
    if not incoming:
        return
    for email, sources in incoming.items():
        if not email:
            continue
        bucket = target.setdefault(email, set())
        for source in sources or set():
            if isinstance(source, str) and source:
                bucket.add(source)


def source_counts(evidence: Dict[str, Set[str]]) -> Dict[str, int]:
    counts: Dict[str, int] = {}
    for sources in evidence.values():
        for source in sources:
            counts[source] = counts.get(source, 0) + 1
    return counts


def compute_stage_confidence(evidence: Dict[str, Set[str]]) -> int:
    if not evidence:
        return 0
    best = 0
    for sources in evidence.values():
        score = 0
        for source in sources:
            score += SOURCE_CONFIDENCE_WEIGHTS.get(source, 0)
        best = max(best, min(100, score))
    return int(best)


def extract_visible_text(soup: BeautifulSoup) -> str:
    parts: List[str] = []
    for node in soup.find_all(string=True):
        if isinstance(node, Comment):
            continue
        parent = node.parent
        if parent and getattr(parent, "name", None) in NON_VISIBLE_PARENT_TAGS:
            continue
        normalized = re.sub(r"\s+", " ", str(node or "")).strip()
        if normalized:
            parts.append(normalized)
    return " ".join(parts)


def process_html_content(
    *,
    html: str,
    page_url: str,
    evidence: Dict[str, Set[str]],
    socials: Dict[str, str],
    add_contact_bonus: bool = False,
) -> BeautifulSoup:
    soup = BeautifulSoup(html or "", "html.parser")
    before = set(evidence.keys())

    text = extract_visible_text(soup)

    extract_plain_emails(text, evidence, "visible_text")
    extract_obfuscated_emails(text, evidence)
    extract_attribute_emails(soup, evidence)
    extract_script_concat_emails(soup, evidence)
    extract_cloudflare_emails(soup, evidence)
    extract_structured_data(soup, evidence, socials)
    collect_socials(soup, page_url, socials, evidence)
    extract_form_signals(soup, page_url, evidence, socials)

    if add_contact_bonus:
        new_emails = set(evidence.keys()) - before
        for email in new_emails:
            evidence.setdefault(email, set()).add("contact_page_bonus")

    return soup


def extract_ocr_emails_from_text(text: str, evidence: Dict[str, Set[str]]) -> int:
    before = set(evidence.keys())
    extract_plain_emails(text, evidence, "ocr_image")
    extract_obfuscated_emails(text, evidence, "ocr_image")
    return len(set(evidence.keys()) - before)


def extract_text_from_screenshot(image_bytes: bytes) -> Tuple[str, Optional[str]]:
    diagnostics = current_ocr_diagnostics()
    if not diagnostics.get("ocrAvailable"):
        return "", str(diagnostics.get("ocrReason") or "ocr_unavailable")

    try:
        import pytesseract  # type: ignore
        from PIL import Image, ImageOps  # type: ignore

        tesseract_cmd = str(diagnostics.get("tesseractCmd") or "").strip()
        if tesseract_cmd:
            pytesseract.pytesseract.tesseract_cmd = tesseract_cmd

        image = Image.open(BytesIO(image_bytes))
        passes = [image]
        if parse_bool_env("CRAWL_OCR_GRAYSCALE_ENABLED", True):
            grayscale = ImageOps.grayscale(image)
            passes.append(grayscale)
            threshold = parse_int_env("CRAWL_OCR_THRESHOLD", 180, 80, 240)
            passes.append(grayscale.point(lambda px: 255 if px >= threshold else 0, mode="1"))

        texts: List[str] = []
        lang = (os.getenv("CRAWL_OCR_LANG") or "eng").strip() or "eng"
        config = (os.getenv("CRAWL_OCR_CONFIG") or "--oem 3 --psm 6").strip()
        for current in passes:
            extracted = pytesseract.image_to_string(current, lang=lang, config=config)
            if extracted:
                texts.append(extracted)

        return "\n".join(texts), None
    except Exception as exc:
        return "", str(exc) or "ocr_failed"


async def fetch_rendered_screenshot(url: str, timeout_sec: int) -> Tuple[Optional[bytes], Optional[str], str]:
    page = None
    context = None
    final_url = url
    blocked = await assert_outbound_url_allowed(url)
    if blocked:
        return None, blocked, url
    try:
        page, context = await _browser_pool.get_page()
        await page.goto(url, wait_until="domcontentloaded", timeout=max(5000, timeout_sec * 1000))
        final_url = page.url or url
        await _try_accept_consent(page)
        try:
            await page.wait_for_load_state("networkidle", timeout=min(6000, max(1500, timeout_sec * 250)))
        except Exception:
            pass

        render_wait_ms = parse_int_env("CRAWL_OCR_RENDER_WAIT_MS", parse_int_env("CRAWL_STAGE2_RENDER_WAIT_MS", 1200, 0, 6000), 0, 8000)
        if render_wait_ms > 0:
            await asyncio.sleep(render_wait_ms / 1000.0)

        screenshot = await page.screenshot(type="png", full_page=True)
        return screenshot, None, final_url
    except Exception as exc:
        return None, str(exc) or "browser_screenshot_failed", final_url
    finally:
        if page and context:
            await _browser_pool.release(page, context)


async def run_stage1(
    *,
    base_url: str,
    max_followups: int,
    timeout_sec: int,
    max_concurrency: int,
    evidence: Dict[str, Set[str]],
    socials: Dict[str, str],
) -> Dict[str, Any]:
    diagnostics: Dict[str, Any] = {
        "attempted": True,
        "mainFetchOk": False,
        "followupCount": 0,
        "followupSuccess": 0,
        "error": None,
    }

    main_html, main_error, main_status = await fetch_html(base_url, timeout_sec)
    if not main_html:
        diagnostics["error"] = main_error or "stage1 main fetch failed or timed out"
        diagnostics["statusCode"] = main_status
        return {
            "pagesVisited": 0,
            "metaTitle": "",
            "metaDescription": "",
            "diagnostics": diagnostics,
        }

    diagnostics["mainFetchOk"] = True
    pages_visited = 1

    main_soup = process_html_content(
        html=main_html,
        page_url=base_url,
        evidence=evidence,
        socials=socials,
        add_contact_bonus=False,
    )
    meta_title, meta_description = parse_meta(main_soup)

    if should_skip_followups(evidence):
        diagnostics["followupSkipped"] = "high_confidence_main_page"
        return {
            "pagesVisited": pages_visited,
            "metaTitle": meta_title,
            "metaDescription": meta_description,
            "diagnostics": diagnostics,
        }

    followup_urls = collect_followup_pages(main_soup, base_url, max_followups=max_followups)
    diagnostics["followupCount"] = len(followup_urls)
    diagnostics["followupAttempted"] = 0

    async def fetch_followup(url: str) -> bool:
        diagnostics["followupAttempted"] = int(diagnostics.get("followupAttempted", 0)) + 1
        html, _, _ = await fetch_html(url, max(3, timeout_sec - 2), 1)
        if not html:
            return False
        process_html_content(
            html=html,
            page_url=url,
            evidence=evidence,
            socials=socials,
            add_contact_bonus=True,
        )
        return True

    if followup_urls:
        success_count = 0

        primary_url = followup_urls[0]
        if await fetch_followup(primary_url):
            success_count += 1
            pages_visited += 1

        if should_skip_followups(evidence):
            diagnostics["followupSuccess"] = success_count
            diagnostics["followupEarlyStop"] = "high_confidence_primary_followup"
            return {
                "pagesVisited": pages_visited,
                "metaTitle": meta_title,
                "metaDescription": meta_description,
                "diagnostics": diagnostics,
            }

        remaining_urls = deque(followup_urls[1:])
        queue_lock = asyncio.Lock()

        async def followup_worker() -> int:
            local_success = 0
            while True:
                async with queue_lock:
                    if not remaining_urls or should_skip_followups(evidence):
                        return local_success
                    next_url = remaining_urls.popleft()

                if await fetch_followup(next_url):
                    local_success += 1

        remaining_target_emails = max(1, TARGET_EMAIL_COUNT - len(evidence))
        remaining_high_confidence = max(1, HIGH_CONFIDENCE_SKIP_EMAILS - count_high_confidence_emails(evidence))
        worker_count = min(
            max(1, max_concurrency),
            len(remaining_urls),
            remaining_target_emails,
            remaining_high_confidence,
        )
        if worker_count > 0:
            results = await asyncio.gather(
                *[followup_worker() for _ in range(worker_count)],
                return_exceptions=True,
            )
            for result in results:
                if isinstance(result, int):
                    success_count += result
                    pages_visited += result

        diagnostics["followupSuccess"] = success_count
        if int(diagnostics.get("followupAttempted", 0)) < len(followup_urls):
            diagnostics["followupEarlyStop"] = "high_confidence_followup"

    return {
        "pagesVisited": pages_visited,
        "metaTitle": meta_title,
        "metaDescription": meta_description,
        "diagnostics": diagnostics,
    }


def evaluate_stage2_decision(evidence: Dict[str, Set[str]], remaining_pages: int) -> Tuple[bool, str]:
    if remaining_pages <= 0:
        return False, "page_budget_exhausted"

    if not parse_bool_env("CRAWL_STAGE2_ENABLED", True):
        return False, "disabled"

    if len(evidence) == 0:
        return True, "no_emails_found"

    if len(evidence) >= TARGET_EMAIL_COUNT:
        return False, "target_email_count_reached"

    confidence = compute_stage_confidence(evidence)
    stage2_skip_confidence = parse_int_env("CRAWL_STAGE2_SKIP_CONFIDENCE", 55, 0, 100)
    if confidence >= stage2_skip_confidence:
        return False, "confidence_threshold_reached"

    if count_high_confidence_emails(evidence) >= HIGH_CONFIDENCE_SKIP_EMAILS:
        return False, "high_confidence_email_threshold_reached"

    return True, "low_confidence_partial_result"


def build_extract_load_policy(load_snapshot: Dict[str, Any], stage2_reason: str) -> Dict[str, Any]:
    active_requests = int(load_snapshot.get("activeRequests", 0) or 0)
    max_concurrent = max(1, int(load_snapshot.get("maxConcurrent", EXTRACT_MAX_CONCURRENT_REQUESTS) or EXTRACT_MAX_CONCURRENT_REQUESTS))
    stage2_threshold = parse_int_env(
        "EXTRACT_DEGRADE_STAGE2_ACTIVE_THRESHOLD",
        max(1, int(max_concurrent * 0.75)),
        1,
        max_concurrent,
    )
    ocr_threshold = parse_int_env(
        "EXTRACT_DEGRADE_OCR_ACTIVE_THRESHOLD",
        max(1, int(max_concurrent * 0.5)),
        1,
        max_concurrent,
    )

    low_priority_stage2 = stage2_reason == "low_confidence_partial_result"
    degrade_stage2 = active_requests >= stage2_threshold
    allow_stage2 = not (low_priority_stage2 and degrade_stage2)
    return {
        "activeRequests": active_requests,
        "maxConcurrent": max_concurrent,
        "degradeStage2": degrade_stage2,
        "degradeOcr": active_requests >= ocr_threshold,
        "allowStage2": allow_stage2,
        "stage2FollowupCap": 1 if degrade_stage2 else None,
        "stage2TimeoutCapSec": 12 if degrade_stage2 else None,
    }


async def fetch_rendered_html(url: str, timeout_sec: int) -> Tuple[Optional[str], Optional[str], str]:
    page = None
    context = None
    final_url = url
    blocked = await assert_outbound_url_allowed(url)
    if blocked:
        return None, blocked, url
    try:
        page, context = await _browser_pool.get_page()
        await page.goto(url, wait_until="domcontentloaded", timeout=max(5000, timeout_sec * 1000))
        final_url = page.url or url
        await _try_accept_consent(page)
        try:
            await page.wait_for_load_state("networkidle", timeout=min(6000, max(1500, timeout_sec * 250)))
        except Exception:
            pass

        render_wait_ms = parse_int_env("CRAWL_STAGE2_RENDER_WAIT_MS", 1200, 0, 6000)
        if render_wait_ms > 0:
            await asyncio.sleep(render_wait_ms / 1000.0)

        return await page.content(), None, final_url
    except Exception as exc:
        return None, str(exc) or "browser_render_failed", final_url
    finally:
        if page and context:
            await _browser_pool.release(page, context)


async def run_stage2(
    *,
    base_url: str,
    max_followups: int,
    timeout_sec: int,
    max_concurrency: int,
    allow_ocr: bool,
    evidence: Dict[str, Set[str]],
    socials: Dict[str, str],
) -> Dict[str, Any]:
    browser_proxy = current_playwright_proxy_diagnostics()
    ocr_state = current_ocr_diagnostics()
    ocr_max_pages = parse_int_env("CRAWL_OCR_MAX_PAGES", 2, 0, 6)
    diagnostics: Dict[str, Any] = {
        "attempted": True,
        "mainFetchOk": False,
        "followupCount": 0,
        "followupAttempted": 0,
        "followupSuccess": 0,
        "ocrAttemptedPages": 0,
        "ocrPagesWithEmails": 0,
        "error": None,
        **browser_proxy,
        **ocr_state,
    }

    async def maybe_run_ocr(page_url: str, *, add_contact_bonus: bool) -> bool:
        if not allow_ocr:
            return False
        if not ocr_state.get("ocrAvailable"):
            return False
        attempted_pages = int(diagnostics.get("ocrAttemptedPages", 0) or 0)
        if attempted_pages >= ocr_max_pages:
            return False

        diagnostics["ocrAttemptedPages"] = attempted_pages + 1
        screenshot, screenshot_error, final_url = await fetch_rendered_screenshot(page_url, max(3, timeout_sec - 2))
        if not screenshot:
            diagnostics.setdefault("ocrErrors", []).append(
                {"url": final_url or page_url, "error": screenshot_error or "screenshot_failed"}
            )
            return False

        ocr_text, ocr_error = extract_text_from_screenshot(screenshot)
        if ocr_error:
            diagnostics.setdefault("ocrErrors", []).append(
                {"url": final_url or page_url, "error": ocr_error}
            )
            return False

        before = set(evidence.keys())
        extract_ocr_emails_from_text(ocr_text, evidence)
        new_emails = set(evidence.keys()) - before
        if add_contact_bonus:
            for email in new_emails:
                evidence.setdefault(email, set()).add("contact_page_bonus")
        if new_emails:
            diagnostics["ocrPagesWithEmails"] = int(diagnostics.get("ocrPagesWithEmails", 0) or 0) + 1
            return True
        return False

    main_html, main_error, rendered_main_url = await fetch_rendered_html(base_url, timeout_sec)
    if not main_html:
        diagnostics["error"] = main_error or "stage2 rendered main fetch failed"
        diagnostics["renderedMainUrl"] = rendered_main_url
        return {
            "pagesVisited": 0,
            "metaTitle": "",
            "metaDescription": "",
            "diagnostics": diagnostics,
        }

    diagnostics["mainFetchOk"] = True
    diagnostics["renderedMainUrl"] = rendered_main_url
    pages_visited = 1

    main_soup = process_html_content(
        html=main_html,
        page_url=rendered_main_url or base_url,
        evidence=evidence,
        socials=socials,
        add_contact_bonus=False,
    )
    if len(evidence) == 0:
        await maybe_run_ocr(rendered_main_url or base_url, add_contact_bonus=False)
    meta_title, meta_description = parse_meta(main_soup)

    if should_skip_followups(evidence):
        diagnostics["followupSkipped"] = "high_confidence_rendered_main_page"
        return {
            "pagesVisited": pages_visited,
            "metaTitle": meta_title,
            "metaDescription": meta_description,
            "diagnostics": diagnostics,
        }

    followup_urls = collect_followup_pages(
        main_soup,
        rendered_main_url or base_url,
        max_followups=max_followups,
    )
    diagnostics["followupCount"] = len(followup_urls)

    merge_lock = asyncio.Lock()

    async def fetch_followup(url: str) -> bool:
        html, _, final_url = await fetch_rendered_html(url, max(3, timeout_sec - 2))
        if not html:
            return False

        local_evidence: Dict[str, Set[str]] = {}
        local_socials: Dict[str, str] = {}
        process_html_content(
            html=html,
            page_url=final_url or url,
            evidence=local_evidence,
            socials=local_socials,
            add_contact_bonus=True,
        )
        async with merge_lock:
            before_merge = set(evidence.keys())
            merge_email_evidence_sets(evidence, local_evidence)
            for platform, link in local_socials.items():
                if platform not in socials:
                    socials[platform] = link
        if len(local_evidence) == 0 and len(evidence) == len(before_merge):
            await maybe_run_ocr(final_url or url, add_contact_bonus=True)
        return True

    if followup_urls:
        success_count = 0

        primary_url = followup_urls[0]
        diagnostics["followupAttempted"] = 1
        if await fetch_followup(primary_url):
            success_count += 1
            pages_visited += 1

        if should_skip_followups(evidence):
            diagnostics["followupSuccess"] = success_count
            diagnostics["followupEarlyStop"] = "high_confidence_primary_followup"
            return {
                "pagesVisited": pages_visited,
                "metaTitle": meta_title,
                "metaDescription": meta_description,
                "diagnostics": diagnostics,
            }

        remaining_urls = deque(followup_urls[1:])
        queue_lock = asyncio.Lock()

        async def followup_worker() -> int:
            local_success = 0
            while True:
                async with queue_lock:
                    if not remaining_urls or should_skip_followups(evidence):
                        return local_success
                    next_url = remaining_urls.popleft()
                    diagnostics["followupAttempted"] = int(diagnostics.get("followupAttempted", 0)) + 1

                if await fetch_followup(next_url):
                    local_success += 1

        remaining_target_emails = max(1, TARGET_EMAIL_COUNT - len(evidence))
        remaining_high_confidence = max(1, HIGH_CONFIDENCE_SKIP_EMAILS - count_high_confidence_emails(evidence))
        worker_count = min(
            max(1, max_concurrency),
            len(remaining_urls),
            remaining_target_emails,
            remaining_high_confidence,
        )
        if worker_count > 0:
            results = await asyncio.gather(
                *[followup_worker() for _ in range(worker_count)],
                return_exceptions=True,
            )
            for result in results:
                if isinstance(result, int):
                    success_count += result
                    pages_visited += result

        diagnostics["followupSuccess"] = success_count
        if int(diagnostics.get("followupAttempted", 0)) < len(followup_urls):
            diagnostics["followupEarlyStop"] = "high_confidence_followup"

    return {
        "pagesVisited": pages_visited,
        "metaTitle": meta_title,
        "metaDescription": meta_description,
        "diagnostics": diagnostics,
    }


def make_response(
    *,
    ok: bool,
    emails: Optional[List[str]] = None,
    socials: Optional[Dict[str, str]] = None,
    meta_title: str = "",
    meta_description: str = "",
    email_evidence: Optional[Dict[str, List[str]]] = None,
    diagnostics: Optional[Dict[str, Any]] = None,
    stages_used: Optional[List[str]] = None,
    stage1_duration_ms: int = 0,
    stage2_duration_ms: int = 0,
    pages_visited: int = 0,
    started_at: float = 0.0,
    cost_estimate_usd: float = 0.0,
    error: Optional[ExtractError] = None,
) -> ExtractResponse:
    duration_ms = int((time.monotonic() - started_at) * 1000) if started_at > 0 else 0
    return ExtractResponse(
        ok=ok,
        emails=emails or [],
        socials=socials or {},
        metaTitle=meta_title or "",
        metaDescription=meta_description or "",
        emailEvidence=email_evidence or {},
        diagnostics=diagnostics or {},
        stagesUsed=stages_used or [],
        stage1DurationMs=max(0, int(stage1_duration_ms or 0)),
        stage2DurationMs=max(0, int(stage2_duration_ms or 0)),
        pagesVisited=max(0, int(pages_visited or 0)),
        durationMs=max(duration_ms, 0),
        costEstimateUsd=max(0.0, float(cost_estimate_usd or 0.0)),
        error=error,
    )


@app.get("/")
def read_root():
    return {"status": "ok", "service": "contact-extractor"}


async def run_extract_pipeline(normalized_url: str, load_meta: Dict[str, Any]) -> ExtractResponse:
    started_at = time.monotonic()
    max_pages = parse_int_env("CRAWL_MAX_PAGES", 5, 1, 15)
    max_followups = max(0, max_pages - 1)
    stage1_timeout_sec = parse_int_env("CRAWL_STAGE1_TIMEOUT_SECONDS", 25, 3, 60)
    stage1_max_concurrency = parse_int_env("CRAWL_STAGE1_MAX_CONCURRENCY", 6, 1, 15)
    stage2_timeout_sec = parse_int_env("CRAWL_STAGE2_TIMEOUT_SECONDS", 20, 3, 60)
    stage2_max_concurrency = parse_int_env("CRAWL_STAGE2_MAX_CONCURRENCY", 2, 1, 6)

    evidence: Dict[str, Set[str]] = {}
    socials_found: Dict[str, str] = {}
    pages_visited = 0
    meta_title = ""
    meta_description = ""
    diagnostics: Dict[str, Any] = {
        "requestControl": {
            "executionMode": "fresh",
            "queueWaitMs": int(load_meta.get("queueWaitMs", 0) or 0),
            "activeRequests": int(load_meta.get("activeRequests", 0) or 0),
            "maxConcurrent": int(load_meta.get("maxConcurrent", EXTRACT_MAX_CONCURRENT_REQUESTS) or EXTRACT_MAX_CONCURRENT_REQUESTS),
            "hostActiveRequests": int(load_meta.get("hostActiveRequests", 0) or 0),
            "perHostMaxConcurrent": int(load_meta.get("perHostMaxConcurrent", EXTRACT_PER_HOST_MAX_CONCURRENT_REQUESTS) or EXTRACT_PER_HOST_MAX_CONCURRENT_REQUESTS),
        }
    }
    stages_used: List[str] = ["stage1"]
    stage2_duration_ms = 0

    stage1_started = time.monotonic()
    stage1_result = await run_stage1(
        base_url=normalized_url,
        max_followups=max_followups,
        timeout_sec=stage1_timeout_sec,
        max_concurrency=stage1_max_concurrency,
        evidence=evidence,
        socials=socials_found,
    )
    stage1_duration_ms = int((time.monotonic() - stage1_started) * 1000)
    pages_visited += int(stage1_result.get("pagesVisited", 0) or 0)
    meta_title = stage1_result.get("metaTitle") or meta_title
    meta_description = stage1_result.get("metaDescription") or meta_description
    stage1_confidence = compute_stage_confidence(evidence)

    diagnostics["stage1"] = {
        **(stage1_result.get("diagnostics") or {}),
        "emailsFound": len(evidence),
        "confidence": stage1_confidence,
    }

    emails = sorted(list(evidence.keys()))
    diagnostics["sourceCounts"] = source_counts(evidence)
    diagnostics["totalEmails"] = len(emails)
    diagnostics["pageCount"] = pages_visited
    diagnostics.update(current_http_proxy_diagnostics())

    stage1_error = (stage1_result.get("diagnostics") or {}).get("error")
    if pages_visited == 0 and stage1_error:
        return make_response(
            ok=False,
            emails=emails,
            socials=socials_found,
            meta_title=meta_title,
            meta_description=meta_description,
            email_evidence=normalize_email_evidence(evidence),
            diagnostics=diagnostics,
            stages_used=stages_used,
            stage1_duration_ms=stage1_duration_ms,
            pages_visited=pages_visited,
            started_at=started_at,
            error=classify_failure(stage1_error),
        )

    remaining_pages = max(0, max_pages - pages_visited)
    should_run_browser_stage, stage2_reason = evaluate_stage2_decision(evidence, remaining_pages)
    load_policy = build_extract_load_policy(load_meta, stage2_reason)
    diagnostics["loadShedding"] = load_policy
    diagnostics["stage2"] = {
        "attempted": False,
        "triggerReason": stage2_reason,
        **current_playwright_proxy_diagnostics(),
    }

    if should_run_browser_stage and not load_policy["allowStage2"]:
        should_run_browser_stage = False
        stage2_reason = "load_shed_low_priority_stage2"
        diagnostics["stage2"]["triggerReason"] = stage2_reason

    if should_run_browser_stage:
        stages_used.append("stage2")
        effective_followups = max(0, remaining_pages - 1)
        if load_policy.get("stage2FollowupCap") is not None:
            effective_followups = min(effective_followups, int(load_policy["stage2FollowupCap"]))
        effective_stage2_timeout_sec = stage2_timeout_sec
        if load_policy.get("stage2TimeoutCapSec") is not None:
            effective_stage2_timeout_sec = min(effective_stage2_timeout_sec, int(load_policy["stage2TimeoutCapSec"]))

        stage2_started = time.monotonic()
        stage2_result = await run_stage2(
            base_url=normalized_url,
            max_followups=effective_followups,
            timeout_sec=effective_stage2_timeout_sec,
            max_concurrency=stage2_max_concurrency,
            allow_ocr=not bool(load_policy.get("degradeOcr")),
            evidence=evidence,
            socials=socials_found,
        )
        stage2_duration_ms = int((time.monotonic() - stage2_started) * 1000)
        pages_visited += int(stage2_result.get("pagesVisited", 0) or 0)
        if not meta_title:
            meta_title = stage2_result.get("metaTitle") or meta_title
        if not meta_description:
            meta_description = stage2_result.get("metaDescription") or meta_description

        stage2_confidence = compute_stage_confidence(evidence)
        diagnostics["stage2"] = {
            **(stage2_result.get("diagnostics") or {}),
            "triggerReason": stage2_reason,
            "emailsFound": len(evidence),
            "confidence": stage2_confidence,
        }

        emails = sorted(list(evidence.keys()))
        diagnostics["sourceCounts"] = source_counts(evidence)
        diagnostics["totalEmails"] = len(emails)
        diagnostics["pageCount"] = pages_visited

    return make_response(
        ok=True,
        emails=emails,
        socials=socials_found,
        meta_title=meta_title,
        meta_description=meta_description,
        email_evidence=normalize_email_evidence(evidence),
        diagnostics=diagnostics,
        stages_used=stages_used,
        stage1_duration_ms=stage1_duration_ms,
        stage2_duration_ms=stage2_duration_ms,
        pages_visited=pages_visited,
        started_at=started_at,
    )


@app.post("/extract", response_model=ExtractResponse, response_model_exclude_defaults=False)
async def extract_contact_data(request: ExtractRequest):
    normalized_url = normalize_url(request.url)

    if not normalized_url or not is_valid_http_url(normalized_url):
        return make_response(
            ok=False,
            pages_visited=0,
            started_at=time.monotonic(),
            error=ExtractError(code="INVALID_URL", message="URL is invalid or empty.", retryable=False),
        )

    try:
        response, control_meta = await _extract_work_controller.run(
            normalized_url,
            lambda load_meta: run_extract_pipeline(normalized_url, load_meta),
        )
    except asyncio.TimeoutError:
        return make_response(
            ok=False,
            pages_visited=0,
            started_at=time.monotonic(),
            diagnostics={
                "requestControl": {
                    "executionMode": "queue_timeout",
                    **_extract_work_controller.load_snapshot(),
                }
            },
            error=ExtractError(
                code="SERVICE_UNAVAILABLE",
                message="Extractor is busy. Please retry shortly.",
                retryable=True,
            ),
        )

    response = response.model_copy(deep=True)
    diagnostics = dict(response.diagnostics or {})
    diagnostics["requestControl"] = {
        "executionMode": control_meta.get("executionMode"),
        "queueWaitMs": int(control_meta.get("queueWaitMs", 0) or 0),
        "activeRequests": int(control_meta.get("activeRequests", 0) or 0),
        "maxConcurrent": int(control_meta.get("maxConcurrent", EXTRACT_MAX_CONCURRENT_REQUESTS) or EXTRACT_MAX_CONCURRENT_REQUESTS),
        "hostActiveRequests": int(control_meta.get("hostActiveRequests", 0) or 0),
        "perHostMaxConcurrent": int(control_meta.get("perHostMaxConcurrent", EXTRACT_PER_HOST_MAX_CONCURRENT_REQUESTS) or EXTRACT_PER_HOST_MAX_CONCURRENT_REQUESTS),
    }
    response.diagnostics = diagnostics
    return response


# ─────────────────────────────────────────────────
#   Improvement #1: Browser Pool Singleton
#   Re-uses Playwright browser instances across requests
# ─────────────────────────────────────────────────

class BrowserPool:
    """Manages a pool of reusable Playwright browser instances."""

    def __init__(self, max_contexts: int = 8):
        self._pw = None
        self._browser = None
        self._lock = asyncio.Lock()
        self._max_contexts = max_contexts
        self._active_contexts = 0
        self._context_semaphore = asyncio.Semaphore(max_contexts)
        self._proxy_fingerprint = "uninitialized"
        self._proxy_label = None
        self._proxy_mode = "disabled"
        self._proxy_bypass = PLAYWRIGHT_DEFAULT_BYPASS

    async def _close_browser_locked(self):
        if self._browser:
            try:
                await self._browser.close()
            except Exception:
                pass
            self._browser = None
        self._proxy_fingerprint = "uninitialized"
        self._proxy_label = None
        self._proxy_mode = "disabled"
        self._proxy_bypass = PLAYWRIGHT_DEFAULT_BYPASS

    async def _ensure_browser(self):
        proxy_config = resolve_playwright_proxy_config()
        desired_fingerprint = str(proxy_config.get("fingerprint") or "none")

        if self._browser and self._browser.is_connected() and self._proxy_fingerprint == desired_fingerprint:
            return

        from playwright.async_api import async_playwright

        if not self._pw:
            self._pw = await async_playwright().start()

        if self._browser:
            await self._close_browser_locked()

        launch_kwargs: Dict[str, Any] = dict(
            headless=True,
            args=[
                "--no-sandbox",
                "--disable-setuid-sandbox",
                "--disable-dev-shm-usage",
                "--disable-gpu",
                "--single-process",
                "--no-zygote",
            ],
        )
        if proxy_config.get("enabled") and proxy_config.get("proxy"):
            launch_kwargs["proxy"] = proxy_config["proxy"]

        self._browser = await self._pw.chromium.launch(**launch_kwargs)
        self._proxy_fingerprint = desired_fingerprint
        self._proxy_label = proxy_config.get("redacted")
        self._proxy_mode = str(proxy_config.get("mode") or "disabled")
        self._proxy_bypass = str(proxy_config.get("bypass") or PLAYWRIGHT_DEFAULT_BYPASS)

    def _looks_like_closed_browser_error(self, exc: Exception) -> bool:
        message = (str(exc) or "").lower()
        return any(
            token in message
            for token in (
                "target page, context or browser has been closed",
                "browser has been closed",
                "connection closed",
            )
        )

    async def _open_page_once(self):
        context = await self._browser.new_context(
            viewport={"width": 1920, "height": 1080},
            user_agent=_random_ua(),
        )
        try:
            # Browser-side redirects and subresources must respect the same SSRF rules as aiohttp.
            await context.route("**/*", _ssrf_route_guard)
            page = await context.new_page()
            return page, context
        except Exception:
            try:
                await context.close()
            except Exception:
                pass
            raise

    async def get_page(self):
        """Acquire a new browser context + page from the pool."""
        await self._context_semaphore.acquire()
        try:
            for attempt in range(2):
                async with self._lock:
                    await self._ensure_browser()
                try:
                    return await self._open_page_once()
                except Exception as exc:
                    if attempt >= 1 or not self._looks_like_closed_browser_error(exc):
                        raise
                    async with self._lock:
                        await self._close_browser_locked()
            raise RuntimeError("Browser page acquisition failed")
        except Exception:
            self._context_semaphore.release()
            raise

    async def release(self, page, context):
        """Release resources back to the pool."""
        try:
            await page.close()
        except Exception:
            pass
        try:
            await context.close()
        except Exception:
            pass
        self._context_semaphore.release()

    async def shutdown(self):
        """Graceful shutdown."""
        async with self._lock:
            await self._close_browser_locked()
            if self._pw:
                try:
                    await self._pw.stop()
                except Exception:
                    pass
                self._pw = None

    def current_proxy_info(self) -> Dict[str, Any]:
        if self._browser and self._browser.is_connected():
            return {
                "enabled": bool(self._proxy_label),
                "mode": self._proxy_mode,
                "proxy": self._proxy_label,
                "bypass": self._proxy_bypass,
                "fingerprint": self._proxy_fingerprint,
            }

        proxy_config = resolve_playwright_proxy_config()
        return {
            "enabled": bool(proxy_config.get("enabled")),
            "mode": proxy_config.get("mode"),
            "proxy": proxy_config.get("redacted"),
            "bypass": proxy_config.get("bypass"),
            "fingerprint": proxy_config.get("fingerprint"),
        }


# Global browser pool singleton
_browser_pool = BrowserPool(max_contexts=parse_int_env("BROWSER_POOL_MAX_CONTEXTS", 8, 2, 20))





# ─────────────────────────────────────────────────
#   Google Maps Playwright endpoints
# ─────────────────────────────────────────────────

CONSENT_TOKENS = [
    "accept all", "i agree", "agree",
    "tümünü kabul et", "hepsini kabul et", "kabul et",
]


class ScanRequest(BaseModel):
    query: str
    viewport: Dict[str, Any]  # { northeast: {lat, lng}, southwest: {lat, lng} }


class PlaceDetailsRequest(BaseModel):
    googleId: str


async def _try_accept_consent(page):
    """Click cookie/consent button if visible."""
    try:
        await page.evaluate("""() => {
            const tokens = %s;
            const buttons = Array.from(document.querySelectorAll("button, [role='button']"));
            for (const btn of buttons) {
                const text = (btn.innerText || btn.textContent || "").trim().toLowerCase();
                const aria = (btn.getAttribute("aria-label") || "").trim().toLowerCase();
                if (tokens.some(t => text.includes(t) || aria.includes(t))) {
                    btn.click();
                    return true;
                }
            }
            return false;
        }""" % json.dumps(CONSENT_TOKENS))
        await asyncio.sleep(0.8)
    except Exception:
        pass


async def _auto_scroll(page):
    """Scroll the Google Maps feed to load more results."""
    await page.evaluate("""async () => {
        const wrapper = document.querySelector('div[role="feed"]');
        if (!wrapper) return;
        await new Promise(resolve => {
            let totalHeight = 0;
            const distance = 1000;
            const timer = setInterval(() => {
                const scrollHeight = wrapper.scrollHeight;
                wrapper.scrollBy(0, distance);
                totalHeight += distance;
                if (totalHeight >= scrollHeight || totalHeight > 50000) {
                    clearInterval(timer);
                    resolve();
                }
            }, 1000);
        });
    }""")


@app.post("/scan")
async def scan_region(req: ScanRequest):
    """Scan a Google Maps region for places matching query."""
    start = time.time()
    page = None
    context = None
    try:
        ne = req.viewport.get("northeast", {})
        sw = req.viewport.get("southwest", {})
        center_lat = (ne.get("lat", 0) + sw.get("lat", 0)) / 2 + (random.random() - 0.5) * 0.001
        center_lng = (ne.get("lng", 0) + sw.get("lng", 0)) / 2 + (random.random() - 0.5) * 0.001
        lat_diff = abs(ne.get("lat", 0) - sw.get("lat", 0))
        zoom = min(max(int(14 - math.log2(max(lat_diff, 0.001) / 0.1)), 10), 16)

        url = f"https://www.google.com/maps/search/{re.sub(r'[^a-zA-Z0-9 ]', '', req.query).replace(' ', '+')}/@{center_lat},{center_lng},{zoom}z?hl=en"

        page, context = await _browser_pool.get_page()

        try:
            await page.goto(url, wait_until="domcontentloaded", timeout=60000)
        except Exception:
            pass  # Continue even if navigation incomplete

        # Wait for feed
        try:
            await page.wait_for_selector(
                'div[role="feed"], div[role="list"]',
                timeout=20000,
            )
        except Exception:
            return {"ok": True, "places": [], "durationMs": int((time.time() - start) * 1000)}

        await _try_accept_consent(page)
        await _auto_scroll(page)

        # Extract places
        places = await page.evaluate("""() => {
            const results = [];
            const feed = document.querySelector('div[role="feed"]') || document.querySelector('div[role="list"]');
            if (!feed) return results;

            const selectors = [
                'div[role="feed"] > div > div[jsaction]',
                'div[role="feed"] > div[jsaction]',
                'div[role="article"]',
                'a.hfpxzc',
            ];
            let items = [];
            for (const sel of selectors) {
                const found = Array.from(document.querySelectorAll(sel));
                if (found.length > 0) { items = found; break; }
            }

            for (const item of items) {
                try {
                    const root = item.tagName.toLowerCase() === 'a' ? item.parentElement || item : item;
                    const link = root.querySelector('a[href*="/maps/place/"], a[href*="/maps/search/"], a.hfpxzc') || root.querySelector('a');
                    const href = link?.getAttribute('href') || '';
                    if (!href) continue;

                    let lat = 0, lng = 0;
                    const cm = href.match(/!3d([-0-9.]+)!4d([-0-9.]+)/);
                    if (cm) { lat = parseFloat(cm[1]); lng = parseFloat(cm[2]); }

                    const readText = (r, sels) => { for (const s of sels) { const n = r.querySelector(s); const t = n?.textContent?.trim(); if (t) return t; } return ''; };
                    const nameText = readText(root, ['div.fontHeadlineSmall', '[aria-label][role="heading"]', 'h3']);
                    const textContent = root.innerText || '';

                    const ratingLabel = root.querySelector('span[role="img"]')?.getAttribute('aria-label') || '';
                    const rm = ratingLabel.match(/([0-9.,]+)\\s/);
                    const rating = rm ? parseFloat(rm[1].replace(',', '.')) : 0;

                    const reviewText = root.querySelector('span[role="img"]')?.parentElement?.textContent || '';
                    const revm = reviewText.match(/\\(([0-9,.]+)\\)/);
                    const userRatingsTotal = revm ? parseInt(revm[1].replace(/[,.]/g, ''), 10) : 0;

                    const lines = textContent.split('\\n').map(s => s.trim()).filter(s => s.length > 0);
                    const category = lines.find(l => !l.includes(nameText) && !l.match(/^[0-9.,]+$/)) || '';
                    const phoneMatch = textContent.match(/(\\+\\d{1,3}|0)\\s?(\\d{2,4})\\s?(\\d{2,4})\\s?(\\d{2,4})\\s?(\\d{0,4})/);
                    const phone = phoneMatch ? phoneMatch[0].trim() : null;

                    let googleId = '';
                    const idMatch = href.match(/0x[0-9a-f]+:0x[0-9a-f]+/i);
                    if (idMatch) googleId = idMatch[0];

                    if (nameText && isFinite(lat) && isFinite(lng) && lat !== 0) {
                        results.push({
                            googleId, name: nameText, latitude: lat, longitude: lng,
                            address: lines.find(l => l.length > 10 && !l.includes(nameText)) || '',
                            rating, userRatingsTotal, types: category ? [category] : [],
                            imgUrl: (root.querySelector('img'))?.src || '',
                            website: null, phone,
                        });
                    }
                } catch {}
            }
            return results;
        }""")

        return {
            "ok": True,
            "places": places or [],
            "durationMs": int((time.time() - start) * 1000),
        }

    except Exception as e:
        return {
            "ok": False,
            "places": [],
            "error": str(e),
            "durationMs": int((time.time() - start) * 1000),
        }
    finally:
        if page and context:
            await _browser_pool.release(page, context)


@app.post("/place-details")
async def place_details(req: PlaceDetailsRequest):
    """Fetch website, phone, and address from a Google Maps place page."""
    start = time.time()
    place_id = (req.googleId or "").split("/")[-1] or req.googleId
    if not place_id or "0x" in place_id:
        return {"ok": True, "website": None, "phone": None, "address": None, "placeId": place_id}

    url = f"https://www.google.com/maps/place/?q=place_id:{place_id}&hl=en"
    page = None
    context = None
    try:
        page, context = await _browser_pool.get_page()
        await page.goto(url, wait_until="domcontentloaded", timeout=60000)

        # Wait for any detail element
        try:
            await page.wait_for_selector(
                'a[data-item-id="authority"], button[data-item-id^="phone:tel"], button[data-item-id="address"]',
                timeout=5000,
            )
        except Exception:
            await asyncio.sleep(1.2)

        details = await page.evaluate("""() => {
            const websiteEl = document.querySelector('a[data-item-id="authority"]');
            const phoneBtn = document.querySelector('button[data-item-id^="phone:tel"]');
            const addressBtn = document.querySelector('button[data-item-id="address"]');

            let website = null;
            const rawHref = websiteEl?.href || null;
            if (rawHref) {
                try {
                    const parsed = new URL(rawHref);
                    const q = parsed.searchParams.get('q');
                    website = q && q.startsWith('http') ? q : rawHref;
                } catch { website = rawHref; }
            }

            let phone = (phoneBtn?.getAttribute('aria-label') || phoneBtn?.textContent || '').trim() || null;
            if (phone) {
                const pl = phone.toLowerCase();
                if (pl.startsWith('phone:')) phone = phone.slice(6).trim();
                if (pl.startsWith('telefon:')) phone = phone.slice(8).trim();
                if (!phone) phone = null;
            }

            let address = (addressBtn?.getAttribute('aria-label') || addressBtn?.textContent || '').trim() || null;
            if (address) {
                const al = address.toLowerCase();
                if (al.startsWith('address:')) address = address.slice(8).trim();
                if (al.startsWith('adres:')) address = address.slice(6).trim();
                if (!address) address = null;
            }

            return { website, phone, address };
        }""")

        return {
            "ok": True,
            **details,
            "url": url,
            "placeId": place_id,
            "durationMs": int((time.time() - start) * 1000),
        }

    except Exception as e:
        return {
            "ok": False,
            "website": None,
            "phone": None,
            "address": None,
            "url": url,
            "placeId": place_id,
            "error": str(e),
            "durationMs": int((time.time() - start) * 1000),
        }
    finally:
        if page and context:
            await _browser_pool.release(page, context)


# ─────────────────────────────────────────────────
#   Improvement #4: Adaptive Throttle for fallback search
# ─────────────────────────────────────────────────

@app.post("/browser-smoke")
async def browser_smoke(req: BrowserSmokeRequest):
    """Navigate to a stable URL through the shared browser pool for proxy validation."""
    start = time.time()
    target_url = normalize_url(req.url)
    proxy_info = _browser_pool.current_proxy_info()

    # Operational diagnostics only; disabled unless explicitly enabled so it cannot be
    # turned into an internal-network prober.
    if not parse_bool_env("SCRAPER_ENABLE_BROWSER_SMOKE", False):
        return {
            "ok": False,
            "title": None,
            "finalUrl": None,
            "proxyMode": proxy_info.get("mode"),
            "proxy": proxy_info.get("proxy"),
            "error": "BROWSER_SMOKE_DISABLED",
            "durationMs": int((time.time() - start) * 1000),
        }

    blocked = None if not target_url or not is_valid_http_url(target_url) else await assert_outbound_url_allowed(target_url)
    if not target_url or not is_valid_http_url(target_url) or blocked:
        return {
            "ok": False,
            "title": None,
            "finalUrl": None,
            "proxyMode": proxy_info.get("mode"),
            "proxy": proxy_info.get("proxy"),
            "error": blocked or "Invalid URL",
            "durationMs": int((time.time() - start) * 1000),
        }

    page = None
    context = None
    try:
        page, context = await _browser_pool.get_page()
        proxy_info = _browser_pool.current_proxy_info()
        await page.goto(target_url, wait_until="domcontentloaded", timeout=45000)
        await page.wait_for_load_state("domcontentloaded", timeout=5000)
        return {
            "ok": True,
            "title": await page.title(),
            "finalUrl": page.url,
            "proxyMode": proxy_info.get("mode"),
            "proxy": proxy_info.get("proxy"),
            "durationMs": int((time.time() - start) * 1000),
        }
    except Exception as e:
        return {
            "ok": False,
            "title": None,
            "finalUrl": None,
            "proxyMode": proxy_info.get("mode"),
            "proxy": proxy_info.get("proxy"),
            "error": str(e),
            "durationMs": int((time.time() - start) * 1000),
        }
    finally:
        if page and context:
            await _browser_pool.release(page, context)


class AdaptiveThrottle:
    """Tracks recent call timestamps and increases delay adaptively."""

    def __init__(self, base_delay: float = 3.0, max_delay: float = 15.0, window_seconds: float = 60.0):
        self._base_delay = base_delay
        self._max_delay = max_delay
        self._window = window_seconds
        self._calls: List[float] = []
        self._lock = asyncio.Lock()

    async def wait(self):
        async with self._lock:
            now = time.monotonic()
            # Remove calls older than window
            self._calls = [t for t in self._calls if now - t < self._window]
            # Increase delay proportionally to recent call density
            call_count = len(self._calls)
            if call_count == 0:
                delay = self._base_delay
            else:
                # Linear ramp: 3s → 15s as calls increase from 0→10 in window
                ratio = min(call_count / 10.0, 1.0)
                delay = self._base_delay + (self._max_delay - self._base_delay) * ratio
            self._calls.append(now)

        jitter = random.uniform(0, delay * 0.3)
        await asyncio.sleep(delay + jitter)


_fallback_throttle = AdaptiveThrottle(
    base_delay=parse_float_env("FALLBACK_SEARCH_BASE_DELAY", 3.0),
    max_delay=parse_float_env("FALLBACK_SEARCH_MAX_DELAY", 15.0),
)
_fallback_semaphore = asyncio.Semaphore(parse_int_env("FALLBACK_SEARCH_MAX_CONCURRENT", 2, 1, 6))


class SearchFallbackRequest(BaseModel):
    query: str


# ─────────────────────────────────────────────────
#   DuckDuckGo HTML Search (Primary — no browser needed)
# ─────────────────────────────────────────────────

DDG_SEARCH_URL = "https://html.duckduckgo.com/html/"
DDG_MAX_DEEP_SCRAPE = parse_int_env("DDG_MAX_DEEP_SCRAPE_URLS", 3, 0, 8)
DDG_DEEP_SCRAPE_TIMEOUT = parse_int_env("DDG_DEEP_SCRAPE_TIMEOUT_SEC", 8, 3, 20)


def _ddg_extract_results(html: str) -> Tuple[List[str], Dict[str, str], List[str]]:
    """Parse DuckDuckGo HTML results page for emails, socials, and result URLs."""
    soup = BeautifulSoup(html, "html.parser")
    emails: Set[str] = set()
    socials: Dict[str, str] = {}
    result_urls: List[str] = []

    # Extract from result snippets + links
    for result in soup.select(".result, .web-result"):
        # Result title link
        title_link = result.select_one("a.result__a, a.result__url, a")
        if title_link:
            href = title_link.get("href", "")
            if href:
                # DuckDuckGo wraps URLs — extract the real one
                real_url = _ddg_unwrap_url(str(href))
                if real_url and real_url.startswith("http"):
                    result_urls.append(real_url)
                    _extract_social_from_url(real_url, socials)

        # Result snippet text
        snippet = result.select_one(".result__snippet, .result__body")
        snippet_text = snippet.get_text(" ", strip=True) if snippet else ""

        # Combine all text from the result block
        full_text = result.get_text(" ", strip=True)
        for text in [full_text, snippet_text]:
            for match in EMAIL_REGEX.findall(text):
                cleaned = clean_email(match)
                if cleaned:
                    emails.add(cleaned)

    # Also scan all links in the page for social profiles
    for link in soup.find_all("a", href=True):
        href = str(link.get("href", ""))
        real_url = _ddg_unwrap_url(href)
        if real_url:
            _extract_social_from_url(real_url, socials)
            # Check link text for emails too
            link_text = link.get_text(" ", strip=True)
            for match in EMAIL_REGEX.findall(link_text):
                cleaned = clean_email(match)
                if cleaned:
                    emails.add(cleaned)

    return sorted(emails), socials, result_urls


def _ddg_unwrap_url(href: str) -> Optional[str]:
    """Unwrap DuckDuckGo redirect URLs to get the actual destination."""
    if not href:
        return None
    # DDG uses //duckduckgo.com/l/?uddg=ENCODED_URL&... format
    if "duckduckgo.com/l/" in href or "uddg=" in href:
        try:
            parsed = urlparse(href)
            params = urllib.parse.parse_qs(parsed.query)
            uddg = params.get("uddg", [None])[0]
            if uddg:
                return urllib.parse.unquote(uddg)
        except Exception:
            pass
    # Direct URL
    if href.startswith("http://") or href.startswith("https://"):
        return href
    if href.startswith("//"):
        return "https:" + href
    return None


def _extract_social_from_url(url: str, socials: Dict[str, str]) -> None:
    """Check if a URL is a social media profile and add to socials dict."""
    lower = (url or "").lower()
    # Filter out non-profile social URLs
    social_exclude = ("/p/", "/reel/", "/explore/", "/posts/", "/watch/", "/groups/", "/hashtag/")
    if any(exc in lower for exc in social_exclude):
        return
    for platform, tokens in SOCIAL_MATCHERS.items():
        if platform in socials:
            continue
        if any(token in lower for token in tokens):
            socials[platform] = url
            break


async def _search_duckduckgo(query: str, timeout_sec: int = 12) -> Dict[str, Any]:
    """Perform a DuckDuckGo HTML search — pure HTTP, no browser needed."""
    try:
        form_data = urllib.parse.urlencode({"q": query, "b": ""}).encode("utf-8")
        html, error, _ = await fetch_html(
            DDG_SEARCH_URL,
            timeout_sec,
            max_retries=1,
            method="POST",
            data=form_data,
            accept="text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            extra_headers={
                "Content-Type": "application/x-www-form-urlencoded",
                "Referer": "https://duckduckgo.com/",
            },
        )
        if not html:
            return {"ok": False, "emails": [], "emailEvidence": {}, "socials": {}, "resultUrls": [], "error": error or "DDG fetch failed"}

        emails, socials, result_urls = _ddg_extract_results(html)
        email_evidence = {email: {"search_result_snippet"} for email in emails}
        return {
            "ok": True,
            "emails": emails,
            "emailEvidence": normalize_email_evidence(email_evidence),
            "socials": socials,
            "resultUrls": result_urls[:10],  # Cap at 10 result URLs
            "provider": "duckduckgo",
        }
    except Exception as e:
        return {"ok": False, "emails": [], "emailEvidence": {}, "socials": {}, "resultUrls": [], "error": str(e)}

async def _deep_scrape_result_urls(
    urls: List[str],
    emails: Set[str],
    socials: Dict[str, str],
    email_evidence: Dict[str, Set[str]],
    max_urls: int = 3,
    timeout_sec: int = 8,
) -> int:
    """Follow top DuckDuckGo result URLs to extract emails from actual pages."""
    sem = asyncio.Semaphore(max(1, max_urls))
    pages_scraped = 0

    async def scrape_one(url: str) -> bool:
        async with sem:
            html, _, _ = await fetch_html(url, timeout_sec, 1)
            if not html:
                return False
            evidence: Dict[str, Set[str]] = {}
            local_socials: Dict[str, str] = {}
            process_html_content(
                html=html,
                page_url=url,
                evidence=evidence,
                socials=local_socials,
                add_contact_bonus=False,
            )
            # Merge results
            for email, sources in evidence.items():
                emails.add(email)
                target_sources = email_evidence.setdefault(email, set())
                target_sources.add("search_result_page")
                for source in sources:
                    if isinstance(source, str) and source:
                        target_sources.add(source)
            for platform, link in local_socials.items():
                if platform not in socials:
                    socials[platform] = link
            return bool(evidence)

    tasks = [scrape_one(url) for url in urls[:max_urls]]
    if tasks:
        results = await asyncio.gather(*tasks, return_exceptions=True)
        pages_scraped = sum(1 for r in results if r is True)

    return pages_scraped


async def _search_google_playwright(query: str) -> Dict[str, Any]:
    """Last resort: browser search via Bing/Google through the shared proxy-aware browser pool."""
    browser_configs = [
        {
            "provider": "bing_playwright",
            "url": f"https://www.bing.com/search?q={urllib.parse.quote_plus(query)}&setlang=en-US",
            "wait_selector": "li.b_algo, #b_results",
            "extractor": """() => {
                const evidence = new Set();
                const socials = {};
                const resultUrls = [];

                const extractEmails = (text) => {
                    const matches = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}/g);
                    if (matches) {
                        for (const m of matches) evidence.add(m.toLowerCase());
                    }
                };

                const rows = Array.from(document.querySelectorAll('li.b_algo'));
                for (const row of rows) {
                    const link = row.querySelector('h2 a, a');
                    const href = link?.href || '';
                    const text = row.innerText || '';
                    if (href && href.startsWith('http')) resultUrls.push(href);
                    extractEmails(text);
                    extractEmails(href);
                    if (href) {
                        const lowerHref = href.toLowerCase();
                        if (lowerHref.includes('instagram.com/') && !socials['instagram']) socials['instagram'] = href;
                        if (lowerHref.includes('facebook.com/') && !socials['facebook']) socials['facebook'] = href;
                        if (lowerHref.includes('linkedin.com/company/') && !socials['linkedin']) socials['linkedin'] = href;
                    }
                }

                return { emails: Array.from(evidence), socials, resultUrls };
            }""",
        },
        {
            "provider": "google_playwright",
            "url": f"https://www.google.com/search?q={urllib.parse.quote_plus(query)}&hl=en",
            "wait_selector": "div#search, a h3",
            "extractor": """() => {
                const evidence = new Set();
                const socials = {};
                const resultUrls = [];

                const extractEmails = (text) => {
                    const matches = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}/g);
                    if (matches) {
                        for (const m of matches) evidence.add(m.toLowerCase());
                    }
                };

                const links = Array.from(document.querySelectorAll('div#search a'));
                for (const link of links) {
                    const href = link.href || '';
                    const lowerHref = href.toLowerCase();
                    const text = (link.innerText || '').toLowerCase();

                    if (href.startsWith('http')) resultUrls.push(href);
                    extractEmails(text);
                    extractEmails(href);

                    if (lowerHref.includes('instagram.com/') && !socials['instagram']) {
                        if (!lowerHref.includes('/p/') && !lowerHref.includes('/reel/') && !lowerHref.includes('/explore/')) {
                            socials['instagram'] = href;
                        }
                    }
                    if (lowerHref.includes('facebook.com/') && !socials['facebook']) {
                        if (!lowerHref.includes('/posts/') && !lowerHref.includes('/watch/') && !lowerHref.includes('/groups/')) {
                            socials['facebook'] = href;
                        }
                    }
                    if (lowerHref.includes('linkedin.com/company/') && !socials['linkedin']) {
                        socials['linkedin'] = href;
                    }
                }

                const snippets = Array.from(document.querySelectorAll('div#search span, div#search div'));
                for (const snip of snippets) {
                    if (snip.innerText) extractEmails(snip.innerText);
                }

                return { emails: Array.from(evidence), socials, resultUrls };
            }""",
        },
    ]

    last_error = "Browser search returned no results"

    for config in browser_configs:
        page = None
        context = None
        try:
            page, context = await _browser_pool.get_page()
            await page.goto(config["url"], wait_until="domcontentloaded", timeout=45000)

            if config["provider"] == "google_playwright":
                await _try_accept_consent(page)

            try:
                await page.wait_for_selector(config["wait_selector"], timeout=10000)
            except Exception:
                await asyncio.sleep(1.0)

            results = await page.evaluate(config["extractor"])
            emails = sorted({clean_email(email) for email in results.get("emails", []) if clean_email(email)})
            result_urls = []
            seen_urls: Set[str] = set()
            for raw_url in results.get("resultUrls", []):
                if not isinstance(raw_url, str):
                    continue
                normalized = raw_url.strip()
                if not normalized.startswith("http") or normalized in seen_urls:
                    continue
                seen_urls.add(normalized)
                result_urls.append(normalized)

            if emails or result_urls or results.get("socials"):
                return {
                    "ok": True,
                    "emails": emails,
                    "emailEvidence": normalize_email_evidence({
                        email: {"google_search_result"} for email in emails
                    }),
                    "socials": results.get("socials", {}),
                    "resultUrls": result_urls[:10],
                    "provider": config["provider"],
                }

            last_error = f"{config['provider']} returned no browser results"
        except Exception as e:
            last_error = str(e)
        finally:
            if page and context:
                await _browser_pool.release(page, context)

    return {"ok": False, "emails": [], "emailEvidence": {}, "socials": {}, "resultUrls": [], "error": last_error}


@app.post("/fallback-search")
async def fallback_search(req: SearchFallbackRequest):
    """
    Multi-provider fallback search with cascade:
      1. DuckDuckGo HTML (fast, no browser, no anti-bot)
      2. Deep scrape top DDG result URLs (extract emails from actual pages)
      3. Google Playwright (last resort, heavy)
    """
    start = time.time()
    all_emails: Set[str] = set()
    all_socials: Dict[str, str] = {}
    all_evidence: Dict[str, Set[str]] = {}
    providers_used: List[str] = []
    diagnostics: Dict[str, Any] = {}
    pages_visited = 0

    # ── Layer 1: DuckDuckGo HTML Search ──
    ddg_result = await _search_duckduckgo(req.query)
    providers_used.append("duckduckgo")
    diagnostics["duckduckgo"] = {
        "ok": ddg_result.get("ok", False),
        "emailsFound": len(ddg_result.get("emails", [])),
        "socialsFound": len(ddg_result.get("socials", {})),
        "resultUrlsFound": len(ddg_result.get("resultUrls", [])),
    }

    if ddg_result.get("ok"):
        pages_visited += 1
        for email in ddg_result.get("emails", []):
            all_emails.add(email)
        ddg_evidence = {
            email: set(sources)
            for email, sources in (ddg_result.get("emailEvidence", {}) or {}).items()
            if isinstance(email, str) and isinstance(sources, list)
        }
        merge_email_evidence_sets(all_evidence, ddg_evidence)
        for platform, link in ddg_result.get("socials", {}).items():
            if platform not in all_socials:
                all_socials[platform] = link

    # ── Layer 2: Deep scrape top DDG result URLs ──
    result_urls = ddg_result.get("resultUrls", [])
    if result_urls and DDG_MAX_DEEP_SCRAPE > 0:
        deep_emails: Set[str] = set()
        deep_socials: Dict[str, str] = {}
        deep_evidence: Dict[str, Set[str]] = {}
        pages_scraped = await _deep_scrape_result_urls(
            result_urls,
            deep_emails,
            deep_socials,
            deep_evidence,
            max_urls=DDG_MAX_DEEP_SCRAPE,
            timeout_sec=DDG_DEEP_SCRAPE_TIMEOUT,
        )
        pages_visited += pages_scraped
        providers_used.append("ddg_deep_scrape")
        diagnostics["ddg_deep_scrape"] = {
            "urlsAttempted": min(len(result_urls), DDG_MAX_DEEP_SCRAPE),
            "pagesScraped": pages_scraped,
            "emailsFound": len(deep_emails),
        }
        for email in deep_emails:
            all_emails.add(email)
        merge_email_evidence_sets(all_evidence, deep_evidence)
        for platform, link in deep_socials.items():
            if platform not in all_socials:
                all_socials[platform] = link

    # ── Layer 3: Google Playwright (only if no emails found yet) ──
    google_fallback_enabled = parse_bool_env("FALLBACK_GOOGLE_PLAYWRIGHT_ENABLED", True)
    if len(all_emails) == 0 and google_fallback_enabled:
        async with _fallback_semaphore:
            await _fallback_throttle.wait()
            google_result = await _search_google_playwright(req.query)
            providers_used.append(google_result.get("provider", "google_playwright"))
            diagnostics["google_playwright"] = {
                "ok": google_result.get("ok", False),
                "emailsFound": len(google_result.get("emails", [])),
                "resultUrlsFound": len(google_result.get("resultUrls", [])),
                "provider": google_result.get("provider", "google_playwright"),
            }
            if google_result.get("ok"):
                pages_visited += 1
                for email in google_result.get("emails", []):
                    all_emails.add(email)
                google_evidence = {
                    email: set(sources)
                    for email, sources in (google_result.get("emailEvidence", {}) or {}).items()
                    if isinstance(email, str) and isinstance(sources, list)
                }
                merge_email_evidence_sets(all_evidence, google_evidence)
                for platform, link in google_result.get("socials", {}).items():
                    if platform not in all_socials:
                        all_socials[platform] = link

                browser_result_urls = google_result.get("resultUrls", [])
                if browser_result_urls:
                    browser_deep_emails: Set[str] = set()
                    browser_deep_socials: Dict[str, str] = {}
                    browser_deep_evidence: Dict[str, Set[str]] = {}
                    browser_pages_scraped = await _deep_scrape_result_urls(
                        browser_result_urls,
                        browser_deep_emails,
                        browser_deep_socials,
                        browser_deep_evidence,
                        max_urls=DDG_MAX_DEEP_SCRAPE,
                        timeout_sec=DDG_DEEP_SCRAPE_TIMEOUT,
                    )
                    pages_visited += browser_pages_scraped
                    providers_used.append("browser_deep_scrape")
                    diagnostics["browser_deep_scrape"] = {
                        "urlsAttempted": min(len(browser_result_urls), DDG_MAX_DEEP_SCRAPE),
                        "pagesScraped": browser_pages_scraped,
                        "emailsFound": len(browser_deep_emails),
                    }
                    for email in browser_deep_emails:
                        all_emails.add(email)
                    merge_email_evidence_sets(all_evidence, browser_deep_evidence)
                    for platform, link in browser_deep_socials.items():
                        if platform not in all_socials:
                            all_socials[platform] = link

    return {
        "ok": True,
        "emails": sorted(all_emails),
        "emailEvidence": normalize_email_evidence(all_evidence),
        "socials": all_socials,
        "providersUsed": providers_used,
        "diagnostics": diagnostics,
        "pagesVisited": pages_visited,
        "durationMs": int((time.time() - start) * 1000),
    }


# ─────────────────────────────────────────────────
#   Improvement #8: Stage2 — Selective Playwright fallback for JS-only sites
#   Legacy Stage2 block removed.
# ─────────────────────────────────────────────────

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host=resolve_bind_host(), port=parse_int_env("PYTHON_PORT", 8000))

