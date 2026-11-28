import paramiko

HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

try:
    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    ssh.connect(HOST, username=USER, password=PASS, timeout=30)
    
    stdin, stdout, stderr = ssh.exec_command("docker logs omcs-nginx")
    print("=== Nginx Logs ===")
    print(stdout.read().decode('utf-8', errors='replace'))
    print("Error output:")
    print(stderr.read().decode('utf-8', errors='replace'))
    print("==================")
    
    ssh.close()
except Exception as e:
    print(f"Error: {e}")
