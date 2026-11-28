import paramiko
import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

try:
    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    ssh.connect(HOST, username=USER, password=PASS, timeout=30)
    print("[OK] Connected to VPS")

    def execute(cmd):
        print(f"\n>> {cmd}")
        stdin, stdout, stderr = ssh.exec_command(cmd)
        out = stdout.read().decode('utf-8', errors='replace')
        err = stderr.read().decode('utf-8', errors='replace')
        if out.strip():
            print("Output:")
            print(out)
        if err.strip():
            print("Error:")
            print(err)
        return out, err

    execute("which certbot")
    execute("docker --version")
    execute("docker compose version")
    execute("ls -la /opt/omcs/nginx")
    execute("ls -la /opt/omcs/nginx/certs")
    execute("netstat -tulnp | grep -E '80|443'")

    ssh.close()
except Exception as e:
    print(f"Error: {e}")
