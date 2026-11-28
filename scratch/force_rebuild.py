import paramiko
import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

try:
    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    ssh.connect(HOST, username=USER, password=PASS, timeout=30, banner_timeout=30)
    print("[OK] Connected to VPS")

    def execute(cmd, timeout=900):
        print(f"\n>> {cmd}")
        stdin, stdout, stderr = ssh.exec_command(cmd, timeout=timeout)
        out = stdout.read().decode('utf-8', errors='replace')
        err = stderr.read().decode('utf-8', errors='replace')
        if out.strip():
            print(out)
        if err.strip():
            print(f"Errors/Warnings:\n{err}")
        return out, err

    print("\n--- Force Rebuilding Frontends with --no-cache ---")
    execute("cd /opt/omcs && docker compose -f docker-compose.prod.yml build --no-cache omcs-frontend omcs-storefront")

    print("\n--- Starting containers ---")
    execute("cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d --force-recreate omcs-frontend omcs-storefront omcs-nginx")

    print("\n[FORCE REBUILD COMPLETE]")
    ssh.close()
except Exception as e:
    print(f"Error: {e}")
