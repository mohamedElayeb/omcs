import paramiko
import os
import sys

# Ensure stdout handles unicode
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

# Connect to SSH
ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(HOST, username=USER, password=PASS, timeout=60)

def query(sql):
    cmd = f"docker exec omcs-db psql -U omcs_user -d omcs -t -A -c \"{sql}\""
    stdin, stdout, stderr = ssh.exec_command(cmd)
    return stdout.read().decode('utf-8', errors='replace').strip()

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

sql_statements = ["BEGIN;"]

# Process each duplicate group
processed_count = 0
deleted_ids = set()

for key in duplicate_keys:
    group_variants = grouped[key]
    
    # Choose kept variant
    numeric_variants = [v for v in group_variants if v['sku'].isdigit()]
    if numeric_variants:
        kept = min(numeric_variants, key=lambda x: int(x['sku']))
    else:
        kept = min(group_variants, key=lambda x: len(x['sku']))

    # Generate numeric SKU for kept variant if needed
    if not kept['sku'].isdigit():
        new_sku = str(next_sku)
        next_sku += 1
        sql_statements.append(f"UPDATE product_variants SET sku = '{new_sku}' WHERE id = '{kept['id']}';")
        # Update our in-memory kept variant's SKU so it doesn't get picked up later as non-numeric
        kept['sku'] = new_sku

    duplicate_ids = [v['id'] for v in group_variants if v['id'] != kept['id']]
    for d_id in duplicate_ids:
        deleted_ids.add(d_id)
        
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
        sql_statements.append(f"UPDATE {table} SET {col} = '{kept['id']}' WHERE {col} IN ({dup_ids_str});")

    sql_statements.append(f"DELETE FROM product_variants WHERE id IN ({dup_ids_str});")
    processed_count += 1

# Process other non-numeric SKUs
print("Finding all other non-numeric SKUs...")
non_numeric_count = 0
for v in variants:
    if v['id'] in deleted_ids:
        continue
    if not v['sku'].isdigit():
        new_sku = str(next_sku)
        next_sku += 1
        sql_statements.append(f"UPDATE product_variants SET sku = '{new_sku}' WHERE id = '{v['id']}';")
        non_numeric_count += 1

print(f"Adding SKU updates for {non_numeric_count} remaining non-numeric SKUs.")

# Add inventory duplicates merge SQL query (using CTEs with MIN(id::text)::uuid)
sql_statements.append("""
-- Merge duplicate inventory rows
WITH inventory_sums AS (
    SELECT MIN(id::text)::uuid as keep_id, variant_id, branch_id, SUM(quantity) as total_qty
    FROM inventory
    GROUP BY variant_id, branch_id
    HAVING COUNT(*) > 1
)
UPDATE inventory i
SET quantity = s.total_qty
FROM inventory_sums s
WHERE i.id = s.keep_id;

WITH inventory_sums AS (
    SELECT MIN(id::text)::uuid as keep_id, variant_id, branch_id
    FROM inventory
    GROUP BY variant_id, branch_id
    HAVING COUNT(*) > 1
)
DELETE FROM inventory i
USING inventory_sums s
WHERE i.variant_id = s.variant_id 
  AND i.branch_id = s.branch_id 
  AND i.id != s.keep_id;
""")

sql_statements.append("COMMIT;")

# Combine all statements into a single script
sql_content = "\n".join(sql_statements)

# Write to local file
local_sql_path = "clean_duplicates.sql"
with open(local_sql_path, "w", encoding="utf-8") as f:
    f.write(sql_content)

print(f"Generated SQL file locally with {len(sql_statements)} lines.")

# Upload file via SFTP
print("Uploading SQL file to VPS...")
sftp = ssh.open_sftp()
sftp.put(local_sql_path, "/tmp/clean_duplicates.sql")
sftp.close()

# Copy to docker container and execute
print("Copying SQL file to database container...")
ssh.exec_command("docker cp /tmp/clean_duplicates.sql omcs-db:/tmp/clean_duplicates.sql")

print("Executing SQL cleanup in transaction...")
stdin, stdout, stderr = ssh.exec_command("docker exec omcs-db psql -U omcs_user -d omcs -f /tmp/clean_duplicates.sql")

out_log = stdout.read().decode('utf-8', errors='replace')
err_log = stderr.read().decode('utf-8', errors='replace')

print("=== execution output ===")
print(out_log)
if err_log.strip():
    print("=== execution errors ===")
    print(err_log)

# Clean up
print("Cleaning up temporary SQL files...")
ssh.exec_command("docker exec omcs-db rm /tmp/clean_duplicates.sql")
ssh.exec_command("rm /tmp/clean_duplicates.sql")
if os.path.exists(local_sql_path):
    os.remove(local_sql_path)

ssh.close()
print("CLEANUP COMPLETED!")
