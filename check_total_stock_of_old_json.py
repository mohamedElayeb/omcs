import json

print("Checking stock_data_full.json total stock...")
with open("stock_data_full.json", "r", encoding="utf-8") as f:
    data = json.load(f)

products = data.get('products', [])
total_stock = 0
siyahiya_stock = 0
nawf_stock = 0
other_stock = 0

for p in products:
    for v in p.get('variants', []):
        stock = int(v.get('stock') or 0)
        total_stock += stock
        store_id = v.get('store_id')
        if store_id == 1001:
            siyahiya_stock += stock
        elif store_id == 1002:
            nawf_stock += stock
        else:
            other_stock += stock

print(f"Total stock in JSON: {total_stock}")
print(f"  Siyahiya (1001): {siyahiya_stock}")
print(f"  Nawfaliyeen (1002): {nawf_stock}")
print(f"  Other: {other_stock}")
