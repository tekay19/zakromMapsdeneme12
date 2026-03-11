import asyncio
import aiohttp
import time
import json

URLS_TO_TEST = [
    "https://books.toscrape.com/",
    "https://example.com",
    "http://httpbin.org/html",
    "https://news.ycombinator.com/",
    "http://example.com/notfound123", # 404 test
    "http://10.0.0.1", # Internal IP test (SSRF timeout/drop)
    "https://expired.badssl.com/", # SSL error test
    "https://wrong.host.badssl.com/", # SSL error test
    "https://quotes.toscrape.com/",
    "https://github.com/contact", # Good contact page
]

# Multiply to simulate concurrency
MULTIPLIER = 5
urls = URLS_TO_TEST * MULTIPLIER

async def fetch_crawl(session, url):
    payload = {"url": url}
    start = time.monotonic()
    try:
        async with session.post("http://localhost:8000/extract", json=payload, timeout=40) as response:
            data = await response.json()
            duration = time.monotonic() - start
            return {"url": url, "duration": duration, "data": data, "status": response.status}
    except Exception as e:
        duration = time.monotonic() - start
        return {"url": url, "duration": duration, "error": str(e), "status": 0}

async def main():
    print(f"Starting {len(urls)} concurrent requests to Python scraper...")
    async with aiohttp.ClientSession() as session:
        start_time = time.monotonic()
        tasks = [fetch_crawl(session, u) for u in urls]
        results = await asyncio.gather(*tasks)
        total_duration = time.monotonic() - start_time
        
        success = 0
        failed = 0
        email_count = 0
        
        print("\n--- RESULTS ---")
        for res in results:
            if "error" in res:
                print(f"[ERROR] {res['url']} ({res['duration']:.2f}s) - {res['error']}")
                failed += 1
            else:
                data = res['data']
                ok = data.get("ok", False)
                if ok:
                    success += 1
                    emails = len(data.get("emails", []))
                    email_count += emails
                    print(f"[OK] {res['url']} ({res['duration']:.2f}s) - {emails} emails found")
                else:
                    failed += 1
                    error_msg = data.get("error", {}).get("message", "unknown")
                    print(f"[FAIL] {res['url']} ({res['duration']:.2f}s) - {error_msg}")
        
        print("\n--- SUMMARY ---")
        print(f"Total Requests: {len(urls)}")
        print(f"Success (ok=True): {success}")
        print(f"Failed (ok=False/Error): {failed}")
        print(f"Total Emails Found: {email_count}")
        print(f"Total Time Taken: {total_duration:.2f}s")

if __name__ == "__main__":
    asyncio.run(main())
