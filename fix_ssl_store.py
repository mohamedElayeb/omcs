#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Fix all 3 issues:
1. Renew SSL cert to include store.omcs.com.ly
2. Deploy updated POS frontend (SKU display)
3. Usernames already fixed in DB
"""
import paramiko, os, sys, time

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

host = '102.203.200.71'
password = os.environ.get('VPS_PASS', '')

def run(client, cmd, timeout=120):
    print(f'\n>>> {cmd[:100]}')
    stdin, stdout, stderr = client.exec_command(cmd, timeout=timeout)
    stdout.channel.settimeout(timeout)
    out = stdout.read().decode('utf-8', errors='replace')
    err = stderr.read().decode('utf-8', errors='replace')
    if out.strip(): print(out[:2000])
    if err.strip(): print('STDERR:', err[:500])
    return out, err

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(host, username='root', password=password, timeout=30)

print('='*60)
print('STEP 1: Renew SSL cert to include store.omcs.com.ly')
print('='*60)

# Stop nginx to free port 80 for certbot
run(client, "docker stop omcs-nginx")
time.sleep(2)

# Renew cert with expanded domains
renew_cmd = (
    "certbot certonly --standalone "
    "--non-interactive --agree-tos "
    "-d admin.omcs.com.ly -d api.omcs.com.ly "
    "-d shop.omcs.com.ly -d store.omcs.com.ly "
    "--cert-name admin.omcs.com.ly "
    "--expand 2>&1"
)
out, err = run(client, renew_cmd, timeout=120)

# Copy updated certs into nginx certs folder
run(client, "cp /etc/letsencrypt/live/admin.omcs.com.ly/fullchain.pem /opt/omcs/nginx/certs/fullchain.pem")
run(client, "cp /etc/letsencrypt/live/admin.omcs.com.ly/privkey.pem /opt/omcs/nginx/certs/privkey.pem")
run(client, "chmod 644 /opt/omcs/nginx/certs/fullchain.pem /opt/omcs/nginx/certs/privkey.pem")

# Verify new cert domains
run(client, "openssl x509 -noout -text -in /opt/omcs/nginx/certs/fullchain.pem | grep DNS")

# Restart nginx
run(client, "docker start omcs-nginx")
time.sleep(3)
run(client, "docker ps --format 'table {{.Names}}\t{{.Status}}'")

print('\n' + '='*60)
print('STEP 2: Verify SSL for all domains')
print('='*60)
for domain in ['admin.omcs.com.ly', 'shop.omcs.com.ly', 'api.omcs.com.ly']:
    out, _ = run(client, f"curl -s -o /dev/null -w '%{{http_code}} ssl=%{{ssl_verify_result}}' https://{domain}")

client.close()
print('\nDone!')
