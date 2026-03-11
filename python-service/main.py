import asyncio
import json
import math
import os
import random
import re
import time
import urllib.parse
from collections import deque
from contextlib import asynccontextmanager
from html import unescape
from typing import Any, Dict, List, Optional, Set, Tuple
from urllib.parse import unquote, urljoin, urlparse

from aiohttp import ClientError, ClientSession, ClientTimeout, TCPConnector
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
EARLY_EXIT_CONFIDENCE = parse_int_env("EXTRACT_EARLY_EXIT_CONFIDENCE", 35, 0, 100)
EARLY_EXIT_EMAIL_COUNT = parse_int_env("EXTRACT_EARLY_EXIT_EMAIL_COUNT", 1, 1, 10)
TARGET_EMAIL_COUNT = parse_int_env("EXTRACT_TARGET_EMAIL_COUNT", 3, 1, 10)
HIGH_CONFIDENCE_SKIP_EMAILS = parse_int_env("EXTRACT_HIGH_CONFIDENCE_SKIP_EMAILS", 2, 1, 10)
REQUEST_ACCEPT_LANGUAGE = "en-US,en;q=0.5,tr;q=0.3"
HIGH_CONFIDENCE_SOURCES = {"mailto", "json_ld", "cloudflare_cfemail"}

# Improvement #3: Proxy rotation from PROXY_LIST env (comma-separated)
_RAW_PROXIES = (os.getenv("PROXY_LIST") or "").strip()
PROXY_POOL: List[str] = [p.strip() for p in _RAW_PROXIES.split(",") if p.strip()] if _RAW_PROXIES else []

def _pick_proxy() -> Optional[str]:
    """Return a random proxy from PROXY_POOL, or None."""
    return random.choice(PROXY_POOL) if PROXY_POOL else None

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

SOURCE_CONFIDENCE_WEIGHTS = {
    "json_ld": 40,
    "mailto": 35,
    "cloudflare_cfemail": 25,
    "script_concat": 25,
    "obfuscated_text": 25,
    "visible_text": 20,
    "contact_page_bonus": 10,
}


class ExtractRequest(BaseModel):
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
    if session and not session.closed:
        return session

    timeout = ClientTimeout(total=None, connect=10, sock_connect=10, sock_read=30)
    connector = TCPConnector(
        limit=HTTP_POOL_LIMIT,
        limit_per_host=HTTP_POOL_PER_HOST,
        ttl_dns_cache=HTTP_DNS_CACHE_TTL_SEC,
        enable_cleanup_closed=True,
    )
    session = ClientSession(timeout=timeout, connector=connector)
    app.state.http_session = session
    return session


async def close_http_session() -> None:
    session = getattr(app.state, "http_session", None)
    if session and not session.closed:
        await session.close()
    app.state.http_session = None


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
            async with session.request(
                method,
                url,
                data=data,
                headers=headers,
                proxy=proxy,
                allow_redirects=True,
                timeout=request_timeout,
            ) as response:
                content_type = str(response.headers.get("Content-Type", "")).lower()
                status = int(response.status)
                if status >= 400 and status < 500:
                    return None, f"HTTP {status}", status
                if status >= 500:
                    if attempt >= max_retries:
                        return None, f"HTTP {status}", status
                    continue
                if content_type and "text/html" not in content_type and "application/xhtml+xml" not in content_type:
                    return None, "UNSUPPORTED_CONTENT_TYPE", status
                raw = await response.content.read(HTML_MAX_BYTES)
                charset = response.charset or "utf-8"
                try:
                    return raw.decode(charset, errors="ignore"), None, status
                except Exception:
                    return raw.decode("utf-8", errors="ignore"), None, status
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


def extract_obfuscated_emails(text: str, evidence: Dict[str, Set[str]]) -> None:
    if not text:
        return
    normalized = OBFUSCATED_AT_PATTERN.sub("@", text)
    normalized = OBFUSCATED_DOT_PATTERN.sub(".", normalized)
    normalized = re.sub(r"\s*@\s*", "@", normalized)
    normalized = re.sub(r"\s*\.\s*", ".", normalized)
    extract_plain_emails(normalized, evidence, "obfuscated_text")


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


def collect_socials(
    soup: BeautifulSoup,
    base_url: str,
    socials: Dict[str, str],
    evidence: Dict[str, Set[str]],
) -> None:
    for link in soup.find_all("a", href=True):
        href = str(link.get("href", "")).strip()
        if not href:
            continue
        absolute = urljoin(base_url, href)
        lower = absolute.lower()
        if lower.startswith("mailto:"):
            maybe_email = clean_email(unquote(lower.replace("mailto:", "").split("?")[0]))
            if maybe_email:
                socials.setdefault("email", maybe_email)
                add_email_source(evidence, maybe_email, "mailto")
            continue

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

    for link in soup.find_all("a", href=True):
        href = str(link.get("href", "")).strip()
        if not href:
            continue

        lower_href = href.lower()
        if lower_href.startswith(("javascript:", "mailto:", "tel:")):
            continue

        text = link.get_text(" ", strip=True).lower()
        aria_label = str(link.get("aria-label", "")).lower()
        title = str(link.get("title", "")).lower()
        combined = f"{lower_href} {text} {aria_label} {title}"

        if not any(hint in combined for hint in CONTACT_HINTS):
            continue

        absolute = resolve_candidate_url(href, base_url)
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

    if add_contact_bonus:
        new_emails = set(evidence.keys()) - before
        for email in new_emails:
            evidence.setdefault(email, set()).add("contact_page_bonus")

    return soup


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
        stage2DurationMs=0,
        pagesVisited=max(0, int(pages_visited or 0)),
        durationMs=max(duration_ms, 0),
        costEstimateUsd=0.0,
        error=error,
    )


@app.get("/")
def read_root():
    return {"status": "ok", "service": "contact-extractor"}


@app.post("/extract", response_model=ExtractResponse, response_model_exclude_defaults=False)
async def extract_contact_data(request: ExtractRequest):
    started_at = time.monotonic()
    normalized_url = normalize_url(request.url)

    if not normalized_url or not is_valid_http_url(normalized_url):
        return make_response(
            ok=False,
            pages_visited=0,
            started_at=started_at,
            error=ExtractError(code="INVALID_URL", message="URL is invalid or empty.", retryable=False),
        )

    max_pages = parse_int_env("CRAWL_MAX_PAGES", 5, 1, 15)
    max_followups = max(0, max_pages - 1)
    stage1_timeout_sec = parse_int_env("CRAWL_STAGE1_TIMEOUT_SECONDS", 25, 3, 60)
    stage1_max_concurrency = parse_int_env("CRAWL_STAGE1_MAX_CONCURRENCY", 6, 1, 15)

    evidence: Dict[str, Set[str]] = {}
    socials_found: Dict[str, str] = {}
    pages_visited = 0
    meta_title = ""
    meta_description = ""
    diagnostics: Dict[str, Any] = {}
    stages_used: List[str] = ["stage1"]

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
        pages_visited=pages_visited,
        started_at=started_at,
    )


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

    async def _ensure_browser(self):
        if self._browser and self._browser.is_connected():
            return
        from playwright.async_api import async_playwright
        if self._pw:
            try:
                await self._pw.stop()
            except Exception:
                pass
        self._pw = await async_playwright().start()
        self._browser = await self._pw.chromium.launch(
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

    async def get_page(self):
        """Acquire a new browser context + page from the pool."""
        await self._context_semaphore.acquire()
        async with self._lock:
            try:
                await self._ensure_browser()
            except Exception:
                self._context_semaphore.release()
                raise
        context = await self._browser.new_context(
            viewport={"width": 1920, "height": 1080},
            user_agent=_random_ua(),
        )
        page = await context.new_page()
        return page, context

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
            if self._browser:
                try:
                    await self._browser.close()
                except Exception:
                    pass
                self._browser = None
            if self._pw:
                try:
                    await self._pw.stop()
                except Exception:
                    pass
                self._pw = None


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
            return {"ok": False, "emails": [], "socials": {}, "resultUrls": [], "error": error or "DDG fetch failed"}

        emails, socials, result_urls = _ddg_extract_results(html)
        return {
            "ok": True,
            "emails": emails,
            "socials": socials,
            "resultUrls": result_urls[:10],  # Cap at 10 result URLs
            "provider": "duckduckgo",
        }
    except Exception as e:
        return {"ok": False, "emails": [], "socials": {}, "resultUrls": [], "error": str(e)}

async def _deep_scrape_result_urls(
    urls: List[str],
    emails: Set[str],
    socials: Dict[str, str],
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
            for email in evidence:
                emails.add(email)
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
    """Last resort: Google search via Playwright browser."""
    page = None
    context = None
    try:
        url = f"https://www.google.com/search?q={urllib.parse.quote_plus(query)}&hl=en"

        page, context = await _browser_pool.get_page()
        await page.goto(url, wait_until="domcontentloaded", timeout=45000)

        try:
            await page.wait_for_selector('div#search', timeout=10000)
        except Exception:
            pass

        await _try_accept_consent(page)

        results = await page.evaluate("""() => {
            const evidence = new Set();
            const socials = {};

            const extractEmails = (text) => {
                const matches = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}/g);
                if (matches) {
                    for (const m of matches) evidence.add(m.toLowerCase());
                }
            };

            const links = Array.from(document.querySelectorAll('div#search a'));
            for (const link of links) {
                const href = (link.href || '').toLowerCase();
                const text = (link.innerText || '').toLowerCase();

                extractEmails(text);
                extractEmails(href);

                if (href.includes('instagram.com/') && !socials['instagram']) {
                    if (!href.includes('/p/') && !href.includes('/reel/') && !href.includes('/explore/')) {
                        socials['instagram'] = link.href;
                    }
                }
                if (href.includes('facebook.com/') && !socials['facebook']) {
                    if (!href.includes('/posts/') && !href.includes('/watch/') && !href.includes('/groups/')) {
                        socials['facebook'] = link.href;
                    }
                }
                if (href.includes('linkedin.com/company/') && !socials['linkedin']) {
                    socials['linkedin'] = link.href;
                }
            }

            const snippets = Array.from(document.querySelectorAll('div#search span, div#search div'));
            for (const snip of snippets) {
                if (snip.innerText) extractEmails(snip.innerText);
            }

            return { emails: Array.from(evidence), socials };
        }""")

        return {
            "ok": True,
            "emails": results.get("emails", []),
            "socials": results.get("socials", {}),
            "provider": "google_playwright",
        }
    except Exception as e:
        return {"ok": False, "emails": [], "socials": {}, "error": str(e)}
    finally:
        if page and context:
            await _browser_pool.release(page, context)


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
    providers_used: List[str] = []
    diagnostics: Dict[str, Any] = {}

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
        for email in ddg_result.get("emails", []):
            all_emails.add(email)
        for platform, link in ddg_result.get("socials", {}).items():
            if platform not in all_socials:
                all_socials[platform] = link

    # ── Layer 2: Deep scrape top DDG result URLs ──
    result_urls = ddg_result.get("resultUrls", [])
    if result_urls and DDG_MAX_DEEP_SCRAPE > 0:
        deep_emails: Set[str] = set()
        deep_socials: Dict[str, str] = {}
        pages_scraped = await _deep_scrape_result_urls(
            result_urls,
            deep_emails,
            deep_socials,
            max_urls=DDG_MAX_DEEP_SCRAPE,
            timeout_sec=DDG_DEEP_SCRAPE_TIMEOUT,
        )
        providers_used.append("ddg_deep_scrape")
        diagnostics["ddg_deep_scrape"] = {
            "urlsAttempted": min(len(result_urls), DDG_MAX_DEEP_SCRAPE),
            "pagesScraped": pages_scraped,
            "emailsFound": len(deep_emails),
        }
        for email in deep_emails:
            all_emails.add(email)
        for platform, link in deep_socials.items():
            if platform not in all_socials:
                all_socials[platform] = link

    # ── Layer 3: Google Playwright (only if no emails found yet) ──
    google_fallback_enabled = parse_bool_env("FALLBACK_GOOGLE_PLAYWRIGHT_ENABLED", True)
    if len(all_emails) == 0 and google_fallback_enabled:
        async with _fallback_semaphore:
            await _fallback_throttle.wait()
            google_result = await _search_google_playwright(req.query)
            providers_used.append("google_playwright")
            diagnostics["google_playwright"] = {
                "ok": google_result.get("ok", False),
                "emailsFound": len(google_result.get("emails", [])),
            }
            if google_result.get("ok"):
                for email in google_result.get("emails", []):
                    all_emails.add(email)
                for platform, link in google_result.get("socials", {}).items():
                    if platform not in all_socials:
                        all_socials[platform] = link

    return {
        "ok": True,
        "emails": sorted(all_emails),
        "socials": all_socials,
        "providersUsed": providers_used,
        "diagnostics": diagnostics,
        "durationMs": int((time.time() - start) * 1000),
    }


# ─────────────────────────────────────────────────
#   Improvement #8: Stage2 — Selective Playwright fallback for JS-only sites
#   Legacy Stage2 block removed.
# ─────────────────────────────────────────────────

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)

