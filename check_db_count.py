import paramiko

HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(HOST, username=USER, password=PASS, timeout=30)

def query(sql):
    cmd = f"docker exec omcs-db psql -U omcs_user -d omcs -c \"{sql}\""
    stdin, stdout, stderr = ssh.exec_command(cmd)
    return stdout.read().decode()

print("ALL SALES IN SYSTEM:")
print(query("SELECT s.invoice_number, s.created_at, s.total, COUNT(si.id) as item_count FROM sales s LEFT JOIN sale_items si ON si.sale_id = s.id GROUP BY s.id, s.invoice_number, s.created_at, s.total ORDER BY s.created_at DESC;"))

ssh.close()
