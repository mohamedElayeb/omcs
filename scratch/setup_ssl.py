import paramiko
import sys
import os

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

try:
    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    ssh.connect(HOST, username=USER, password=PASS, timeout=30, banner_timeout=30)
    sftp = ssh.open_sftp()
    print("[OK] Connected to VPS via SSH & SFTP")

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

    # 1. Stop Nginx to free port 80
    print("\n--- Stopping Nginx Container ---")
    execute("cd /opt/omcs && docker compose -f docker-compose.prod.yml stop omcs-nginx")

    # 2. Run Certbot to generate certificates
    print("\n--- Generating SSL Certificates via Certbot ---")
    execute("certbot certonly --standalone -d admin.omcs.com.ly -d api.omcs.com.ly -d shop.omcs.com.ly --non-interactive --agree-tos --email admin@omcs.com.ly --expand")

    # 3. Remove old symlinks and copy actual Certificate Files (Docker cannot resolve host symlinks)
    print("\n--- Removing old symlinks and copying Certificate Files ---")
    execute("rm -f /opt/omcs/nginx/certs/fullchain.pem")
    execute("rm -f /opt/omcs/nginx/certs/privkey.pem")
    execute("cp -L /etc/letsencrypt/live/admin.omcs.com.ly/fullchain.pem /opt/omcs/nginx/certs/fullchain.pem")
    execute("cp -L /etc/letsencrypt/live/admin.omcs.com.ly/privkey.pem /opt/omcs/nginx/certs/privkey.pem")
    execute("chmod 644 /opt/omcs/nginx/certs/fullchain.pem")
    execute("chmod 600 /opt/omcs/nginx/certs/privkey.pem")

    # 4. Upload updated nginx.conf
    print("\n--- Uploading Nginx Configuration ---")
    local_nginx = r"C:\Users\USER\.gemini\antigravity\scratch\omcs\nginx\nginx.conf"
    remote_nginx = "/opt/omcs/nginx/nginx.conf"
    with open(local_nginx, "r", encoding="utf-8") as f:
        nginx_content = f.read()
    with sftp.file(remote_nginx, "w") as f:
        f.write(nginx_content)
    print(f"[OK] Uploaded {local_nginx} -> {remote_nginx}")

    # 5. Read and update .env on VPS
    print("\n--- Updating VPS .env File ---")
    remote_env = "/opt/omcs/.env"
    with sftp.file(remote_env, "r") as f:
        env_lines = f.readlines()

    new_env_lines = []
    for line in env_lines:
        line_str = line.strip()
        if line_str.startswith("BACKEND_PUBLIC_URL="):
            new_env_lines.append("BACKEND_PUBLIC_URL=https://api.omcs.com.ly\n")
            print("[MODIFIED] BACKEND_PUBLIC_URL -> https://api.omcs.com.ly")
        elif line_str.startswith("CORS_ORIGINS="):
            new_env_lines.append("CORS_ORIGINS=https://admin.omcs.com.ly,https://shop.omcs.com.ly,https://omcs.com.ly,https://102.203.200.71,http://admin.omcs.com.ly,http://shop.omcs.com.ly,http://omcs.com.ly\n")
            print("[MODIFIED] CORS_ORIGINS updated to support HTTPS")
        else:
            new_env_lines.append(line)

    with sftp.file(remote_env, "w") as f:
        f.writelines(new_env_lines)
    print("[OK] Environment file updated")

    # 6. Rebuild frontend and storefront containers
    print("\n--- Rebuilding Docker Containers with Secure URLs ---")
    execute("cd /opt/omcs && docker compose -f docker-compose.prod.yml build omcs-frontend omcs-storefront")

    # 7. Start Nginx and recreate containers
    print("\n--- Recreating and starting containers ---")
    execute("cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d --force-recreate omcs-nginx omcs-frontend omcs-storefront omcs-backend")

    print("\nWaiting 10 seconds for services to settle...")
    import time
    time.sleep(10)

    # 8. Check service status
    print("\n--- Checking service status ---")
    execute("docker ps --format \"table {{.Names}}\t{{.Status}}\" | grep omcs")

    sftp.close()
    ssh.close()
    print("\n[SSL SETUP COMPLETE]")
except Exception as e:
    print(f"Error: {e}")
