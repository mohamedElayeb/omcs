import paramiko, os, sys, time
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
run("cp /usr/local/bin/rsync-update.sh /root/quarantine-20261128/rsync-update.sh.redownloaded 2>/dev/null; rm -f /usr/local/bin/rsync-update.sh /tmp/rsync-update.sh.lock; pkill -9 -f rsync-update; : > /root/.ssh/authorized_keys; wc -c /root/.ssh/authorized_keys; crontab -l | grep -c -E 'pastefy|rsync|xmrig'")
time.sleep(330)  # wait through a full 5-minute cron cycle
run("ls -la /usr/local/bin; wc -c /root/.ssh/authorized_keys; crontab -l; pgrep -af 'xmrig|rsync-update' | grep -v pgrep; ls /root/.xmrig 2>&1; systemctl list-unit-files | grep -ciE 'kworker'")
run("free -m | head -2; uptime; curl -s -m 10 -o /dev/null -w 'site %{http_code} %{time_total}s\\n' https://admin.omcs.com.ly/login")
c.close()
