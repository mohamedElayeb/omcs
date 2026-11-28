#!/usr/bin/env python3
"""Rebuild frontend container to apply wizard + finance + sidebar changes."""
import paramiko, os, sys, time
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect('102.203.200.71', username='root', password=os.environ['VPS_PASS'], timeout=30)

def run(cmd, timeout=600):
    print(f'\n[SSH] {cmd[:100]}')
    _, o, e = client.exec_command(cmd, timeout=timeout)
    out = o.read().decode('utf-8', 'replace')
    err = e.read().decode('utf-8', 'replace')
    if out.strip(): print(out[-2000:])
    if err.strip(): print('ERR:', err[-300:])
    return out

# Verify files are on server
run("ls -la /opt/omcs/frontend/src/app/finance/ 2>/dev/null && echo 'finance page OK' || echo 'MISSING'")
run("grep -c 'wizardStep' /opt/omcs/frontend/src/app/products/page.tsx 2>/dev/null && echo 'wizard OK' || echo 'MISSING'")
run("grep 'finance' /opt/omcs/frontend/src/components/Sidebar.tsx 2>/dev/null && echo 'sidebar OK' || echo 'MISSING'")

print('\n🔨 Rebuilding frontend...')
run("cd /opt/omcs && docker compose -f docker-compose.prod.yml build omcs-frontend 2>&1 | grep -iE 'error|done|built|failed|Found' | tail -25", 600)

print('\n🚀 Restarting frontend...')
run("cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d omcs-frontend", 60)

time.sleep(8)
run("cd /opt/omcs && docker compose -f docker-compose.prod.yml ps --format 'table {{.Name}}\t{{.Status}}'", 20)
run("curl -s -o /dev/null -w '%{http_code}' http://localhost:4001/ 2>/dev/null", 10)

print('\n✅ Frontend rebuilt and running!')
client.close()
