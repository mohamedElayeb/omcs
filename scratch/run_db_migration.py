import paramiko
import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(HOST, username=USER, password=PASS, timeout=30, banner_timeout=30)

print("[OK] Connected to VPS via SSH")

def run_query(sql):
    cmd = f'docker exec -i omcs-db psql -U omcs_user -d omcs -c "{sql}"'
    stdin, stdout, stderr = ssh.exec_command(cmd)
    out = stdout.read().decode('utf-8', errors='replace')
    err = stderr.read().decode('utf-8', errors='replace')
    if err.strip():
        print(f"Error for query [{sql}]: {err}")
    return out

print("--- AUDIT SESSIONS CONSTRAINTS ---")
print(run_query("""
SELECT
    tc.constraint_name,
    tc.constraint_type,
    cc.check_clause
FROM
    information_schema.table_constraints tc
    JOIN information_schema.check_constraints cc
    ON tc.constraint_name = cc.constraint_name
WHERE
    tc.table_name = 'audit_sessions';
"""))

ssh.close()
