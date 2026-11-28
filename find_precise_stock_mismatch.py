import json
import paramiko
import sys

sys.stdout.reconfigure(encoding='utf-8')

# 1. Load old stock from live_old_stock.json
with open("live_old_stock.json", "r", encoding="utf-8") as f:
    old_data = json.load(f)

old_products = old_data.get('products', [])

# Map old variants by SKU
old_by_sku = {}
for p in old_products:
    p_name = p.get('product_name')
    for v in p.get('variants', []):
        sku = str(v.get('sku') or '').strip()
        if not sku: continue
        
        store_id = v.get('store_id')
        stock = int(v.get('stock') or 0)
        
        if sku not in old_by_sku:
            old_by_sku[sku] = {
                'product_name': p_name,
                'size': v.get('variant_name'),
                'cost': float(v.get('cost') or 0),
                'price': float(v.get('price') or 0),
                'stock_siyahiya': 0,
                'stock_nawf': 0
            }
        
        if store_id == 1001:
            old_by_sku[sku]['stock_siyahiya'] += stock
        elif store_id == 1002:
            old_by_sku[sku]['stock_nawf'] += stock
        else:
            old_by_sku[sku]['stock_siyahiya'] += stock

# 2. Load database variants via SSH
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
    return stdout.read().decode('utf-8', errors='replace').strip()

# Fetch branch mappings
branches_raw = run_sql("SELECT id, name_en FROM branches;")
siyahiya_id = None
nawfaliyeen_id = None
for line in branches_raw.split('\n'):
    if 'Siyahiya' in line:
        siyahiya_id = line.split('|')[0].strip()
    elif 'Nawfaliyeen' in line:
        nawfaliyeen_id = line.split('|')[0].strip()

sql_query = """
SELECT 
  v.sku,
  p.name as product_name,
  v.size,
  v.cost_price,
  v.sale_price,
  COALESCE((SELECT quantity FROM inventory WHERE variant_id = v.id AND branch_id = 'BRANCH_SIYAHIYA'), 0) as stock_siyahiya,
  COALESCE((SELECT quantity FROM inventory WHERE variant_id = v.id AND branch_id = 'BRANCH_NAWFALIYEEN'), 0) as stock_nawf
FROM product_variants v
JOIN products p ON v.product_id = p.id;
""".replace('BRANCH_SIYAHIYA', siyahiya_id).replace('BRANCH_NAWFALIYEEN', nawfaliyeen_id)

db_variants_raw = run_sql(sql_query)
sftp.close()
ssh.close()

db_variants = {}
for line in db_variants_raw.split('\n'):
    if not line.strip() or 'rows)' in line or 'row)' in line or '---' in line or 'sku' in line:
        continue
    parts = line.split('|')
    if len(parts) >= 7:
        sku = parts[0].strip()
        db_variants[sku] = {
            'product_name': parts[1].strip(),
            'size': parts[2].strip(),
            'cost': float(parts[3].strip() or 0),
            'price': float(parts[4].strip() or 0),
            'stock_siyahiya': int(parts[5].strip() or 0),
            'stock_nawf': int(parts[6].strip() or 0),
        }

# 3. Compare the stocks by matching the variants
# Wait, since clean_duplicates_v3.py merged variants under (product, size),
# some SKUs were deleted and their stock was merged into the kept variant's SKU.
# To do a fair comparison of stock, we should compare the SUM of stocks per product and size!
# Let's group both systems by (product_name, size) and compare.

old_grouped = {}
for sku, v in old_by_sku.items():
    key = (v['product_name'].strip().lower(), v['size'].strip().lower())
    if key not in old_grouped:
        old_grouped[key] = {'stock_siyahiya': 0, 'stock_nawf': 0, 'skus': []}
    old_grouped[key]['stock_siyahiya'] += v['stock_siyahiya']
    old_grouped[key]['stock_nawf'] += v['stock_nawf']
    old_grouped[key]['skus'].append(sku)

db_grouped = {}
for sku, v in db_variants.items():
    key = (v['product_name'].strip().lower(), v['size'].strip().lower())
    if key not in db_grouped:
        db_grouped[key] = {'stock_siyahiya': 0, 'stock_nawf': 0, 'skus': []}
    db_grouped[key]['stock_siyahiya'] += v['stock_siyahiya']
    db_grouped[key]['stock_nawf'] += v['stock_nawf']
    db_grouped[key]['skus'].append(sku)

# Find mismatches in group stock
mismatches = []
all_keys = set(old_grouped.keys()).union(db_grouped.keys())

for key in all_keys:
    old_val = old_grouped.get(key, {'stock_siyahiya': 0, 'stock_nawf': 0, 'skus': []})
    db_val = db_grouped.get(key, {'stock_siyahiya': 0, 'stock_nawf': 0, 'skus': []})
    
    diff_siyahiya = db_val['stock_siyahiya'] - old_val['stock_siyahiya']
    diff_nawf = db_val['stock_nawf'] - old_val['stock_nawf']
    
    if diff_siyahiya != 0 or diff_nawf != 0:
        mismatches.append({
            'product_name': key[0],
            'size': key[1],
            'old_siyahiya': old_val['stock_siyahiya'],
            'new_siyahiya': db_val['stock_siyahiya'],
            'diff_siyahiya': diff_siyahiya,
            'old_nawf': old_val['stock_nawf'],
            'new_nawf': db_val['stock_nawf'],
            'diff_nawf': diff_nawf,
            'old_skus': old_val['skus'],
            'new_skus': db_val['skus']
        })

print(f"Total product-size groups with stock mismatch: {len(mismatches)}")
mismatches.sort(key=lambda x: abs(x['diff_siyahiya']) + abs(x['diff_nawf']), reverse=True)

print("\n--- TOP MISMATCHED GROUPS ---")
for m in mismatches[:20]:
    print(f"Product: {m['product_name']} | Size: {m['size']}")
    print(f"  Siyahiya: Old={m['old_siyahiya']}, New={m['new_siyahiya']} (Diff={m['diff_siyahiya']:+})")
    print(f"  Nawfaliyeen: Old={m['old_nawf']}, New={m['new_nawf']} (Diff={m['diff_nawf']:+})")
    print(f"  Old SKUs: {m['old_skus']} | New SKUs: {m['new_skus']}")

total_old_siyahiya = sum(g['stock_siyahiya'] for g in old_grouped.values())
total_old_nawf = sum(g['stock_nawf'] for g in old_grouped.values())
total_db_siyahiya = sum(g['stock_siyahiya'] for g in db_grouped.values())
total_db_nawf = sum(g['stock_nawf'] for g in db_grouped.values())

print("\n--- GLOBAL STOCK SUMS ---")
print(f"Siyahiya: Old={total_old_siyahiya}, New={total_db_siyahiya} (Diff={total_db_siyahiya - total_old_siyahiya:+})")
print(f"Nawfaliyeen: Old={total_old_nawf}, New={total_db_nawf} (Diff={total_db_nawf - total_old_nawf:+})")
print(f"Total Stock: Old={total_old_siyahiya + total_old_nawf}, New={total_db_siyahiya + total_db_nawf} (Diff={(total_db_siyahiya + total_db_nawf) - (total_old_siyahiya + total_old_nawf):+})")
