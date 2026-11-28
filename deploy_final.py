import paramiko, os, sys, time
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
B = r'C:\Users\USER\.gemini\antigravity\scratch\omcs'
c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect('102.203.200.71', username='root', password=os.environ.get('VPS_PASS') or __import__('getpass').getpass('VPS root password: '), timeout=30)
sftp = c.open_sftp()

for rel in [
    'frontend/src/app/finance/page.tsx',
]:
    local = os.path.join(B, *rel.split('/'))
    remote = '/opt/omcs/' + rel
    sftp.put(local, remote)
    print('✅ Uploaded', rel)

sftp.close()

def run(cmd, t=600):
    print('\n[SSH]', cmd[:100])
    _, o, e = c.exec_command(cmd, timeout=t)
    out = o.read().decode('utf-8', 'replace')
    err = e.read().decode('utf-8', 'replace')
    if out.strip(): print(out[-2000:])
    if err.strip(): print('ERR:', err[-300:])

print('\n🔨 Building frontend...')
run("cd /opt/omcs && docker compose -f docker-compose.prod.yml build omcs-frontend 2>&1 | grep -iE 'error|done|built|failed|Found|Cannot' | tail -20")

print('\n🚀 Restarting...')
run("cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d omcs-frontend", 60)
time.sleep(6)
run("docker compose -f /opt/omcs/docker-compose.prod.yml ps --format 'table {{.Name}}\t{{.Status}}'", 20)
run("curl -s -o /dev/null -w 'HTTP %{http_code}' http://localhost:4001/", 10)
print('\n✅ Done!')
c.close()
