import paramiko
import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(HOST, username=USER, password=PASS, timeout=30)

def query(sql):
    cmd = f"docker exec omcs-db psql -U omcs_user -d omcs -t -A -c \"{sql}\""
    stdin, stdout, stderr = ssh.exec_command(cmd)
    return stdout.read().decode('utf-8', errors='replace').strip()

siyahya_id = '15807df9-4a67-4a37-a320-fd3bce9d580a'
nawfaliyeen_id = '7696fec5-f999-4a34-ad27-3e7895649d21'

# Query products returned for Siyahya (active inventory > 0)
siyahya_products = query(f"""
SELECT DISTINCT p.name 
FROM inventory i 
JOIN product_variants pv ON pv.id = i.variant_id 
JOIN products p ON p.id = pv.product_id 
WHERE i.quantity > 0 AND i.branch_id = '{siyahya_id}'
ORDER BY p.name;
""")

# Query products returned for Nawfaliyeen (active inventory > 0)
nawfaliyeen_products = query(f"""
SELECT DISTINCT p.name 
FROM inventory i 
JOIN product_variants pv ON pv.id = i.variant_id 
JOIN products p ON p.id = pv.product_id 
WHERE i.quantity > 0 AND i.branch_id = '{nawfaliyeen_id}'
ORDER BY p.name;
""")

siyahya_set = set(siyahya_products.split('\n'))
nawfaliyeen_set = set(nawfaliyeen_products.split('\n'))

print(f"Number of distinct products with stock > 0 in Siyahya: {len(siyahya_set)}")
print(f"Number of distinct products with stock > 0 in Nawfaliyeen: {len(nawfaliyeen_set)}")

# Intersection (products with stock in both branches)
both = siyahya_set.intersection(nawfaliyeen_set)
print(f"Number of products in both branches: {len(both)}")

# Siyahya only
siyahya_only = siyahya_set - nawfaliyeen_set
print(f"Number of products in Siyahya only: {len(siyahya_only)}")
print("Sample Siyahya-only products (first 5):")
print(list(siyahya_only)[:5])

# Nawfaliyeen only
nawfaliyeen_only = nawfaliyeen_set - siyahya_set
print(f"Number of products in Nawfaliyeen only: {len(nawfaliyeen_only)}")
print("Sample Nawfaliyeen-only products (first 5):")
print(list(nawfaliyeen_only)[:5])

# Let's test a Siyahya-only product's variants and inventory in both branches to be 100% sure
test_p = list(siyahya_only)[0] if siyahya_only else None
if test_p:
    print(f"\nTesting inventory for '{test_p}' across branches:")
    sql_test = f"""
    SELECT pv.sku, i.quantity, b.name 
    FROM inventory i 
    JOIN product_variants pv ON pv.id = i.variant_id 
    JOIN products p ON p.id = pv.product_id 
    JOIN branches b ON b.id = i.branch_id 
    WHERE p.name = '{test_p.replace("'", "''")}';
    """
    print(query(sql_test))

ssh.close()
