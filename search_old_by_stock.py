import json
import sys

sys.stdout.reconfigure(encoding='utf-8')

print("Searching stock_data_full.json for stock values 25 or 28...")
with open("stock_data_full.json", "r", encoding="utf-8") as f:
    data = json.load(f)

products = data.get('products', [])

for p in products:
    p_name = p.get('product_name', '')
    p_id = p.get('product_id')
    for v in p.get('variants', []):
        stock = v.get('stock', 0)
        if stock in [25, 28]:
            print(f"Product ID {p_id}: {p_name} | SKU: {v.get('sku')} | Size: {v.get('variant_name')} | Store: {v.get('store_id')} | Stock: {stock}")
