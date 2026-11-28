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

# 1. Total variants in database
tot_vars = query("SELECT COUNT(id) FROM product_variants;")
print(f"Total variants in system: {tot_vars}")

# 2. Get branches
branches_raw = query("SELECT id, name FROM branches;")
print("Branches in system:")
print(branches_raw)

# 3. For each branch, get the number of variants with quantity > 0 in inventory
branches = []
for line in branches_raw.split('\n'):
    if not line.strip(): continue
    parts = line.split('|')
    if len(parts) >= 2:
        bid = parts[0].strip()
        bname = parts[1].strip()
        
        # Count variants in inventory for this branch with quantity > 0
        inv_count = query(f"SELECT COUNT(DISTINCT variant_id) FROM inventory WHERE branch_id = '{bid}' AND quantity > 0;")
        print(f"Branch '{bname}' (ID: {bid}) active inventory count: {inv_count}")

ssh.close()
