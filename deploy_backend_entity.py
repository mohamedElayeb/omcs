#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Rebuild backend with new originalPrice entity field"""
import paramiko, os, sys, time
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

host = '102.203.200.71'
password = os.environ.get('VPS_PASS', '')

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(host, username='root', password=password, timeout=30)
sftp = client.open_sftp()

# Upload updated entity
local = r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\entities\product-variant.entity.ts'
remote = '/opt/omcs/backend/src/entities/product-variant.entity.ts'
print(f'Uploading entity...')
sftp.put(local, remote)
sftp.close()

def run(cmd, timeout=300):
    print(f'\n[SSH] {cmd[:80]}')
    _, sout, serr = client.exec_command(cmd, timeout=timeout)
    out = sout.read().decode('utf-8', errors='replace')
    err = serr.read().decode('utf-8', errors='replace')
    if out.strip(): print(out[-1000:])
    if err.strip() and 'WARN' not in err: print('ERR:', err[:200])

run("cd /opt/omcs && docker compose -f docker-compose.prod.yml build omcs-backend 2>&1 | tail -6", timeout=300)
run("cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d omcs-backend", timeout=60)
time.sleep(5)
run("docker ps --format 'table {{.Names}}\t{{.Status}}'")
client.close()
print('\nBackend rebuilt!')
