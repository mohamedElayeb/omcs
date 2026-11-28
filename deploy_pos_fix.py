#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Deploy updated frontend to VPS (with SKU display in POS variant picker)"""
import paramiko, os, sys, subprocess, time
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

host = '102.203.200.71'
password = os.environ.get('VPS_PASS', '')

LOCAL_FRONTEND = r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend'

def run_remote(client, cmd, timeout=120):
    print(f'\n[SSH] {cmd[:100]}')
    stdin, stdout, stderr = client.exec_command(cmd, timeout=timeout)
    stdout.channel.settimeout(timeout)
    out = stdout.read().decode('utf-8', errors='replace')
    err = stderr.read().decode('utf-8', errors='replace')
    if out.strip(): print(out[:1500])
    if err.strip(): print('STDERR:', err[:300])
    return out, err

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(host, username='root', password=password, timeout=30)
sftp = client.open_sftp()

# Upload the modified POS page
local_file = r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\pos\page.tsx'
remote_file = '/opt/omcs/frontend/src/app/pos/page.tsx'
print(f'Uploading {local_file} → {remote_file}')
sftp.put(local_file, remote_file)
print('Upload done.')
sftp.close()

# Rebuild frontend container
print('\nRebuilding frontend container...')
run_remote(client, "cd /opt/omcs && docker compose -f docker-compose.prod.yml build omcs-frontend 2>&1 | tail -20", timeout=300)
run_remote(client, "cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d omcs-frontend", timeout=60)
time.sleep(5)
run_remote(client, "docker ps --format 'table {{.Names}}\t{{.Status}}'")

client.close()
print('\nDone! Frontend redeployed.')
