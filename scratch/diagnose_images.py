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

# Test 1: Query NestJS directly from local host (port 4000)
execute('curl -I http://localhost:4000/uploads/tEkzFGWy.webp')

# Test 2: Query via admin.omcs.com.ly Nginx proxy
execute('curl -I https://admin.omcs.com.ly/uploads/tEkzFGWy.webp')

# Test 3: Query via api.omcs.com.ly Nginx proxy
execute('curl -I https://api.omcs.com.ly/uploads/tEkzFGWy.webp')

# Test 4: Let's also check the actual path where the files are written in backend container
execute('docker exec omcs-backend ls -la /app/uploads/tEkzFGWy.webp')
execute('docker exec omcs-backend pwd')

ssh.close()
