#!/usr/bin/env python3
"""
E2E Test: Berlin Burger Restaurants
Google Places API → Web Scraper pipeline testi.

Kullanım:
  python3 test_berlin_burgers.py

Gerekli env:
  GOOGLE_PLACES_API_KEY (veya .env'den otomatik okunur)
"""

import asyncio
import json
import os
import sys
import time
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

# .env dosyasından key oku
def load_env_file():
    env_path = Path(__file__).resolve().parent.parent / ".env"
    if env_path.exists():
        for line in env_path.read_text().splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            if key and value and key not in os.environ:
                os.environ[key] = value

load_env_file()

API_KEY = os.environ.get("GOOGLE_PLACES_API_KEY") or os.environ.get("GOOGLE_MAPS_API_KEY", "")
CRAWL_URL = os.environ.get("CRAWL_SERVICE_URL", "http://localhost:8000")
MAX_PLACES = int(os.environ.get("TEST_MAX_PLACES", "60"))
CONCURRENT_SCRAPES = int(os.environ.get("TEST_CONCURRENCY", "5"))

if not API_KEY:
    print("❌ GOOGLE_PLACES_API_KEY bulunamadı!")
    sys.exit(1)

# ─── Google Places API: Nearby Search ─────────────────────────────────

def search_places_nearby(query: str, lat: float, lng: float, radius: int = 10000) -> list:
    """Google Places Nearby Search API ile yer bul."""
    all_places = []
    page_token = None

    for page in range(3):  # Max 3 sayfa × 20 = 60 sonuç
        params = {
            "keyword": query,
            "location": f"{lat},{lng}",
            "radius": radius,
            "type": "restaurant",
            "key": API_KEY,
        }
        if page_token:
            params["pagetoken"] = page_token
            time.sleep(2)  # Google requires delay between page token requests

        url = f"https://maps.googleapis.com/maps/api/place/nearbysearch/json?{urlencode(params)}"
        req = Request(url, headers={"User-Agent": "ZakromScraper/1.0"})

        try:
            with urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read())
        except Exception as e:
            print(f"  ⚠️  Places API hatası (sayfa {page+1}): {e}")
            break

        status = data.get("status", "UNKNOWN")
        results = data.get("results", [])
        print(f"  📍 Sayfa {page+1}: {len(results)} yer bulundu (status: {status})")

        for place in results:
            place_id = place.get("place_id", "")
            name = place.get("name", "")
            if place_id and name:
                all_places.append({
                    "placeId": place_id,
                    "name": name,
                    "address": place.get("vicinity", ""),
                    "rating": place.get("rating"),
                    "userRatingsTotal": place.get("user_ratings_total"),
                    "types": place.get("types", []),
                })

        page_token = data.get("next_page_token")
        if not page_token or len(all_places) >= MAX_PLACES:
            break

    return all_places[:MAX_PLACES]


def get_place_details(place_id: str) -> dict:
    """Google Places Details API ile website bilgisini al."""
    params = {
        "place_id": place_id,
        "fields": "website,formatted_phone_number,name",
        "key": API_KEY,
    }
    url = f"https://maps.googleapis.com/maps/api/place/details/json?{urlencode(params)}"
    req = Request(url, headers={"User-Agent": "ZakromScraper/1.0"})

    try:
        with urlopen(req, timeout=10) as resp:
            data = json.loads(resp.read())
        result = data.get("result", {})
        return {
            "website": result.get("website"),
            "phone": result.get("formatted_phone_number"),
        }
    except Exception:
        return {}


# ─── Web Scraper ──────────────────────────────────────────────────────

async def crawl_website(url: str, timeout: int = 120) -> dict:
    """Python crawl servisine istek gönder."""
    import aiohttp
    try:
        async with aiohttp.ClientSession() as session:
            async with session.post(
                f"{CRAWL_URL}/extract",
                json={"url": url},
                timeout=aiohttp.ClientTimeout(total=timeout),
            ) as resp:
                return await resp.json()
    except Exception as e:
        return {"ok": False, "error": {"message": str(e)}, "emails": [], "socials": {}}


async def crawl_batch(places_with_websites: list) -> list:
    """Gruplar halinde paralel crawl."""
    sem = asyncio.Semaphore(CONCURRENT_SCRAPES)
    results = []

    async def crawl_one(place: dict) -> dict:
        async with sem:
            website = place["website"]
            print(f"    🔍 Crawling: {place['name'][:30]:30s} → {website[:50]}")
            start = time.monotonic()
            result = await crawl_website(website)
            elapsed = int((time.monotonic() - start) * 1000)
            emails = result.get("emails", [])
            socials = result.get("socials", {})
            ok = result.get("ok", False)
            evidence = result.get("emailEvidence", {})
            stages = result.get("stagesUsed", [])
            cost = result.get("costEstimateUsd", 0)

            status_icon = "✅" if ok else "❌"
            email_str = f" 📧 {', '.join(emails)}" if emails else ""
            social_str = f" 📱 {len(socials)} social" if socials else ""
            stage_str = f" [{'/'.join(stages)}]" if stages else ""

            print(f"    {status_icon} {place['name'][:30]:30s} {elapsed:5d}ms{stage_str}{email_str}{social_str}")

            return {
                **place,
                "crawlOk": ok,
                "emails": emails,
                "socials": socials,
                "emailEvidence": evidence,
                "stagesUsed": stages,
                "costEstimateUsd": cost,
                "durationMs": elapsed,
                "pagesVisited": result.get("pagesVisited", 0),
                "metaTitle": result.get("metaTitle", ""),
                "error": result.get("error"),
            }

    tasks = [crawl_one(p) for p in places_with_websites]
    results = await asyncio.gather(*tasks, return_exceptions=True)

    out = []
    for r in results:
        if isinstance(r, Exception):
            out.append({"crawlOk": False, "emails": [], "error": str(r)})
        else:
            out.append(r)
    return out


# ─── Main ─────────────────────────────────────────────────────────────

async def main():
    print("=" * 70)
    print("🍔 E2E Test: Berlin Burger Restaurants")
    print(f"   Max places: {MAX_PLACES} | Concurrency: {CONCURRENT_SCRAPES}")
    print("=" * 70)

    # 1. Google Places araması
    print("\n📍 1. Google Places API ile Berlin'deki burgercileri arıyorum...")
    # Berlin merkez koordinatları
    places = search_places_nearby("burger restaurant", lat=52.5200, lng=13.4050, radius=15000)
    print(f"   → Toplam {len(places)} yer bulundu\n")

    if not places:
        print("❌ Hiç yer bulunamadı. API key veya kota sorunu olabilir.")
        return

    # 2. Place Details ile website bilgisini al
    print("🌐 2. Website bilgilerini alıyorum (Place Details API)...")
    places_with_websites = []
    places_no_website = 0

    for i, place in enumerate(places):
        details = get_place_details(place["placeId"])
        website = details.get("website")
        if website:
            place["website"] = website
            place["phone"] = details.get("phone")
            places_with_websites.append(place)
        else:
            places_no_website += 1

        if (i + 1) % 10 == 0:
            print(f"   ... {i+1}/{len(places)} kontrol edildi ({len(places_with_websites)} websiteli)")

    print(f"   → {len(places_with_websites)} yerin websitesi var, {places_no_website} yerin yok\n")

    if not places_with_websites:
        print("❌ Hiçbir yerin websitesi bulunamadı.")
        return

    # 3. Web scraper ile crawl et
    print(f"🕷️  3. {len(places_with_websites)} website scrape ediliyor...")
    print("-" * 70)
    crawl_results = await crawl_batch(places_with_websites)
    print("-" * 70)

    # 4. Sonuçları özetle
    print("\n" + "=" * 70)
    print("📊 SONUÇLAR")
    print("=" * 70)

    total = len(crawl_results)
    successful = sum(1 for r in crawl_results if r.get("crawlOk"))
    failed = total - successful
    with_email = [r for r in crawl_results if r.get("emails")]
    with_socials = [r for r in crawl_results if r.get("socials")]
    all_emails = []
    for r in crawl_results:
        all_emails.extend(r.get("emails", []))
    unique_emails = set(all_emails)
    total_cost = sum(r.get("costEstimateUsd", 0) for r in crawl_results)
    total_pages = sum(r.get("pagesVisited", 0) for r in crawl_results)
    avg_duration = sum(r.get("durationMs", 0) for r in crawl_results) / max(1, total)

    print(f"\n  Toplam yer        : {len(places)}")
    print(f"  Websiteli yer     : {len(places_with_websites)}")
    print(f"  Başarılı crawl    : {successful}/{total}")
    print(f"  Başarısız crawl   : {failed}/{total}")
    print(f"  Email bulunan yer : {len(with_email)}/{total}")
    print(f"  Sosyal bulunan    : {len(with_socials)}/{total}")
    print(f"  Toplam email      : {len(all_emails)} ({len(unique_emails)} unique)")
    print(f"  Toplam sayfa      : {total_pages}")
    print(f"  Ort. süre         : {int(avg_duration)}ms")
    print(f"  Tahmini maliyet   : ${total_cost:.4f}")

    # KPI
    email_found_rate = len(with_email) / max(1, successful) * 100
    print(f"\n  📈 Email Found Rate : {email_found_rate:.1f}%")
    if unique_emails:
        cost_per_email = total_cost / len(unique_emails)
        print(f"  💰 Cost/Email       : ${cost_per_email:.4f}")

    # Email detayları
    if with_email:
        print(f"\n  📧 Bulunan emailler:")
        for r in with_email:
            evidence = r.get("emailEvidence", {})
            for email in r.get("emails", []):
                sources = evidence.get(email, [])
                source_str = f" [{', '.join(sources)}]" if sources else ""
                print(f"     • {email:40s} ← {r.get('name', '?')[:30]}{source_str}")

    # Hata dağılımı
    errors = {}
    for r in crawl_results:
        if not r.get("crawlOk"):
            err = r.get("error", {})
            code = err.get("code", "UNKNOWN") if isinstance(err, dict) else "UNKNOWN"
            errors[code] = errors.get(code, 0) + 1
    if errors:
        print(f"\n  ❌ Hata dağılımı:")
        for code, count in sorted(errors.items(), key=lambda x: -x[1]):
            print(f"     {code:25s}: {count}")

    # Sonuçları JSON dosyasına kaydet
    output_path = Path(__file__).parent / "test_results_berlin_burgers.json"
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump({
            "testDate": time.strftime("%Y-%m-%d %H:%M:%S"),
            "query": "burger restaurant Berlin",
            "totalPlaces": len(places),
            "placesWithWebsite": len(places_with_websites),
            "summary": {
                "successful": successful,
                "failed": failed,
                "withEmail": len(with_email),
                "withSocials": len(with_socials),
                "totalEmails": len(all_emails),
                "uniqueEmails": len(unique_emails),
                "emailFoundRate": round(email_found_rate, 2),
                "totalCostUsd": round(total_cost, 6),
                "avgDurationMs": int(avg_duration),
            },
            "results": crawl_results,
        }, f, indent=2, ensure_ascii=False, default=str)
    print(f"\n  💾 Detaylı sonuçlar: {output_path}")
    print("=" * 70)


if __name__ == "__main__":
    try:
        import aiohttp
    except ImportError:
        print("aiohttp yükleniyor...")
        import subprocess
        subprocess.run([sys.executable, "-m", "pip", "install", "aiohttp", "-q"])

    asyncio.run(main())
