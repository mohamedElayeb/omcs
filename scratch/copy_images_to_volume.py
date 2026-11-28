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

# Copy all files from /opt/omcs/backend/uploads/ to the Docker volume mountpoint
execute('cp -r /opt/omcs/backend/uploads/* /var/lib/docker/volumes/omcs_omcs_uploads/_data/')

# Adjust permissions so the Docker container can read/write them
execute('chmod -R 755 /var/lib/docker/volumes/omcs_omcs_uploads/_data/')

# Verify files count inside container now
execute('docker exec omcs-backend ls -la /app/uploads/tEkzFGWy.webp')
execute('docker exec omcs-backend sh -c "ls /app/uploads | wc -l"')

ssh.close()
