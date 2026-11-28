import paramiko, os, sys, time
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect('102.203.200.71', port=22, username='root', password=os.environ['VPS_PASS'], timeout=30)
def run(cmd, t=120):
    print('\n$', cmd[:140])
    _, o, e = c.exec_command(cmd, timeout=t)
    print(o.read().decode('utf-8', 'replace')[-3000:])
    er = e.read().decode('utf-8', 'replace')
    if er.strip(): print('ERR:', er[-500:])
run("docker restart omcs-backend")
time.sleep(20)
run("docker logs --tail 15 omcs-backend 2>&1 | cut -c1-220")
for i in range(2):
    run("""curl -s -m 20 -w '\\nHTTP %{http_code} %{time_total}s\\n' -X POST http://localhost:4000/api/auth/login -H 'Content-Type: application/json' -d '{"email":"owner","password":"wrongpass1"}'""")
run("""curl -s -m 20 -o /dev/null -w 'via-domain %{http_code} %{time_total}s\\n' -X POST https://admin.omcs.com.ly/api/auth/login -H 'Content-Type: application/json' -d '{"email":"owner","password":"wrongpass1"}'""")
c.close()
