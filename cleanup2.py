import paramiko, os, sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect('102.203.200.71', port=22, username='root', password=os.environ['VPS_PASS'], timeout=30)
def run(cmd, t=120):
    print('\n$', cmd[:170])
    _, o, e = c.exec_command(cmd, timeout=t)
    print(o.read().decode('utf-8', 'replace')[-2500:])
    er = e.read().decode('utf-8', 'replace')
    if er.strip(): print('ERR:', er[-300:])
run("lsattr /var/spool/cron/crontabs/root /var/spool/cron/crontabs /etc/systemd/system/kworker* /usr/lib/systemd/kworkerd* /usr/local/bin 2>&1 | head -20")
# remove immutable flags the malware set, then redo the removal
run("chattr -i /var/spool/cron/crontabs/root /var/spool/cron/crontabs /var/spool/cron /etc/systemd/system/kworker.service /etc/systemd/system/kworkerd-sync.* /usr/lib/systemd/kworkerd-sync /usr/lib/systemd/system/kworkerd* /usr/local/bin 2>&1; echo flags cleared")
run("crontab -l | grep -vE 'rsync-update|xmrig|SYS_CHECK_TASK|kworker' | sed '/^$/d' > /tmp/cron.clean; crontab /tmp/cron.clean && rm /tmp/cron.clean; echo '--- crontab now:'; crontab -l")
run("systemctl stop kworkerd-sync.timer kworker.service 2>&1; rm -f /etc/systemd/system/kworker.service /etc/systemd/system/kworkerd-sync.service /etc/systemd/system/kworkerd-sync.timer; systemctl daemon-reload; echo units removed")
run("ls -la /usr/lib/systemd/kworkerd-sync /usr/lib/systemd/system/kworkerd* /etc/systemd/system/*kworker* 2>&1; file /usr/lib/systemd/kworkerd-sync 2>&1; head -c 600 /usr/lib/systemd/kworkerd-sync 2>&1")
c.close()
