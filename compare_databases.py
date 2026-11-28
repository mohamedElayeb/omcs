import requests
import paramiko
import json
import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

# 1. Fetch old system products
print("--- FETCHING OLD SYSTEM PRODUCTS ---")
old_token = "Bearer eyJhbGciOiJodHRwOi8vd3d3LnczLm9yZy8yMDAxLzA0L3htbGRzaWctbW9yZSNobWFjLXNoYTI1NiIsInR5cCI6IkpXVCJ9.eyJVc2VySWQiOiIxIiwiVXNlclJvbGVJZCI6IjMwMDEiLCJVc2VyU3RvcmFnZUlkIjoiMTAwMSIsImV4cCI6MTgwMjk2NTA1NiwiaXNzIjoiaHR0cHM6Ly9zdG9yZS50ZXBvY2xvdGhpbmcubHkiLCJhdWQiOiJodHRwczovL3N0b3JlLnRlcG9jbG90aGluZy5seSJ9.AND40ronM0Jv7SGBWPtaVMiWtMQdg_L3uC6_fDTmz6Q"
old_headers = {"accept": "application/json", "authorization": old_token, "Referer": "https://dash.outletmaster.ly/"}

try:
    res = requests.get("https://api.outletmaster.ly/api/products/stock?pageSize=5000&pageNumber=1", headers=old_headers)
    old_data = res.json()
    old_products_list = old_data.get('products', [])
except Exception as e:
    print("Failed to fetch old stats:", e)
    sys.exit(1)

# Build a dictionary of old variants by SKU/details
# Key can be SKU or combination of product_id + variant_id/name
old_variants = {}
for p in old_products_list:
    p_name = p.get('product_name')
    p_id = p.get('product_id')
    for v in p.get('variants', []):
        sku = str(v.get('sku') or '').strip()
        barcode = str(v.get('barcode') or '').strip()
        var_name = str(v.get('variant_name') or 'Standard').strip()
        price = float(v.get('price') or 0)
        cost = float(v.get('cost') or 0)
        store_id = v.get('store_id')
        stock = int(v.get('stock') or 0)
        
        # We uniquely identify an old variant by: (p_id, var_name, price, cost)
        # because that's how the migration script grouped them
        # Let's also track by SKU if available
        key = (p_id, var_name, price, cost)
        if key not in old_variants:
            old_variants[key] = {
                'product_id': p_id,
                'product_name': p_name,
                'size': var_name,
                'price': price,
                'cost': cost,
                'skus': set(),
                'barcodes': set(),
                'stock_siyahiya': 0,
                'stock_nawf': 0
            }
        
        if sku: old_variants[key]['skus'].add(sku)
        if barcode: old_variants[key]['barcodes'].add(barcode)
        
        if store_id == 1001:
            old_variants[key]['stock_siyahiya'] += stock
        elif store_id == 1002:
            old_variants[key]['stock_nawf'] += stock
        else:
            # Fallback/other store
            old_variants[key]['stock_siyahiya'] += stock

print(f"Loaded {len(old_variants)} unique variant groups from old system.")

# 2. Fetch new system products from database via SSH
print("\n--- FETCHING NEW SYSTEM STATS ---")
HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(HOST, username=USER, password=PASS, timeout=30)
sftp = ssh.open_sftp()

def run_sql(query):
    with open('temp_query.sql', 'w', encoding='utf-8') as f:
        f.write(query)
    sftp.put('temp_query.sql', '/opt/omcs/temp_query.sql')
    cmd = "docker exec -i omcs-db psql -U omcs_user -d omcs < /opt/omcs/temp_query.sql"
    stdin, stdout, stderr = ssh.exec_command(cmd)
    out = stdout.read().decode('utf-8', errors='replace').strip()
    err = stderr.read().decode('utf-8', errors='replace').strip()
    if err:
        print(f"SQL Error: {err}")
    return out

# Fetch all branches
branches_raw = run_sql("SELECT id, name_en FROM branches;")
print("Branches in new DB:")
print(branches_raw)

# Parse branches to get IDs
siyahiya_id = None
nawfaliyeen_id = None
for line in branches_raw.split('\n'):
    if 'Siyahiya' in line:
        siyahiya_id = line.split('|')[0].strip()
    elif 'Nawfaliyeen' in line:
        nawfaliyeen_id = line.split('|')[0].strip()

print(f"Mapped branch IDs: Siyahiya={siyahiya_id}, Nawfaliyeen={nawfaliyeen_id}")

# Query new DB variants and inventory
sql_query = """
SELECT 
  v.id as variant_id,
  v.sku,
  '' as barcode,
  v.size,
  v.cost_price,
  v.sale_price,
  p.id as product_id,
  p.name as product_name,
  COALESCE((SELECT quantity FROM inventory WHERE variant_id = v.id AND branch_id = 'BRANCH_SIYAHIYA'), 0) as stock_siyahiya,
  COALESCE((SELECT quantity FROM inventory WHERE variant_id = v.id AND branch_id = 'BRANCH_NAWFALIYEEN'), 0) as stock_nawf
FROM product_variants v
JOIN products p ON v.product_id = p.id;
""".replace('BRANCH_SIYAHIYA', siyahiya_id).replace('BRANCH_NAWFALIYEEN', nawfaliyeen_id)

db_variants_raw = run_sql(sql_query)

print("--- DEBUG: First 500 chars of db_variants_raw ---")
print(db_variants_raw[:500])
print("-------------------------------------------------")

sftp.close()
ssh.close()

db_variants = []
lines = db_variants_raw.split('\n')
for line in lines:
    if not line.strip() or 'rows)' in line or 'row)' in line or '---' in line or 'variant_id' in line:
        continue
    parts = line.split('|')
    if len(parts) >= 10:
        db_variants.append({
            'variant_id': parts[0].strip(),
            'sku': parts[1].strip(),
            'barcode': parts[2].strip(),
            'size': parts[3].strip(),
            'cost': float(parts[4].strip() or 0),
            'price': float(parts[5].strip() or 0),
            'product_id': parts[6].strip(),
            'product_name': parts[7].strip(),
            'stock_siyahiya': int(parts[8].strip() or 0),
            'stock_nawf': int(parts[9].strip() or 0),
        })

print(f"Loaded {len(db_variants)} variants from new database.")

# 3. Compare the two systems
# We want to match new variants back to old variant groups.
# How do we match them?
# Let's try matching by SKU first.
# Wait, some new variants might have SKU suffix like "-1", "-2" because of duplicate cleaning or migration.
# Let's try matching by:
# A) SKU (stripping any suffix like "-1")
# B) combination of (product_name, size, cost, price)
# Let's build a lookup for old variants by SKU.
old_by_sku = {}
for key, ov in old_variants.items():
    for sku in ov['skus']:
        old_by_sku[sku] = ov

# Also by name/size/cost/price for fallback
old_by_details = {}
for key, ov in old_variants.items():
    details_key = (ov['product_name'].strip(), ov['size'].strip(), ov['cost'], ov['price'])
    old_by_details[details_key] = ov

matched_count = 0
discrepancies = []

# Keep track of which old variants we matched to prevent duplicate counting
matched_old_keys = set()

for nv in db_variants:
    sku_base = nv['sku'].split('-')[0]  # Strip suffix like -1
    
    # Try finding in old system
    ov = old_by_sku.get(nv['sku'])
    if not ov:
        ov = old_by_sku.get(sku_base)
    if not ov:
        # Fallback to product name, size, cost, price
        details_key = (nv['product_name'].strip(), nv['size'].strip(), nv['cost'], nv['price'])
        ov = old_by_details.get(details_key)
        
    if ov:
        matched_count += 1
        # Calculate stock differences
        diff_siyahiya = nv['stock_siyahiya'] - ov['stock_siyahiya']
        diff_nawf = nv['stock_nawf'] - ov['stock_nawf']
        
        if diff_siyahiya != 0 or diff_nawf != 0:
            discrepancies.append({
                'sku': nv['sku'],
                'product_name': nv['product_name'],
                'size': nv['size'],
                'cost': nv['cost'],
                'price': nv['price'],
                'new_siyahiya': nv['stock_siyahiya'],
                'old_siyahiya': ov['stock_siyahiya'],
                'diff_siyahiya': diff_siyahiya,
                'new_nawf': nv['stock_nawf'],
                'old_nawf': ov['stock_nawf'],
                'diff_nawf': diff_nawf,
            })
    else:
        # This is a completely new variant that doesn't exist in old system
        if nv['stock_siyahiya'] > 0 or nv['stock_nawf'] > 0:
            discrepancies.append({
                'sku': nv['sku'],
                'product_name': nv['product_name'],
                'size': nv['size'],
                'cost': nv['cost'],
                'price': nv['price'],
                'new_siyahiya': nv['stock_siyahiya'],
                'old_siyahiya': 0,
                'diff_siyahiya': nv['stock_siyahiya'],
                'new_nawf': nv['stock_nawf'],
                'old_nawf': 0,
                'diff_nawf': nv['stock_nawf'],
                'note': 'Extra in new system'
            })

# Print top discrepancies
print(f"\n--- DISCREPANCIES (Total found: {len(discrepancies)}) ---")
# Sort by absolute total difference
discrepancies.sort(key=lambda x: abs(x['diff_siyahiya']) + abs(x['diff_nawf']), reverse=True)

for d in discrepancies[:30]:
    note_str = f" [{d['note']}]" if 'note' in d else ""
    print(f"SKU: {d['sku']} - {d['product_name']} ({d['size']}) | Cost: {d['cost']} | Price: {d['price']}{note_str}")
    print(f"  Siyahiya: Old={d['old_siyahiya']}, New={d['new_siyahiya']} (Diff={d['diff_siyahiya']:+})")
    print(f"  Nawfaliyeen: Old={d['old_nawf']}, New={d['new_nawf']} (Diff={d['diff_nawf']:+})")

# Sum all differences
total_diff_siyahiya = sum(d['diff_siyahiya'] for d in discrepancies)
total_diff_nawf = sum(d['diff_nawf'] for d in discrepancies)
print(f"\nTotal Discrepancies Sum:")
print(f"  Siyahiya: {total_diff_siyahiya:+}")
print(f"  Nawfaliyeen: {total_diff_nawf:+}")
print(f"  Combined: {total_diff_siyahiya + total_diff_nawf:+}")
