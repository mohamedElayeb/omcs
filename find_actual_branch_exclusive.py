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

# Nawfaliyeen only (no active inventory in Siyahya)
sql_nawfaliyeen_only = """
SELECT id, name FROM products WHERE id IN (
    SELECT DISTINCT pv.product_id
    FROM inventory i
    JOIN product_variants pv ON pv.id = i.variant_id
    WHERE i.branch_id = '7696fec5-f999-4a34-ad27-3e7895649d21' AND i.quantity > 0
    EXCEPT
    SELECT DISTINCT pv.product_id
    FROM inventory i
    JOIN product_variants pv ON pv.id = i.variant_id
    WHERE i.branch_id = '15807df9-4a67-4a37-a320-fd3bce9d580a' AND i.quantity > 0
) LIMIT 5;
"""

print("Products with active stock in Nawfaliyeen ONLY:")
print(query(sql_nawfaliyeen_only))

# Siyahya only (no active inventory in Nawfaliyeen)
sql_siyahya_only = """
SELECT id, name FROM products WHERE id IN (
    SELECT DISTINCT pv.product_id
    FROM inventory i
    JOIN product_variants pv ON pv.id = i.variant_id
    WHERE i.branch_id = '15807df9-4a67-4a37-a320-fd3bce9d580a' AND i.quantity > 0
    EXCEPT
    SELECT DISTINCT pv.product_id
    FROM inventory i
    JOIN product_variants pv ON pv.id = i.variant_id
    WHERE i.branch_id = '7696fec5-f999-4a34-ad27-3e7895649d21' AND i.quantity > 0
) LIMIT 5;
"""

print("\nProducts with active stock in Siyahya ONLY:")
print(query(sql_siyahya_only))

ssh.close()
