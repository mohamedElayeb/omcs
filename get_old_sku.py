import requests
import json
import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

old_token = "Bearer eyJhbGciOiJodHRwOi8vd3d3LnczLm9yZy8yMDAxLzA0L3htbGRzaWctbW9yZSNobWFjLXNoYTI1NiIsInR5cCI6IkpXVCJ9.eyJVc2VySWQiOiIxIiwiVXNlclJvbGVJZCI6IjMwMDEiLCJVc2VyU3RvcmFnZUlkIjoiMTAwMSIsImV4cCI6MTgwMjk2NTA1NiwiaXNzIjoiaHR0cHM6Ly9zdG9yZS50ZXBvY2xvdGhpbmcubHkiLCJhdWQiOiJodHRwczovL3N0b3JlLnRlcG9jbG90anZy5seSJ9.AND40ronM0Jv7SGBWPtaVMiWtMQdg_L3uC6_fDTmz6Q"
old_headers = {"accept": "application/json", "authorization": old_token, "Referer": "https://dash.outletmaster.ly/"}

print("Fetching old products matching SKU 1111...")
res = requests.get("https://api.outletmaster.ly/api/products/stock?pageSize=5000&pageNumber=1", headers=old_headers)
if res.status_code == 200:
    products = res.json().get('products', [])
    for p in products:
        found = False
        for v in p.get('variants', []):
            if str(v.get('sku')).strip() == '1111':
                found = True
                break
        if found:
            print("FOUND PRODUCT:")
            print(json.dumps(p, indent=2, ensure_ascii=False))
            break
else:
    print("Failed to fetch old products:", res.status_code)
