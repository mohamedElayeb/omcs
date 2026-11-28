import paramiko

HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(HOST, username=USER, password=PASS, timeout=30)

def query(sql):
    cmd = f"docker exec omcs-db psql -U omcs_user -d omcs -t -A -c \"{sql}\""
    stdin, stdout, stderr = ssh.exec_command(cmd)
    return stdout.read().decode().strip()

print("Checking duplicate variants (same product_id, size, color):")
sql = """
SELECT product_id, size, color, COUNT(*) as count 
FROM product_variants 
GROUP BY product_id, size, color 
HAVING COUNT(*) > 1;
"""
res = query(sql)
print("Duplicates found:")
print(res)

ssh.close()
