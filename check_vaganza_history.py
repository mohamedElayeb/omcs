import paramiko
import sys

sys.stdout.reconfigure(encoding='utf-8')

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

print("=== Product details ===")
print(run_sql("SELECT * FROM products WHERE id = '31d25a09-8bc2-4332-ab5c-f71c171a83dd';"))

print("\n=== Variants of this product ===")
print(run_sql("SELECT * FROM product_variants WHERE product_id = '31d25a09-8bc2-4332-ab5c-f71c171a83dd';"))

print("\n=== Inventory details ===")
print(run_sql("""
SELECT i.id, v.sku, v.size, i.quantity, i.cost_lyd_at_purchase, b.name_en 
FROM inventory i 
JOIN product_variants v ON i.variant_id = v.id
JOIN branches b ON i.branch_id = b.id 
WHERE v.product_id = '31d25a09-8bc2-4332-ab5c-f71c171a83dd';
"""))

print("\n=== Audit items related to this product ===")
print(run_sql("""
SELECT ai.id, ai.expected_qty, ai.counted_qty, ai.difference, s.status, b.name_en
FROM audit_items ai
JOIN audit_sessions s ON ai.session_id = s.id
JOIN branches b ON s.branch_id = b.id
WHERE ai.variant_id IN (SELECT id FROM product_variants WHERE product_id = '31d25a09-8bc2-4332-ab5c-f71c171a83dd');
"""))

print("\n=== Stock movements for this product ===")
print(run_sql("""
SELECT sm.id, sm.quantity, sm.type, sm.reason, sm.created_at, b.name_en
FROM stock_movements sm
JOIN branches b ON sm.branch_id = b.id
WHERE sm.variant_id IN (SELECT id FROM product_variants WHERE product_id = '31d25a09-8bc2-4332-ab5c-f71c171a83dd');
"""))

sftp.close()
ssh.close()
