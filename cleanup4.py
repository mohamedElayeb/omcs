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
run("lsattr -d /var/spool/cron /var/spool/cron/crontabs /var/spool; id -u; mount | grep -E ' /var| / ' | head -3")
# write the file in place (no rename), keeping only legitimate jobs
run("chattr -i /var/spool/cron/crontabs; grep -vE 'rsync-update|xmrig|SYS_CHECK_TASK|kworker' /var/spool/cron/crontabs/root | sed '/^$/d' > /tmp/cron.clean; cat /tmp/cron.clean > /var/spool/cron/crontabs/root; rm /tmp/cron.clean; systemctl restart cron; echo '--- crontab now:'; crontab -l")
run("ls -la /usr/local/bin /root/.xmrig 2>&1 | head; pgrep -af 'xmrig|rsync-update' | grep -v pgrep; echo checked")
c.close()
