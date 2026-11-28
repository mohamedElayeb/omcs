import json
from collections import Counter

with open("live_old_stock.json", "r", encoding="utf-8") as f:
    data = json.load(f)

products = data.get('products', [])
names = [p.get('product_name', '').strip().lower() for p in products]

counter = Counter(names)
duplicates = {k: v for k, v in counter.items() if v > 1}

print(f"Total products: {len(products)}")
print(f"Unique names: {len(counter)}")
print(f"Duplicate names count: {len(duplicates)}")
print("\n--- TOP DUPLICATE NAMES ---")
for k, v in sorted(duplicates.items(), key=lambda x: x[1], reverse=True)[:30]:
    print(f"Name: '{k}' - Count: {v}")
