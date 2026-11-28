"""Deploy quantity pill fixes for Transfers, Returns, Inventory, Audits, POS, and Exchange Rate pages"""
import paramiko
import sys
import time

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect("102.203.200.71", username="root", password="Omcs@2025Secure!", timeout=30, banner_timeout=30)
sftp = ssh.open_sftp()

files = [
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\transfers\page.tsx',
     '/opt/omcs/frontend/src/app/transfers/page.tsx'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\returns\page.tsx',
     '/opt/omcs/frontend/src/app/returns/page.tsx'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\inventory\page.tsx',
     '/opt/omcs/frontend/src/app/inventory/page.tsx'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\audits\page.tsx',
     '/opt/omcs/frontend/src/app/audits/page.tsx'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\pos\page.tsx',
     '/opt/omcs/frontend/src/app/pos/page.tsx'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\exchange-rate\page.tsx',
     '/opt/omcs/frontend/src/app/exchange-rate/page.tsx'),
]

for local, remote in files:
    with open(local, 'r', encoding='utf-8') as f:
        content = f.read()
    with sftp.file(remote, 'w') as f:
        f.write(content)
    print(f"[OK] {remote.split('/')[-1]}")
sftp.close()

print("Building frontend container on VPS...")
stdin, stdout, stderr = ssh.exec_command(
    'cd /opt/omcs && docker compose -f docker-compose.prod.yml build omcs-frontend 2>&1 | tail -20', timeout=600)
stdout.channel.settimeout(600)
print(stdout.read().decode('utf-8', errors='replace'))

print("Recreating frontend container...")
stdin, stdout, stderr = ssh.exec_command(
    'cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d --force-recreate omcs-frontend 2>&1', timeout=120)
print(stdout.read().decode('utf-8', errors='replace'))
time.sleep(15)

print("Restarting Nginx proxy server...")
stdin, stdout, stderr = ssh.exec_command(
    'cd /opt/omcs && docker compose -f docker-compose.prod.yml restart omcs-nginx 2>&1', timeout=60)
print(stdout.read().decode('utf-8', errors='replace'))
time.sleep(5)

stdin, stdout, stderr = ssh.exec_command('docker ps --format "table {{.Names}}\t{{.Status}}" | grep omcs', timeout=10)
print(stdout.read().decode().strip())
ssh.close()
print("[DONE]")
