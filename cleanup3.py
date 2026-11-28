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
run("chattr -ia /var/spool/cron/crontabs/root; crontab -l | grep -vE 'rsync-update|xmrig|SYS_CHECK_TASK|kworker' | sed '/^$/d' > /tmp/cron.clean; crontab /tmp/cron.clean && rm /tmp/cron.clean; echo '--- crontab now:'; crontab -l; lsattr /var/spool/cron/crontabs/root")
run("cp /usr/lib/systemd/kworkerd-sync /root/quarantine-20261128/; rm -f /usr/lib/systemd/kworkerd-sync; rm -rf /root/.xmrig /var/tmp/.sys-* /tmp/.sck_kworker.lk /tmp/rsync-update.sh.lock /usr/local/bin/rsync-update.sh; pkill -9 -f 'rsync-update|xmrig'; echo removed")
# find any other immutable/append-only files in typical persistence spots
run("lsattr -R /etc/systemd /usr/lib/systemd /etc/cron.d /etc/cron.daily /etc/rc.local /etc/profile.d /root /usr/local 2>/dev/null | grep -E '^[-a-zA-Z]{0,4}[ia]' | head -20")
run("grep -rlE 'xmrig|pastefy|kworkerd|hashvault' /etc /usr/local /usr/lib/systemd /root /opt /var/spool /home --exclude-dir=quarantine-20261128 -s 2>/dev/null | head -10")
run("sleep 6; pgrep -af 'xmrig|rsync-update|\\.xmrig' | grep -v pgrep; systemctl list-timers --all --no-pager | grep -ci kworker; ls /root/.xmrig /usr/local/bin 2>&1; free -m | head -2")
c.close()
