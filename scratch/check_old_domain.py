import urllib.request
import urllib.error

urls = [
    "https://api.outletmaster.ly/images/NMVUbBxW.webp",
    "https://api.outletmaster.ly/images/YlauAJnA.webp",
    "https://api.outletmaster.ly/images/MtSTnhuB.webp"
]

for url in urls:
    try:
        print(f"Requesting {url}...")
        req = urllib.request.Request(
            url, 
            headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'}
        )
        with urllib.request.urlopen(req, timeout=10) as response:
            status = response.status
            size = len(response.read())
            print(f" - SUCCESS: status={status}, size={size} bytes")
    except urllib.error.URLError as e:
        print(f" - FAILED: {e}")
    except Exception as e:
        print(f" - ERROR: {e}")
