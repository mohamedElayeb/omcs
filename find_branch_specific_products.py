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

# Find products that have stock in Nawfaliyeen but NOT in Siyahya
sql_nawfaliyeen_only = """
SELECT p.id, p.name, SUM(i.quantity) as nawfaliyeen_qty
FROM inventory i
JOIN product_variants pv ON pv.id = i.variant_id
JOIN products p ON p.id = pv.product_id
WHERE i.branch_id = '7696fec5-f999-4a34-ad27-3e7895649d21' AND i.quantity > 0
GROUP BY p.id, p.name
EXCEPT
SELECT p.id, p.name, SUM(i.quantity) as siyahya_qty
FROM inventory i
JOIN product_variants pv ON pv.id = i.variant_id
JOIN products p ON p.id = pv.product_id
WHERE i.branch_id = '15807df9-4a67-4a37-a320-fd3bce9d580a' AND i.quantity > 0
GROUP BY p.id, p.name
LIMIT 5;
"""

print("Products in Nawfaliyeen only:")
print(query(sql_nawfaliyeen_only))

# Find products that have stock in Siyahya but NOT in Nawfaliyeen
sql_siyahya_only = """
SELECT p.id, p.name, SUM(i.quantity) as siyahya_qty
FROM inventory i
JOIN product_variants pv ON pv.id = i.variant_id
JOIN products p ON p.id = pv.product_id
WHERE i.branch_id = '15807df9-4a67-4a37-a320-fd3bce9d580a' AND i.quantity > 0
GROUP BY p.id, p.name
EXCEPT
SELECT p.id, p.name, SUM(i.quantity) as nawfaliyeen_qty
FROM inventory i
JOIN product_variants pv ON pv.id = i.variant_id
JOIN products p ON p.id = pv.product_id
WHERE i.branch_id = '7696fec5-f999-4a34-ad27-3e7895649d21' AND i.quantity > 0
GROUP BY p.id, p.name
LIMIT 5;
"""

print("\nProducts in Siyahya only:")
print(query(sql_siyahya_only))

ssh.close()
