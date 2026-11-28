#!/usr/bin/env python3
"""Deploy fixed finance page + api.ts then rebuild frontend."""
import paramiko, os, sys, time
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

B = r'C:\Users\USER\.gemini\antigravity\scratch\omcs'
client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect('102.203.200.71', username='root', password=os.environ['VPS_PASS'], timeout=30)
sftp = client.open_sftp()

def upload(rel):
    local = os.path.join(B, *rel.split('/'))
    remote = '/opt/omcs/' + rel
    print('⬆', rel)
    sftp.put(local, remote)

upload('frontend/src/lib/api.ts')
upload('frontend/src/app/finance/page.tsx')
sftp.close()
print('✅ Uploaded\n')

def run(cmd, timeout=600):
    print(f'[SSH] {cmd[:90]}')
    _, o, e = client.exec_command(cmd, timeout=timeout)
    out = o.read().decode('utf-8', 'replace')
    err = e.read().decode('utf-8', 'replace')
    if out.strip(): print(out[-2000:])
    if err.strip(): print('ERR:', err[-300:])

print('🔨 Building frontend...')
run("cd /opt/omcs && docker compose -f docker-compose.prod.yml build omcs-frontend 2>&1 | grep -iE 'error|done|built|failed|Found|apiFetch' | tail -20", 600)

print('\n🚀 Restarting...')
run("cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d omcs-frontend", 60)

time.sleep(6)
run("cd /opt/omcs && docker compose -f docker-compose.prod.yml ps --format 'table {{.Name}}\t{{.Status}}'", 20)
run("curl -s -o /dev/null -w '%{http_code}' http://localhost:4001/ 2>/dev/null", 10)

print('\n✅ Done!')
client.close()
