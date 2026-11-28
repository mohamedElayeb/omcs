import paramiko, os, sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect('102.203.200.71', username='root', password=os.environ['VPS_PASS'], timeout=20)

def run(cmd):
    _, o, e = c.exec_command(cmd, timeout=60)
    out = o.read().decode('utf-8', 'replace')
    err = e.read().decode('utf-8', 'replace')
    if out.strip(): print(out)
    if err.strip(): print('ERR:', err[:300])

run("docker exec omcs-db psql -U postgres -c '\\du' 2>&1 | head -20")
run("docker exec omcs-db psql -U postgres -c '\\l' 2>&1 | head -20")
run("cat /opt/omcs/.env 2>/dev/null | grep -iE 'POSTGRES|DB_' | head -10")
run("grep -iE 'POSTGRES|DB_' /opt/omcs/docker-compose.prod.yml 2>/dev/null | head -15")
c.close()
