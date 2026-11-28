#!/usr/bin/env python3
"""Deploy POS page fix"""
import paramiko, os, sys, time
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

host = '102.203.200.71'
password = os.environ.get('VPS_PASS', '')
client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(host, username='root', password=password, timeout=30)
sftp = client.open_sftp()

files = [
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\pos\page.tsx',
     '/opt/omcs/frontend/src/app/pos/page.tsx'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\products\page.tsx',
     '/opt/omcs/frontend/src/app/products/page.tsx'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\globals.css', '/opt/omcs/frontend/src/app/globals.css'),
]
for local, remote in files:
    print(f'Uploading {local.split(chr(92))[-1]}...')
    sftp.put(local, remote)
sftp.close()

def run(cmd, timeout=360):
    print(f'\n[SSH] {cmd[:80]}')
    _, sout, serr = client.exec_command(cmd, timeout=timeout)
    out = sout.read().decode('utf-8', errors='replace')
    err = serr.read().decode('utf-8', errors='replace')
    if out.strip(): print(out[-600:])
    if err.strip() and 'WARN' not in err and 'warn' not in err:
        print('ERR:', err[:200])

run("cd /opt/omcs && docker compose -f docker-compose.prod.yml build omcs-frontend 2>&1 | tail -5", timeout=360)
run("cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d omcs-frontend", timeout=60)
time.sleep(5)
run("docker ps --format 'table {{.Names}}\t{{.Status}}'")
client.close()
print('\nDone!')

