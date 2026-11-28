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

print("--- DELETING ACTIVE SESSION ---")
# Delete child items first
print(query("DELETE FROM audit_items WHERE session_id = '54330f1f-1f07-48a3-842b-a0b0edacec48';"))
# Delete the session itself
print(query("DELETE FROM audit_sessions WHERE id = '54330f1f-1f07-48a3-842b-a0b0edacec48';"))

print("\n--- REMAINING SESSIONS ---")
print(query("SELECT id, name, status, created_at FROM audit_sessions;"))

ssh.close()
