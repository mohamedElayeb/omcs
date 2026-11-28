#!/usr/bin/env python3
"""Deploy inventory write-off + collapsible alerts (backend + frontend)"""
import paramiko, os, sys, time
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

B = r'C:\Users\USER\.gemini\antigravity\scratch\omcs'
client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect('102.203.200.71', username='root', password=os.environ.get('VPS_PASS', ''), timeout=30)
sftp = client.open_sftp()
files = [
    'backend/src/modules/inventory/inventory.service.ts',
    'backend/src/modules/inventory/inventory.controller.ts',
    'frontend/src/lib/api.ts',
    'frontend/src/app/inventory/page.tsx',
]
for f in files:
    print('Uploading', f)
    sftp.put(os.path.join(B, *f.split('/')), '/opt/omcs/' + f)
sftp.close()

def run(cmd, timeout=600):
    print(f'\n[SSH] {cmd[:90]}')
    _, so, se = client.exec_command(cmd, timeout=timeout)
    out = so.read().decode('utf-8', 'replace'); err = se.read().decode('utf-8', 'replace')
    if out.strip(): print(out[-1200:])
    if err.strip(): print('ERR:', err[-400:])

run("cd /opt/omcs && docker compose -f docker-compose.prod.yml build omcs-backend omcs-frontend 2>&1 | grep -iE 'error|built' | tail -15")
run("cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d omcs-backend omcs-frontend", 120)
time.sleep(8)
run("docker ps --format 'table {{.Names}}\t{{.Status}}'")
client.close()
print('\nDone!')
