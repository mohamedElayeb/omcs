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

print("TypeORM-equivalent query result:")
sql = """
SELECT pv.sku, pv.size, i.quantity, b.name 
FROM inventory i 
JOIN product_variants pv ON pv.id = i.variant_id 
JOIN products p ON p.id = pv.product_id 
JOIN branches b ON b.id = i.branch_id 
WHERE i.quantity > 0 
  AND i.branch_id = '15807df9-4a67-4a37-a320-fd3bce9d580a' 
  AND p.name = 'Armani';
"""
print(query(sql))

ssh.close()
