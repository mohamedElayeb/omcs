import json
import sys

sys.stdout.reconfigure(encoding='utf-8')

print("Searching stock_data_full.json for vaganza...")
with open("stock_data_full.json", "r", encoding="utf-8") as f:
    data = json.load(f)

products = data.get('products', [])

for p in products:
    p_name = p.get('product_name', '')
    if 'vaganza' in p_name.lower():
        print(f"Product ID {p.get('product_id')}: {p_name}")
        for v in p.get('variants', []):
            print(f"  SKU: {v.get('sku')}, Size: {v.get('variant_name')}, Cost: {v.get('cost')}, Price: {v.get('price')}, Store: {v.get('store_id')}, Stock: {v.get('stock')}")
