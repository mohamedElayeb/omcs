import paramiko, os, sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect('102.203.200.71', port=22, username='root', password=os.environ['VPS_PASS'], timeout=30)
def run(cmd, t=120):
    print('\n$', cmd[:170])
    _, o, e = c.exec_command(cmd, timeout=t)
    print(o.read().decode('utf-8', 'replace')[-3000:])
    er = e.read().decode('utf-8', 'replace')
    if er.strip(): print('ERR:', er[-300:])

run("cd /opt/omcs && git pull origin main 2>&1 | tail -5")
run("cd /opt/omcs && docker compose build --no-cache frontend 2>&1 | tail -10")
run("cd /opt/omcs && docker compose up -d frontend && sleep 3 && docker compose ps frontend")
c.close()
