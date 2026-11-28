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

files = [
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\nginx\nginx.conf',
     '/opt/omcs/nginx/nginx.conf'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\docker-compose.prod.yml',
     '/opt/omcs/docker-compose.prod.yml')
]

for local, remote in files:
    with open(local, 'r', encoding='utf-8') as f:
        content = f.read()
    with sftp.file(remote, 'w') as f:
        f.write(content)
    print(f"[OK] Uploaded {local.split(os.sep)[-1]} -> {remote}")

sftp.close()

def execute_remote(cmd):
    print(f"\n>> {cmd}")
    stdin, stdout, stderr = ssh.exec_command(cmd)
    out = stdout.read().decode('utf-8', errors='replace')
    err = stderr.read().decode('utf-8', errors='replace')
    if out.strip():
        print(f"STDOUT:\n{out}")
    if err.strip():
        print(f"STDERR:\n{err}")

# Recreate and restart Nginx with the new volume mount
execute_remote('cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d --force-recreate omcs-nginx')

# Wait 5 seconds and check status
import time
time.sleep(5)
execute_remote('docker ps --format "table {{.Names}}\t{{.Status}}" | grep omcs')

ssh.close()
print("\n[DEPLOYMENT COMPLETE]")
