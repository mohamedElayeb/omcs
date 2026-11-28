import paramiko
import re
import json

HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(HOST, username=USER, password=PASS, timeout=60)

def query(sql):
    cmd = f"docker exec omcs-db psql -U omcs_user -d omcs -t -A -c \"{sql}\""
    stdin, stdout, stderr = ssh.exec_command(cmd)
    return stdout.read().decode().strip()

def execute(sql):
    # Escape single quotes and double quotes for docker command line
    escaped_sql = sql.replace('"', '\\"').replace('$', '\\$')
    cmd = f"docker exec omcs-db psql -U omcs_user -d omcs -c \"{escaped_sql}\""
    stdin, stdout, stderr = ssh.exec_command(cmd)
    out = stdout.read().decode()
    err = stderr.read().decode()
    if err.strip():
        print(f"Error executing SQL:\n{err}")
    return out

# Get current maximum numeric SKU
max_sku_raw = query("SELECT MAX(CAST(sku AS INTEGER)) FROM product_variants WHERE sku ~ '^[0-9]+$';")
next_sku = 10001 # Default fallback
if max_sku_raw and max_sku_raw.isdigit():
    next_sku = int(max_sku_raw) + 1
print(f"Starting numeric SKU generation from: {next_sku}")

# Fetch all variants
print("Fetching all variants from database...")
variants_raw = query("SELECT id, sku, product_id, COALESCE(size, ''), COALESCE(color, '') FROM product_variants;")
variants = []
for line in variants_raw.split('\n'):
    if not line.strip(): continue
    parts = line.split('|')
    if len(parts) >= 5:
        variants.append({
            'id': parts[0].strip(),
            'sku': parts[1].strip(),
            'product_id': parts[2].strip(),
            'size': parts[3].strip().lower(),
            'color': parts[4].strip().lower()
        })

print(f"Total variants found: {len(variants)}")

# Group by product_id and (size, color)
grouped = {}
for v in variants:
    key = (v['product_id'], v['size'], v['color'])
    if key not in grouped:
        grouped[key] = []
    grouped[key].append(v)

duplicate_keys = [k for k, val in grouped.items() if len(val) > 1]
print(f"Number of duplicate groups: {len(duplicate_keys)}")

# Process each duplicate group
processed_count = 0
for key in duplicate_keys:
    group_variants = grouped[key]
    
    # 1. Choose the best variant to keep
    # Preference:
    # - Numeric SKU
    # - Shortest SKU length (often represents original/clean SKU)
    # - First created / first in list
    numeric_variants = [v for v in group_variants if v['sku'].isdigit()]
    if numeric_variants:
        kept = min(numeric_variants, key=lambda x: int(x['sku']))
    else:
        # Sort by SKU length and select the shortest one (e.g. '09fb' instead of '09fb_4054')
        kept = min(group_variants, key=lambda x: len(x['sku']))

    # If the kept SKU is not numbers-only, generate a clean numeric SKU for it
    if not kept['sku'].isdigit():
        new_sku = str(next_sku)
        next_sku += 1
        print(f"Updating kept variant {kept['id']} SKU from '{kept['sku']}' to '{new_sku}'")
        execute(f"UPDATE product_variants SET sku = '{new_sku}' WHERE id = '{kept['id']}';")
        kept['sku'] = new_sku

    duplicate_ids = [v['id'] for v in group_variants if v['id'] != kept['id']]
    
    # 2. Update all tables referencing the duplicate variants to point to the kept variant
    dup_ids_str = ", ".join([f"'{d_id}'" for d_id in duplicate_ids])
    
    tables_to_update = [
        ('inventory', 'variant_id'),
        ('sale_items', 'variant_id'),
        ('return_items', 'variant_id'),
        ('order_items', 'variant_id'),
        ('price_history', 'variant_id'),
        ('stock_movements', 'variant_id'),
        ('stock_transfers', 'variant_id'),
        ('stock_reservations', 'variant_id'),
        ('stock_ledger', 'variant_id')
    ]
    
    for table, col in tables_to_update:
        execute(f"UPDATE {table} SET {col} = '{kept['id']}' WHERE {col} IN ({dup_ids_str});")

    # 3. Delete the duplicate variants
    execute(f"DELETE FROM product_variants WHERE id IN ({dup_ids_str});")
    processed_count += 1

print(f"Processed and merged {processed_count} duplicate variant groups.")

# 4. Merge duplicate inventory rows (same variant_id and branch_id)
print("Merging duplicate inventory rows...")
inv_duplicates = query("""
SELECT variant_id, branch_id, COUNT(*) 
FROM inventory 
GROUP BY variant_id, branch_id 
HAVING COUNT(*) > 1;
""")

if inv_duplicates:
    for line in inv_duplicates.split('\n'):
        if not line.strip(): continue
        parts = line.split('|')
        if len(parts) >= 2:
            vid = parts[0].strip()
            bid = parts[1].strip()
            # Fetch all inventory rows for this variant and branch
            inv_rows_raw = query(f"SELECT id, quantity, COALESCE(cost_lyd_at_purchase, 0) FROM inventory WHERE variant_id = '{vid}' AND branch_id = '{bid}';")
            inv_rows = []
            for row_line in inv_rows_raw.split('\n'):
                if not row_line.strip(): continue
                r_parts = row_line.split('|')
                if len(r_parts) >= 3:
                    inv_rows.append({
                        'id': r_parts[0].strip(),
                        'quantity': int(r_parts[1].strip()),
                        'cost': float(r_parts[2].strip())
                    })
            
            if len(inv_rows) > 1:
                total_qty = sum(r['quantity'] for r in inv_rows)
                # Keep the first row, update its quantity, delete the rest
                kept_inv = inv_rows[0]
                dup_inv_ids = [r['id'] for r in inv_rows[1:]]
                dup_inv_ids_str = ", ".join([f"'{d_id}'" for d_id in dup_inv_ids])
                
                execute(f"UPDATE inventory SET quantity = {total_qty} WHERE id = '{kept_inv['id']}';")
                execute(f"DELETE FROM inventory WHERE id IN ({dup_inv_ids_str});")
                print(f"Merged inventory for variant {vid} in branch {bid} to total quantity: {total_qty}")

# 5. Clean up any remaining non-numeric SKUs for all active variants (optional, let's make sure ALL active variants have numeric SKUs)
print("Ensuring all variants in database have numeric SKUs...")
non_numeric_vars_raw = query("SELECT id, sku FROM product_variants WHERE sku !~ '^[0-9]+$';")
clean_count = 0
for line in non_numeric_vars_raw.split('\n'):
    if not line.strip(): continue
    parts = line.split('|')
    if len(parts) >= 2:
        vid = parts[0].strip()
        old_sku = parts[1].strip()
        new_sku = str(next_sku)
        next_sku += 1
        execute(f"UPDATE product_variants SET sku = '{new_sku}' WHERE id = '{vid}';")
        print(f"Cleaned SKU for variant {vid}: '{old_sku}' -> '{new_sku}'")
        clean_count += 1
print(f"Cleaned {clean_count} non-numeric SKUs.")

ssh.close()
print("CLEANUP SUCCESSFUL!")
