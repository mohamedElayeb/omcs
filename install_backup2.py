import paramiko, os, sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect('102.203.200.71', port=22, username='root', password=os.environ['VPS_PASS'], timeout=30)
def run(cmd, t=120):
    print('\n$', cmd[:170])
    _, o, e = c.exec_command(cmd, timeout=t)
    print(o.read().decode('utf-8', 'replace')[-2000:])
    er = e.read().decode('utf-8', 'replace')
    if er.strip(): print('ERR:', er[-300:])

# Crontab still has append-only flag - write in-place
run("chattr -ia /var/spool/cron/crontabs/root /var/spool/cron/crontabs 2>/dev/null; lsattr /var/spool/cron/crontabs/root")
run("""grep -v 'backup-db.sh' /var/spool/cron/crontabs/root > /tmp/cron.clean; echo '0 2 * * * /opt/omcs/backup-db.sh >> /var/log/omcs-backup.err 2>&1' >> /tmp/cron.clean; cat /tmp/cron.clean > /var/spool/cron/crontabs/root; rm /tmp/cron.clean; systemctl restart cron; echo ok; crontab -l""")

# Health check script with Telegram notification
HEALTH = """#!/bin/bash
SITE="https://admin.omcs.com.ly/login"
TG_TOKEN="__TG_TOKEN__"
TG_CHAT="__TG_CHAT__"
STATUS=$(curl -s -m 15 -o /dev/null -w '%{http_code}' "$SITE")
if [ "$STATUS" != "200" ]; then
  curl -s -X POST "https://api.telegram.org/bot${TG_TOKEN}/sendMessage" \
    -d "chat_id=${TG_CHAT}" \
    -d "text=🔴 OMCS DOWN - site returned HTTP $STATUS at $(date)" > /dev/null
fi
"""
sftp = c.open_sftp()
with sftp.open('/opt/omcs/health-check.sh', 'w') as f:
    f.write(HEALTH)
sftp.close()
run("chmod 700 /opt/omcs/health-check.sh; head -6 /opt/omcs/health-check.sh")
run("crontab -l; df -h / | tail -1; ls -lh /opt/omcs/backups/")
c.close()
