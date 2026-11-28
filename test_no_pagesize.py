import requests

old_token = "Bearer eyJhbGciOiJodHRwOi8vd3d3LnczLm9yZy8yMDAxLzA0L3htbGRzaWctbW9yZSNobWFjLXNoYTI1NiIsInR5cCI6IkpXVCJ9.eyJVc2VySWQiOiIxIiwiVXNlclJvbGVJZCI6IjMwMDEiLCJVc2VyU3RvcmFnZUlkIjoiMTAwMSIsImV4cCI6MTgwMjk2NTA1NiwiaXNzIjoiaHR0cHM6Ly9zdG9yZS50ZXBvY2xvdGhpbmcubHkiLCJhdWQiOiJodHRwczovL3N0b3JlLnRlcG9jbG90aGluZy5seSJ9.AND40ronM0Jv7SGBWPtaVMiWtMQdg_L3uC6_fDTmz6Q"
old_headers = {"accept": "application/json", "authorization": old_token, "Referer": "https://dash.outletmaster.ly/"}

print("Fetching with NO pageSize...")
res = requests.get("https://api.outletmaster.ly/api/products/stock?", headers=old_headers)
if res.status_code == 200:
    data = res.json()
    products = data.get('products', [])
    print(f"Products count: {len(products)}")
    total_variants = sum(len(p.get('variants', [])) for p in products)
    print(f"Variants count: {total_variants}")
    total_stock = sum(sum(int(v.get('stock') or 0) for v in p.get('variants', [])) for p in products)
    print(f"Total stock: {total_stock}")
else:
    print(f"Failed: {res.status_code}")
