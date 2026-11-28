#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Deploy backend + frontend bulk discount feature"""
import paramiko, os, sys, time

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

host = '102.203.200.71'
password = os.environ.get('VPS_PASS', '')

def run(client, cmd, timeout=300):
    print(f'\n[SSH] {cmd[:100]}')
    stdin, stdout, stderr = client.exec_command(cmd, timeout=timeout)
    stdout.channel.settimeout(timeout)
    out = stdout.read().decode('utf-8', errors='replace')
    err = stderr.read().decode('utf-8', errors='replace')
    if out.strip(): print(out[:2000])
    if err.strip(): print('STDERR:', err[:500])
    return out, err

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(host, username='root', password=password, timeout=30)
sftp = client.open_sftp()

base = r'C:\Users\USER\.gemini\antigravity\scratch\omcs'
uploads = [
    (f'{base}\\backend\\src\\modules\\products\\products.service.ts',
     '/opt/omcs/backend/src/modules/products/products.service.ts'),
    (f'{base}\\backend\\src\\modules\\products\\products.controller.ts',
     '/opt/omcs/backend/src/modules/products/products.controller.ts'),
    (f'{base}\\frontend\\src\\app\\products\\page.tsx',
     '/opt/omcs/frontend/src/app/products/page.tsx'),
]

for local, remote in uploads:
    name = local.split('\\')[-1]
    print(f'Uploading {name}...')
    sftp.put(local, remote)
sftp.close()
print('All files uploaded.\n')

# Backend rebuild
print('=== Rebuilding backend ===')
run(client, "cd /opt/omcs && docker compose -f docker-compose.prod.yml build omcs-backend 2>&1 | tail -8", timeout=300)
run(client, "cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d omcs-backend", timeout=60)
time.sleep(5)

# Frontend rebuild
print('\n=== Rebuilding frontend ===')
run(client, "cd /opt/omcs && docker compose -f docker-compose.prod.yml build omcs-frontend 2>&1 | tail -8", timeout=300)
run(client, "cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d omcs-frontend", timeout=60)
time.sleep(5)

# Status
run(client, "docker ps --format 'table {{.Names}}\t{{.Status}}'")

client.close()
print('\nDeployment complete!')
