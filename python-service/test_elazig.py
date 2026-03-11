import asyncio
import json
import logging
import sys
import time
from urllib.request import Request, urlopen

# Simple logger
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

BASE_URL = "http://localhost:8000"

async def test_elazig_kebapcilar():
    logger.info("Elazığ'daki kebapçılar aranıyor (Google Maps playright scan)...\n" + "-"*50)
    
    # 1. SCAN REGION (Elazığ coordinates approx: 38.67, 39.22)
    scan_req = {
        "query": "Elazığ kebapçı",
        "viewport": {
            "northeast": {"lat": 38.7, "lng": 39.3},
            "southwest": {"lat": 38.6, "lng": 39.1}
        }
    }
    
    try:
        req = Request(f"{BASE_URL}/scan", data=json.dumps(scan_req).encode('utf-8'), headers={'Content-Type': 'application/json'}, method='POST')
        with urlopen(req) as response:
            res_data = json.loads(response.read().decode())
    except Exception as e:
        logger.error(f"/scan request failed: {e}")
        return

    if not res_data.get("ok"):
        logger.error(f"Scan failed: {res_data.get('error')}")
        return
        
    places = res_data.get("places", [])
    logger.info(f"📍 Toplam {len(places)} kebapçı bulundu! ({res_data.get('durationMs')}ms)")
    
    if not places:
        logger.warning("Hiç mekan bulunamadı. Lütfen viewport ve sorguyu kontrol edin.")
        return

    # Take the top 3 places for testing speed
    test_places = places[:3]
    logger.info(f"\nİlk {len(test_places)} tanesi üzerinde detay + fallback testi yapacağız:\n" + "-"*50)
    
    for i, place in enumerate(test_places, 1):
        name = place.get('name')
        logger.info(f"\n[{i}/{len(test_places)}] 🏢 İşletme: {name}")
        
        # 2. PLACE DETAILS (Check if they have a website)
        details_req = {"googleId": place.get('googleId')}
        website = None
        
        try:
            req = Request(f"{BASE_URL}/place-details", data=json.dumps(details_req).encode('utf-8'), headers={'Content-Type': 'application/json'}, method='POST')
            with urlopen(req) as response:
                details_res = json.loads(response.read().decode())
                website = details_res.get('website')
        except Exception as e:
            logger.error(f"  ❌ /place-details error: {e}")
            
        if website:
            logger.info(f"  ✅ Web sitesi zaten var: {website} -> Normal extraction akışına gider.")
            continue
            
        logger.info("  ⚠️ Web sitesi YOK! Yeni DDG Fallback sistemi devreye giriyor...")
        
        # 3. FALLBACK SEARCH (DuckDuckGo Search)
        fallback_query = f"{name} Elazığ iletişim bilgileri email"
        logger.info(f"     Arama sorgusu: '{fallback_query}'")
        
        fallback_req = {"query": fallback_query}
        try:
            req = Request(f"{BASE_URL}/fallback-search", data=json.dumps(fallback_req).encode('utf-8'), headers={'Content-Type': 'application/json'}, method='POST')
            with urlopen(req) as response:
                fallback_res = json.loads(response.read().decode())
                
                if fallback_res.get("ok"):
                    emails = fallback_res.get("emails", [])
                    socials = fallback_res.get("socials", {})
                    providers = fallback_res.get("providersUsed", [])
                    
                    if emails:
                        logger.info(f"     🎯 E-mailler bulundu! ({', '.join(providers)})")
                        for e in emails:
                            logger.info(f"        📧 {e}")
                    else:
                        logger.info(f"     ❌ E-mail bulunamadı. ({', '.join(providers)})")
                        
                    if socials:
                        logger.info("     📱 Sosyal Medya:")
                        for p, l in socials.items():
                            logger.info(f"        - {p}: {l}")
                            
                    # Print diagnostics to show the new DDG deep scrape working
                    diag = fallback_res.get("diagnostics", {})
                    if "ddg_deep_scrape" in diag:
                        deep = diag["ddg_deep_scrape"]
                        logger.info(f"     🕵️‍♂️ DDG Deep Scrape Stats: {deep.get('pagesScraped')} page(s) scraped from {deep.get('urlsAttempted')} URLs.")
                else:
                    logger.error(f"     ❌ Fallback failed: {fallback_res.get('error')}")
                    
        except Exception as e:
            logger.error(f"     ❌ /fallback-search error: {e}")

if __name__ == "__main__":
    asyncio.run(test_elazig_kebapcilar())
