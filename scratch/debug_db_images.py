import paramiko

HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(HOST, username=USER, password=PASS, timeout=30)

def execute(cmd):
    print(f"\n>> {cmd}")
    stdin, stdout, stderr = ssh.exec_command(cmd)
    out = stdout.read().decode('utf-8', errors='replace')
    err = stderr.read().decode('utf-8', errors='replace')
    if out.strip():
        print(f"STDOUT:\n{out}")
    if err.strip():
        print(f"STDERR:\n{err}")

# Let's verify DB connection and get image paths
execute('docker exec -i omcs-db psql -U omcs_user -d omcs -c "SELECT count(*) FROM products;"')
execute('docker exec -i omcs-db psql -U omcs_user -d omcs -c "SELECT name, \\"imageUrl\\" FROM products WHERE \\"imageUrl\\" IS NOT NULL LIMIT 10;"')
execute('docker exec -i omcs-db psql -U omcs_user -d omcs -c "SELECT * FROM product_images LIMIT 10;"')

ssh.close()
