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

print("Inventory records for Vaganza products:")
sql = """
SELECT p.name, pv.sku, i.quantity, b.name 
FROM inventory i 
JOIN product_variants pv ON pv.id = i.variant_id 
JOIN products p ON p.id = pv.product_id 
JOIN branches b ON b.id = i.branch_id 
WHERE p.name ILIKE '%Vaganza%' AND i.quantity > 0
ORDER BY p.name, b.name;
"""
print(query(sql))

ssh.close()
