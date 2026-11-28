import paramiko
import sys

sys.stdout.reconfigure(encoding='utf-8')

HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(HOST, username=USER, password=PASS, timeout=30)
sftp = ssh.open_sftp()

def run_sql(query):
    with open('temp_query.sql', 'w', encoding='utf-8') as f:
        f.write(query)
    sftp.put('temp_query.sql', '/opt/omcs/temp_query.sql')
    cmd = "docker exec -i omcs-db psql -U omcs_user -d omcs < /opt/omcs/temp_query.sql"
    stdin, stdout, stderr = ssh.exec_command(cmd)
    out = stdout.read().decode('utf-8', errors='replace').strip()
    err = stderr.read().decode('utf-8', errors='replace').strip()
    return out, err

out, err = run_sql("SELECT id, name FROM categories;")
print(f"Categories:\n{out}\n(Error: {err})")

out, err = run_sql("SELECT column_name FROM information_schema.columns WHERE table_name = 'inventory' ORDER BY ordinal_position;")
print(f"Inventory columns:\n{out}\n(Error: {err})")

sftp.close()
ssh.close()
