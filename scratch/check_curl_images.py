import paramiko

HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(HOST, username=USER, password=PASS, timeout=30)

def execute(cmd):
    print(f"\n>> {cmd}")
    stdin, stdout, stderr = ssh.exec_command(cmd)
    out = stdout.read().decode('utf-8', errors='replace')
    err = stderr.read().decode('utf-8', errors='replace')
    if out.strip():
        print(f"STDOUT:\n{out}")
    if err.strip():
        print(f"STDERR:\n{err}")

execute('curl -I https://admin.omcs.com.ly/uploads/tEkzFGWy.webp')
execute('curl -I https://api.omcs.com.ly/uploads/tEkzFGWy.webp')

ssh.close()
