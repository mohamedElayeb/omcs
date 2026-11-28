import requests
import json
import sys

sys.stdout.reconfigure(encoding='utf-8')

old_token = "Bearer eyJhbGciOiJodHRwOi8vd3d3LnczLm9yZy8yMDAxLzA0L3htbGRzaWctbW9yZSNobWFjLXNoYTI1NiIsInR5cCI6IkpXVCJ9.eyJVc2VySWQiOiIxIiwiVXNlclJvbGVJZCI6IjMwMDEiLCJVc2VyU3RvcmFnZUlkIjoiMTAwMSIsImV4cCI6MTgwMjk2NTA1NiwiaXNzIjoiaHR0cHM6Ly9zdG9yZS50ZXBvY2xvdGhpbmcubHkiLCJhdWQiOiJodHRwczovL3N0b3JlLnRlcG9jbG90aGluZy5seSJ9.AND40ronM0Jv7SGBWPtaVMiWtMQdg_L3uC6_fDTmz6Q"
old_headers = {"accept": "application/json", "authorization": old_token, "Referer": "https://dash.outletmaster.ly/"}

print("Fetching with pageSize=5000...")
res = requests.get("https://api.outletmaster.ly/api/products/stock?pageSize=5000&pageNumber=1", headers=old_headers)
if res.status_code == 200:
    data = res.json()
    products = data.get('products', [])
    print(f"Products count: {len(products)}")
    total_variants = sum(len(p.get('variants', [])) for p in products)
    print(f"Variants count: {total_variants}")
    total_stock = sum(sum(int(v.get('stock') or 0) for v in p.get('variants', [])) for p in products)
    print(f"Total stock: {total_stock}")
    
    # Save this as the definitive live_old_stock.json
    with open("live_old_stock.json", "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
    print("Saved to live_old_stock.json")
else:
    print(f"Failed: {res.status_code} - {res.text}")
