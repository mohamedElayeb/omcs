#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import paramiko, os, sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

host = '102.203.200.71'
password = os.environ.get('VPS_PASS', '')

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(host, username='root', password=password, timeout=60)

cmds = [
    "cat /opt/omcs/docker-compose.prod.yml",
    "docker ps --format 'table {{.Names}}\\t{{.Status}}'",
    "cat /opt/omcs/storefront/.env.local 2>/dev/null || cat /opt/omcs/storefront/.env 2>/dev/null || echo NO_ENV",
    "cat /opt/omcs/frontend/.env.local 2>/dev/null || cat /opt/omcs/frontend/.env 2>/dev/null || echo NO_ENV",
]

for cmd in cmds:
    stdin, stdout, stderr = client.exec_command(cmd)
    out = stdout.read().decode('utf-8', errors='replace')
    err = stderr.read().decode('utf-8', errors='replace')
    print(f'\n=== {cmd[:70]} ===')
    print(out[:3000])
    if err.strip():
        print('ERR:', err[:300])

client.close()
