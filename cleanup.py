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

Q = "/root/quarantine-20261128"
# 1. keep evidence (not deleted, just moved aside)
run(f"mkdir -p {Q} && chmod 700 {Q} && crontab -l > {Q}/crontab.orig; cp -a /usr/local/bin/rsync-update.sh /etc/systemd/system/kworker.service /etc/systemd/system/kworkerd-sync.* /root/.ssh/authorized_keys {Q}/ 2>&1; cat /etc/systemd/system/kworkerd-sync.service; ls {Q}")
# 2. crontab: drop only the malicious lines
run("crontab -l | grep -vE 'rsync-update|xmrig|SYS_CHECK_TASK|kworker' > /tmp/cron.clean; crontab /tmp/cron.clean; rm /tmp/cron.clean; echo '--- new crontab:'; crontab -l")
# 3. services/timers
run("systemctl disable --now kworker.service kworkerd-sync.timer kworkerd-sync.service 2>&1; rm -f /etc/systemd/system/kworker.service /etc/systemd/system/kworkerd-sync.service /etc/systemd/system/kworkerd-sync.timer; systemctl daemon-reload; systemctl reset-failed; echo done")
# 4. kill leftover miner processes (anything running from the malware paths)
run("for p in /proc/[0-9]*; do e=$(readlink $p/exe 2>/dev/null); case \"$e\" in /root/.xmrig/*|/var/tmp/.sys-*|*rsync-update*) echo kill ${p#/proc/} $e; kill -9 ${p#/proc/};; esac; done; pkill -9 -f rsync-update.sh; echo killed")
# 5. files
run("chattr -i -R /root/.xmrig /var/tmp/.sys-* /usr/local/bin/rsync-update.sh /root/.ssh/authorized_keys 2>&1; rm -rf /root/.xmrig /var/tmp/.sys-* /usr/local/bin/rsync-update.sh /tmp/.sck_kworker.lk /tmp/rsync-update.sh.lock; ls -la /usr/local/bin /var/tmp | head -20")
# 6. SSH backdoor keys (script re-wrote them from a remote URL) -> emptied, copy kept in quarantine
run("test -f /root/.ssh/authorized_keys && : > /root/.ssh/authorized_keys; wc -c /root/.ssh/authorized_keys")
# 7. unknown accounts: lock, remove sudo (reversible)
run("for u in alienx jack; do usermod -L -s /usr/sbin/nologin -e 1 $u; done; gpasswd -d alienx sudo; rm -f /home/alienx/.ssh/authorized_keys; grep -E '^(alienx|jack)' /etc/passwd; chage -l alienx | head -2")
# 8. verify
run("sleep 5; systemctl list-unit-files | grep -iE 'kworker|miner'; systemctl list-timers --all --no-pager | grep -i kworker; pgrep -af 'xmrig|rsync-update' | grep -v pgrep; crontab -l; free -m | head -2; uptime")
run("""curl -s -m 10 -o /dev/null -w 'site %{http_code} %{time_total}s\\n' https://admin.omcs.com.ly/login; docker ps --format '{{.Names}} {{.Status}}'""")
c.close()
