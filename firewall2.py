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

# Check if iptables-persistent already installed
run("dpkg -l iptables-persistent 2>/dev/null | tail -1")
# Save iptables rules to persist on reboot
run("mkdir -p /etc/iptables && iptables-save > /etc/iptables/rules.v4 && echo 'iptables saved'")
# Add restore on reboot via cron if not already there
run("grep -q 'iptables-restore' /var/spool/cron/crontabs/root 2>/dev/null || { echo '@reboot iptables-restore < /etc/iptables/rules.v4' >> /var/spool/cron/crontabs/root; echo 'reboot rule added'; }")
# Check what 8000 and 8003 are (might be remnanode)
run("ss -ltnp | grep -E ':8000|:8003|:4000|:4001|:4002|:5433'")
run("docker ps --format '{{.Names}} {{.Ports}}' | grep -E '8000|8003'")
# Verify site still works
run("curl -s -m 10 -o /dev/null -w 'site: %{http_code} %{time_total}s\n' https://admin.omcs.com.ly")
run("iptables -L DOCKER-USER -n --line-numbers | head -10")
c.close()
