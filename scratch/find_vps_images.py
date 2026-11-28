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

# Search for any file containing one of the old image names
execute('find / -name "*NMVUbBxW*" 2>/dev/null')
execute('find / -name "*YlauAJnA*" 2>/dev/null')

# Also let's check if there is an old folder or backup folder for images
execute('find / -type d -name "images" 2>/dev/null')
execute('find / -type d -name "uploads" 2>/dev/null')

ssh.close()
