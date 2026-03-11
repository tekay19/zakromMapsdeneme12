import asyncio
import logging
from pprint import pprint

# Import internal functions directly
from main import scan_region, place_details, fallback_search, ScanRequest, PlaceDetailsRequest, SearchFallbackRequest

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(message)s')

async def main():
    print("="*60)
    print("1. SCAN REGION (Elazığ Kebapçıları)")
    print("="*60)
    
    print("1. SCAN REGION (Elazığ Kebapçıları)")
    print("="*60)
    
    scan_req = ScanRequest(
        query="Elazığ kebapçı",
        viewport={
            "northeast": {"lat": 38.75, "lng": 39.35},
            "southwest": {"lat": 38.60, "lng": 39.10}
        }
    )
    
    try:
        scan_res = await scan_region(scan_req)
        if not scan_res.get("ok"):
            print(f"❌ SCAN HATA Döndü: {scan_res.get('error')} (Süre: {scan_res.get('durationMs')}ms)")
            return
        places = scan_res.get("places", [])
        print(f"✅ Bulunan mekan sayısı: {len(places)} (Süre: {scan_res.get('durationMs')}ms)")
    except Exception as e:
        print(f"❌ HATA: {e}")
        return

    if not places:
        print("Mekan bulunamadı, testi iptal ediyorum.")
        return

    # Sadece ilk 2 mekanı test edelim
    for i, place in enumerate(places[:2], 1):
        name = place.get('name')
        pid = place.get('googleId')
        print("\n" + "="*60)
        print(f"Mekan {i}: {name}")
        print("="*60)
        
        print(f"\n2. PLACE DETAILS (Google Maps üzerinden web sitesi/telefon kontrolü)")
        details_req = PlaceDetailsRequest(googleId=pid)
        try:
            details_res = await place_details(details_req)
            website = details_res.get('website')
            print(f"   Çıktı: Web={website}, Tel={details_res.get('phone')}, Süre={details_res.get('durationMs')}ms")
        except Exception as e:
            print(f"   ❌ HATA: {e}")
            website = None
            
        if website:
            print(f"   ✅ Web sitesi zaten var ({website}), normal extraction algoritması devam ederdi. Fallback atlanıyor.")
            continue
            
        print(f"\n3. FALLBACK SEARCH (DuckDuckGo + Google Playwright Cascade)")
        query = f'"{name}" Elazığ iletişim bilgileri email telefon'
        print(f"   Sorgu: {query}")
        fallback_req = SearchFallbackRequest(query=query)
        try:
            fallback_res = await fallback_search(fallback_req)
            
            print(f"\n   --- Fallback Sonucu ({fallback_res.get('durationMs')}ms) ---")
            print(f"   Bulunan E-mailler : {fallback_res.get('emails')}")
            print(f"   Sosyal Medya     : {fallback_res.get('socials')}")
            print(f"   Kullanılan Yöntem: {fallback_res.get('providersUsed')}")
            
            diag = fallback_res.get('diagnostics', {})
            if 'ddg_deep_scrape' in diag:
                deep = diag['ddg_deep_scrape']
                print(f"   DDG Derin Tarama  : {deep.get('pagesScraped')}/{deep.get('urlsAttempted')} site taranıp email arandı.")
                
            if 'google_playwright' in diag:
                gp = diag['google_playwright']
                print(f"   Google Playwright : DDG yetersiz kaldı, Google kullanıldı. Başarı: {gp.get('ok')}")
                
        except Exception as e:
            print(f"   ❌ HATA: {e}")

if __name__ == "__main__":
    asyncio.run(main())
