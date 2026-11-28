import paramiko
import sys

# Ensure stdout handles unicode
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(HOST, username=USER, password=PASS, timeout=30)

print("--- FRONTEND LOGS (last 100 lines) ---")
stdin, stdout, stderr = ssh.exec_command("docker logs --tail 100 omcs-frontend")
print(stdout.read().decode('utf-8', errors='replace'))
print(stderr.read().decode('utf-8', errors='replace'))

print("--- BACKEND LOGS (last 100 lines) ---")
stdin, stdout, stderr = ssh.exec_command("docker logs --tail 100 omcs-backend")
print(stdout.read().decode('utf-8', errors='replace'))
print(stderr.read().decode('utf-8', errors='replace'))

ssh.close()
