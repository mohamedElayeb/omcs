import paramiko
import os

HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(HOST, username=USER, password=PASS, timeout=30)
sftp = ssh.open_sftp()

print("[OK] Connected to VPS")

# 1. List files in uploads folder
print("\n--- Listing uploads directory on VPS ---")
try:
    files = sftp.listdir('/opt/omcs/backend/uploads')
    print(f"Total files in uploads: {len(files)}")
    print("Sample files:")
    for f in files[:15]:
        print(f" - {f}")
except Exception as e:
    print(f"Error listing uploads: {e}")

# 2. Get database product image paths
print("\n--- Fetching product image paths from DB ---")
db_cmd = 'docker exec -i omcs-db psql -U omcs_user -d omcs -c "SELECT id, name, \\"imageUrl\\" FROM products LIMIT 15;"'
stdin, stdout, stderr = ssh.exec_command(db_cmd)
out = stdout.read().decode('utf-8', errors='replace')
print(out)

# 3. Check specific product images (e.g. Boss black vs others)
print("\n--- Check Boss black image vs others ---")
query_cmd = 'docker exec -i omcs-db psql -U omcs_user -d omcs -c "SELECT name, \\"imageUrl\\" FROM products WHERE \\"imageUrl\\" IS NOT NULL LIMIT 20;"'
stdin, stdout, stderr = ssh.exec_command(query_cmd)
out2 = stdout.read().decode('utf-8', errors='replace')
print(out2)

sftp.close()
ssh.close()
