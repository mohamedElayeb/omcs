import json
import sys

sys.stdout.reconfigure(encoding='utf-8')

print("Searching stock_data_full.json for SKU 1924...")
with open("stock_data_full.json", "r", encoding="utf-8") as f:
    data = json.load(f)

products = data.get('products', [])
print(f"Total products in JSON: {len(products)}")

for p in products:
    p_name = p.get('product_name')
    p_id = p.get('product_id')
    for v in p.get('variants', []):
        if str(v.get('sku')).strip() == '1924':
            print(f"Found SKU 1924 in Product ID {p_id}: {p_name}")
            print(json.dumps(v, indent=2, ensure_ascii=False))

print("\nSearching for other variants of this product...")
for p in products:
    p_id = p.get('product_id')
    has_1924 = False
    for v in p.get('variants', []):
        if str(v.get('sku')).strip() == '1924':
            has_1924 = True
    if has_1924:
        print(f"All variants for product {p_id} ({p.get('product_name')}):")
        print(json.dumps(p.get('variants', []), indent=2, ensure_ascii=False))
