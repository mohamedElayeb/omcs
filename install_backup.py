import paramiko, os, sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect('102.203.200.71', port=22, username='root', password=os.environ['VPS_PASS'], timeout=30)
SCRIPT = r'''#!/bin/bash
# Daily OMCS database backup. Only ever deletes its own backups older than 14 days.
set -euo pipefail
DIR=/opt/omcs/backups
mkdir -p "$DIR"; chmod 700 "$DIR"
F="$DIR/omcs-$(date +%Y%m%d-%H%M).sql.gz"
docker exec omcs-db pg_dump -U omcs_user -d omcs | gzip > "$F.tmp"
[ -s "$F.tmp" ] && mv "$F.tmp" "$F" || { rm -f "$F.tmp"; echo "backup failed" >&2; exit 1; }
find "$DIR" -name 'omcs-*.sql.gz' -mtime +14 -delete
echo "$(date) backup ok: $F ($(du -h "$F" | cut -f1))" >> /var/log/omcs-backup.log
'''
sftp = c.open_sftp()
with sftp.open('/opt/omcs/backup-db.sh', 'w') as f: f.write(SCRIPT)
sftp.close()
def run(cmd, t=180):
    print('\n$', cmd[:170])
    _, o, e = c.exec_command(cmd, timeout=t)
    print(o.read().decode('utf-8', 'replace')[-1500:])
    er = e.read().decode('utf-8', 'replace')
    if er.strip(): print('ERR:', er[-300:])
run("chmod 700 /opt/omcs/backup-db.sh && /opt/omcs/backup-db.sh && ls -la /opt/omcs/backups && tail -1 /var/log/omcs-backup.log")
run("zcat $(ls -t /opt/omcs/backups/*.sql.gz | head -1) | grep -c 'CREATE TABLE'")
run("(crontab -l | grep -v backup-db.sh; echo '0 2 * * * /opt/omcs/backup-db.sh >> /var/log/omcs-backup.err 2>&1') | crontab - && crontab -l")
c.close()
