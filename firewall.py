import paramiko, os, sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect('102.203.200.71', port=22, username='root', password=os.environ['VPS_PASS'], timeout=30)
def run(cmd, t=60):
    print('\n$', cmd[:170])
    _, o, e = c.exec_command(cmd, timeout=t)
    print(o.read().decode('utf-8', 'replace')[-2000:])
    er = e.read().decode('utf-8', 'replace')
    if er.strip(): print('ERR:', er[-300:])

# Check current state
run("ufw status numbered")
# Block external access to Docker ports via DOCKER-USER chain (bypasses UFW/Docker conflict)
run("""
iptables -I DOCKER-USER -i eth0 -p tcp --dport 4000 -j DROP 2>/dev/null; \
iptables -I DOCKER-USER -i eth0 -p tcp --dport 4001 -j DROP 2>/dev/null; \
iptables -I DOCKER-USER -i eth0 -p tcp --dport 4002 -j DROP 2>/dev/null; \
iptables -I DOCKER-USER -i eth0 -p tcp --dport 5433 -j DROP 2>/dev/null; \
echo "iptables DOCKER-USER rules added"
""")
# Remove useless open UFW ports (3443, 8080) - leave 2222 for remnanode
run("ufw delete allow 3443/tcp; ufw delete allow 8080/tcp; ufw status numbered")
# Make iptables rules survive reboot
run("apt-get install -y iptables-persistent netfilter-persistent 2>&1 | tail -3; iptables-save > /etc/iptables/rules.v4; echo saved")
# Verify blocked from outside (from server itself to localhost, should still work)
run("""curl -s -m 5 -o /dev/null -w 'site-443: %{http_code}\n' https://admin.omcs.com.ly; \
curl -s -m 5 -o /dev/null -w 'backend-local: %{http_code}\n' http://localhost:4000/api/auth/login -X POST -H 'Content-Type: application/json' -d '{}'""")
run("iptables -L DOCKER-USER -n --line-numbers | head -15")
c.close()
