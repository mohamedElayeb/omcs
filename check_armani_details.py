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
    cmd = f"docker exec omcs-db psql -U omcs_user -d omcs -c \"{sql}\""
    stdin, stdout, stderr = ssh.exec_command(cmd)
    return stdout.read().decode('utf-8', errors='replace').strip()

print("Details for variants 3075, 3008, 1431, 1416, 1331:")
sql = """
SELECT pv.sku, pv.size, pv.color, p.id as product_id, p.name as product_name
FROM product_variants pv
JOIN products p ON p.id = pv.product_id
WHERE pv.sku IN ('3075', '3008', '1431', '1416', '1331');
"""
print(query(sql))

# Now let's list all variants for this product
product_id = 'db7a2b1a-e667-467d-b713-2060c40298c4' # Let's assume it's one of them, but let's query first
# Wait, let's just query all variants of the product found above
sql_all_vars = """
SELECT pv.id, pv.sku, pv.size, pv.color
FROM product_variants pv
WHERE pv.product_id = (
    SELECT product_id FROM product_variants WHERE sku = '3075' LIMIT 1
);
"""
print("All variants for this product in DB:")
print(query(sql_all_vars))

# Let's see the inventory for all variants of this product in each branch
sql_inv = """
SELECT pv.sku, pv.size, i.quantity, b.name 
FROM inventory i 
JOIN product_variants pv ON pv.id = i.variant_id 
JOIN branches b ON b.id = i.branch_id 
WHERE pv.product_id = (
    SELECT product_id FROM product_variants WHERE sku = '3075' LIMIT 1
)
ORDER BY b.name, pv.sku;
"""
print("Inventory records for ALL variants of this product:")
print(query(sql_inv))

ssh.close()
