import paramiko, os, sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
c = paramiko.SSHClient(); c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect('102.203.200.71', username='root', password=os.environ['VPS_PASS'])
sql = sys.argv[1] if len(sys.argv) > 1 else open(sys.argv[2]).read()
sftp = c.open_sftp(); f = sftp.open('/tmp/q.sql', 'w'); f.write(sql); f.close(); sftp.close()
cmd = "docker cp /tmp/q.sql omcs-db:/tmp/q.sql && docker exec omcs-db sh -c 'psql -U $POSTGRES_USER -d $POSTGRES_DB -f /tmp/q.sql'"
_, o, e = c.exec_command(cmd)
print(o.read().decode('utf-8', 'replace')); print(e.read().decode('utf-8', 'replace'))
if len(sys.argv) > 3:
    _, o, _ = c.exec_command(sys.argv[3]); print(o.read().decode('utf-8', 'replace'))
