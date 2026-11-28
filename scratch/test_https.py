import urllib.request
import ssl

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

try:
    url = "https://admin.omcs.com.ly/login"
    print(f"Requesting {url}...")
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req, context=ctx, timeout=10) as response:
        print(f"Status Code: {response.status}")
        print("Response:")
        print(response.read().decode('utf-8'))
except Exception as e:
    print(f"Error: {e}")
