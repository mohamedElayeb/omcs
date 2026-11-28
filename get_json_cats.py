import json

with open("live_old_stock.json", "r", encoding="utf-8") as f:
    data = json.load(f)

products = data.get('products', [])
categories = set()
for p in products:
    categories.add(p.get('category_id'))

print("Unique category IDs in live_old_stock.json:", categories)
