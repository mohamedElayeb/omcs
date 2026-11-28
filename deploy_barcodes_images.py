import paramiko
import time
import os
import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(HOST, username=USER, password=PASS, timeout=30, banner_timeout=30)
sftp = ssh.open_sftp()

print("[OK] Connected to VPS via SSH & SFTP")

files = [
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\modules\inventory\inventory.service.ts',
     '/opt/omcs/backend/src/modules/inventory/inventory.service.ts'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\barcodes\page.tsx',
     '/opt/omcs/frontend/src/app/barcodes/page.tsx'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\globals.css',
     '/opt/omcs/frontend/src/app/globals.css'),
]

for local, remote in files:
    with open(local, 'r', encoding='utf-8') as f:
        content = f.read()
    with sftp.file(remote, 'w') as f:
        f.write(content)
    print(f"[OK] Uploaded {local.split(os.sep)[-1]} -> {remote}")

sftp.close()

def execute_remote(cmd, timeout=600):
    print(f"\n>> {cmd}")
    stdin, stdout, stderr = ssh.exec_command(cmd, timeout=timeout)
    out = stdout.read().decode('utf-8', errors='replace')
    err = stderr.read().decode('utf-8', errors='replace')
    print(out)
    if err.strip():
        print(f"Errors/Warnings:\n{err}")
    return out, err

print("\n--- Rebuilding Backend Docker Container on VPS ---")
execute_remote('cd /opt/omcs && docker compose -f docker-compose.prod.yml build omcs-backend')

print("\n--- Rebuilding Frontend Docker Container on VPS ---")
execute_remote('cd /opt/omcs && docker compose -f docker-compose.prod.yml build omcs-frontend')

print("\n--- Recreating and starting containers ---")
execute_remote('cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d --force-recreate omcs-backend omcs-frontend')

print("\nWaiting 15 seconds for services to settle...")
time.sleep(15)

print("\n--- Restarting Nginx proxy ---")
execute_remote('cd /opt/omcs && docker compose -f docker-compose.prod.yml restart omcs-nginx')
time.sleep(5)

print("\n--- Checking service status ---")
execute_remote('docker ps --format "table {{.Names}}\t{{.Status}}" | grep omcs')

ssh.close()
print("\n[DEPLOYMENT COMPLETE]")
