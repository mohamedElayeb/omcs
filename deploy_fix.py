"""Deploy low stock fix"""
import paramiko, time, sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect("102.203.200.71", username="root", password="Omcs@2025Secure!", timeout=30, banner_timeout=30)
sftp = ssh.open_sftp()

files = [
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\modules\dashboard\dashboard.service.ts',
     '/opt/omcs/backend/src/modules/dashboard/dashboard.service.ts'),
]

for local, remote in files:
    with open(local, 'r', encoding='utf-8') as f:
        content = f.read()
    with sftp.file(remote, 'w') as f:
        f.write(content)
    print(f"[OK] {remote.split('/')[-1]}")
sftp.close()

print("Building backend...")
si, so, se = ssh.exec_command(
    'cd /opt/omcs && docker compose -f docker-compose.prod.yml build --no-cache omcs-backend 2>&1 | tail -3', timeout=600)
so.channel.settimeout(600)
print(so.read().decode('utf-8', errors='replace'))

print("Restarting...")
si, so, se = ssh.exec_command(
    'cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d --force-recreate omcs-backend 2>&1', timeout=120)
print(so.read().decode('utf-8', errors='replace'))
time.sleep(10)
si, so, se = ssh.exec_command('docker ps --format "table {{.Names}}\t{{.Status}}" | grep omcs', timeout=10)
print(so.read().decode().strip())
ssh.close()
print("[DONE]")
