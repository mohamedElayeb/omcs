#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Deploy backend + frontend updates (PIN field + POS SKU display)"""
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
    # Backend
    (f'{base}\\backend\\src\\modules\\users\\users.service.ts',
     '/opt/omcs/backend/src/modules/users/users.service.ts'),
    # Frontend
    (f'{base}\\frontend\\src\\app\\users\\page.tsx',
     '/opt/omcs/frontend/src/app/users/page.tsx'),
    (f'{base}\\frontend\\src\\app\\pos\\page.tsx',
     '/opt/omcs/frontend/src/app/pos/page.tsx'),
]

for local, remote in uploads:
    print(f'Uploading {local.split(chr(92))[-1]}...')
    sftp.put(local, remote)
sftp.close()
print('All files uploaded.\n')

# Rebuild backend
print('Rebuilding backend...')
run(client, "cd /opt/omcs && docker compose -f docker-compose.prod.yml build omcs-backend 2>&1 | tail -10", timeout=300)
run(client, "cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d omcs-backend", timeout=60)
time.sleep(5)

# Rebuild frontend
print('\nRebuilding frontend...')
run(client, "cd /opt/omcs && docker compose -f docker-compose.prod.yml build omcs-frontend 2>&1 | tail -10", timeout=300)
run(client, "cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d omcs-frontend", timeout=60)
time.sleep(5)

# Check status
run(client, "docker ps --format 'table {{.Names}}\t{{.Status}}'")

# Quick functional test - verify PIN endpoint still works
print('\nTesting PIN endpoint...')
run(client, "curl -s -X POST https://api.omcs.com.ly/auth/verify-pin -H 'Content-Type: application/json' -d '{\"branchId\":\"\",\"pin\":\"1234\"}' 2>&1")

client.close()
print('\nDeployment complete!')
