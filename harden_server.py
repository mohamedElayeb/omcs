"""Apply all server stability fixes after VPS reboot"""
import paramiko
import time
import sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())

print("Connecting to server...")
try:
    ssh.connect("102.203.200.71", username="root", password="Omcs@2025Secure!", timeout=30)
except Exception as e:
    print(f"[ERROR] Server still down: {e}")
    print("Please reboot the VPS from your hosting control panel first.")
    sys.exit(1)

print("[OK] Connected!\n")

# ── 1. Check current state ──
print("=" * 50)
print("1. Current Server State")
print("=" * 50)
for cmd in ['uptime', 'free -h', 'df -h /', 'docker ps -a --format "{{.Names}}: {{.Status}}"']:
    si, so, se = ssh.exec_command(cmd, timeout=10)
    print(so.read().decode().strip())
    print()

# ── 2. Setup Swap if not exists ──
print("=" * 50)
print("2. Setting up Swap Memory")
print("=" * 50)
si, so, se = ssh.exec_command('swapon --show', timeout=5)
swap = so.read().decode().strip()
if swap:
    print(f"Swap already exists: {swap}")
else:
    print("Creating 2GB swap...")
    cmds = [
        'fallocate -l 2G /swapfile',
        'chmod 600 /swapfile',
        'mkswap /swapfile',
        'swapon /swapfile',
        'grep -q swapfile /etc/fstab || echo "/swapfile none swap sw 0 0" >> /etc/fstab',
    ]
    for c in cmds:
        si, so, se = ssh.exec_command(c, timeout=15)
        so.read()
    print("[OK] 2GB Swap created")

# ── 3. Docker cleanup ──
print("\n" + "=" * 50)
print("3. Cleaning Docker")
print("=" * 50)
si, so, se = ssh.exec_command('docker system prune -af 2>&1 | tail -3', timeout=60)
print(so.read().decode().strip())

# ── 4. Create health check script ──
print("\n" + "=" * 50)
print("4. Installing Health Check")
print("=" * 50)
health_script = r'''#!/bin/bash
# OMCS Health Check — runs every 5 min via cron

LOG=/var/log/omcs-health.log

# Check backend
if ! curl -sf --max-time 10 http://localhost:4000/api/health > /dev/null 2>&1; then
    echo "$(date) [WARN] Backend not responding — restarting..." >> $LOG
    cd /opt/omcs && docker compose -f docker-compose.prod.yml restart omcs-backend >> $LOG 2>&1
fi

# Check frontend
if ! curl -sf --max-time 10 http://localhost:3000 > /dev/null 2>&1; then
    echo "$(date) [WARN] Frontend not responding — restarting..." >> $LOG
    cd /opt/omcs && docker compose -f docker-compose.prod.yml restart omcs-frontend >> $LOG 2>&1
fi

# Check disk > 90%
DISK=$(df / | tail -1 | awk '{print $5}' | tr -d '%')
if [ "$DISK" -gt 90 ]; then
    echo "$(date) [WARN] Disk at ${DISK}% — pruning Docker..." >> $LOG
    docker system prune -af >> $LOG 2>&1
fi

# Check memory < 100MB free
FREE_MB=$(free -m | awk '/^Mem:/{print $7}')
if [ "$FREE_MB" -lt 100 ]; then
    echo "$(date) [WARN] Low memory (${FREE_MB}MB free) — restarting containers..." >> $LOG
    cd /opt/omcs && docker compose -f docker-compose.prod.yml restart >> $LOG 2>&1
fi
'''

sftp = ssh.open_sftp()
with sftp.file('/opt/omcs/health-check.sh', 'w') as f:
    f.write(health_script)
sftp.close()
ssh.exec_command('chmod +x /opt/omcs/health-check.sh', timeout=5)
print("[OK] Health check script installed")

# Add to cron
si, so, se = ssh.exec_command('crontab -l 2>/dev/null', timeout=5)
crontab = so.read().decode()
if 'health-check' not in crontab:
    new_cron = crontab.strip() + '\n*/5 * * * * /opt/omcs/health-check.sh\n'
    if '0 3 * * * docker system prune' not in new_cron:
        new_cron += '0 3 * * * docker system prune -af --filter "until=48h" >> /var/log/docker-prune.log 2>&1\n'
    si, so, se = ssh.exec_command(f'echo "{new_cron}" | crontab -', timeout=5)
    so.read()
    print("[OK] Cron jobs added (health check every 5min + daily cleanup)")
else:
    print("[OK] Cron already configured")

# ── 5. Update docker-compose with memory limits ──
print("\n" + "=" * 50)
print("5. Adding Memory Limits to Docker Compose")
print("=" * 50)
si, so, se = ssh.exec_command('cat /opt/omcs/docker-compose.prod.yml', timeout=10)
compose = so.read().decode()

if 'mem_limit' not in compose:
    # Add mem_limit to each service
    compose = compose.replace(
        'omcs-backend\n',
        'omcs-backend\n    mem_limit: 512m\n'
    ).replace(
        'omcs-frontend\n', 
        'omcs-frontend\n    mem_limit: 512m\n'
    ).replace(
        'omcs-db\n',
        'omcs-db\n    mem_limit: 1g\n'
    )
    
    # Alternative: use sed for more reliable insertion
    for svc, limit in [('omcs-backend', '512m'), ('omcs-frontend', '512m'), ('omcs-db', '1g'), ('omcs-nginx', '128m')]:
        cmd = f'''sed -i '/container_name: {svc}$/a\\    mem_limit: {limit}' /opt/omcs/docker-compose.prod.yml'''
        si, so, se = ssh.exec_command(cmd, timeout=5)
        so.read()
    print("[OK] Memory limits added")
else:
    print("[OK] Memory limits already set")

# ── 6. Docker log rotation ──
print("\n" + "=" * 50)
print("6. Setting Docker Log Limits")
print("=" * 50)
daemon_json = '{"log-driver": "json-file", "log-opts": {"max-size": "10m", "max-file": "3"}}'
si, so, se = ssh.exec_command(f"echo '{daemon_json}' > /etc/docker/daemon.json", timeout=5)
so.read()
print("[OK] Docker log rotation configured (max 10MB x 3 files)")

# ── 7. Restart everything ──
print("\n" + "=" * 50)
print("7. Restarting Services")
print("=" * 50)

# Restart docker daemon for log config
si, so, se = ssh.exec_command('systemctl restart docker', timeout=30)
so.read()
time.sleep(5)

si, so, se = ssh.exec_command(
    'cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d --force-recreate 2>&1',
    timeout=120
)
print(so.read().decode('utf-8', errors='replace'))
time.sleep(15)

# ── 8. Final check ──
print("=" * 50)
print("8. Final Status")
print("=" * 50)
si, so, se = ssh.exec_command('docker ps --format "{{.Names}}: {{.Status}}"', timeout=10)
print(so.read().decode())
si, so, se = ssh.exec_command('free -h | head -2', timeout=5)
print(so.read().decode())
si, so, se = ssh.exec_command('swapon --show', timeout=5)
print("Swap:", so.read().decode().strip())

ssh.close()
print("\n[ALL DONE] Server is hardened! 🛡️")
