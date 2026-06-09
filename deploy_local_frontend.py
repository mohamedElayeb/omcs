import paramiko
import os
import time

HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

files_to_upload = [
    ("frontend/src/app/products/page.tsx", "/opt/omcs/frontend/src/app/products/page.tsx"),
    ("frontend/src/app/sales/page.tsx", "/opt/omcs/frontend/src/app/sales/page.tsx"),
    ("frontend/src/app/pos/page.tsx", "/opt/omcs/frontend/src/app/pos/page.tsx"),
    ("frontend/src/app/returns/page.tsx", "/opt/omcs/frontend/src/app/returns/page.tsx"),
]

def main():
    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    ssh.connect(HOST, username=USER, password=PASS, timeout=30)
    print("[OK] Connected via SSH!")
    
    sftp = ssh.open_sftp()
    print("[OK] SFTP session opened!")
    
    for local_path, remote_path in files_to_upload:
        print(f"Uploading {local_path} -> {remote_path}...")
        sftp.put(local_path, remote_path)
    
    sftp.close()
    print("[OK] Files uploaded successfully!")
    
    def run_cmd(cmd, timeout=300):
        print(f"\n>> {cmd}")
        stdin, stdout, stderr = ssh.exec_command(cmd, timeout=timeout)
        out = stdout.read().decode('utf-8', errors='replace')
        err = stderr.read().decode('utf-8', errors='replace')
        print(out)
        if err:
            print("STDERR:", err)
    
    print("\nPruning docker builder cache...")
    run_cmd("docker builder prune -af")
    
    print("\n=== Rebuilding frontend container... ===")
    run_cmd("cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d --build omcs-frontend", timeout=600)
    
    print("\nWaiting 5 seconds...")
    time.sleep(5)
    
    print("\n=== Restarting Nginx container... ===")
    run_cmd("cd /opt/omcs && docker compose -f docker-compose.prod.yml restart omcs-nginx", timeout=60)
    
    run_cmd("cd /opt/omcs && docker compose -f docker-compose.prod.yml ps")
    
    ssh.close()
    print("\n[OK] Deployment finished successfully!")

if __name__ == "__main__":
    main()
