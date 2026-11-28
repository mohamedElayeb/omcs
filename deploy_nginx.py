#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Upload updated nginx.conf to server and reload nginx"""
import paramiko, os, sys, time

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

host = '102.203.200.71'
password = os.environ.get('VPS_PASS', '')

def run(client, cmd, timeout=30):
    print(f'\n[SSH] {cmd[:100]}')
    stdin, stdout, stderr = client.exec_command(cmd, timeout=timeout)
    stdout.channel.settimeout(timeout)
    out = stdout.read().decode('utf-8', errors='replace')
    err = stderr.read().decode('utf-8', errors='replace')
    if out.strip(): print(out[:1000])
    if err.strip(): print('STDERR:', err[:300])
    return out, err

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(host, username='root', password=password, timeout=30)
sftp = client.open_sftp()

local_nginx = r'C:\Users\USER\.gemini\antigravity\scratch\omcs\nginx\nginx.conf'
remote_nginx = '/opt/omcs/nginx/nginx.conf'
print(f'Uploading nginx.conf...')
sftp.put(local_nginx, remote_nginx)
sftp.close()
print('Upload done.')

# Copy into running container and reload
run(client, "docker cp /opt/omcs/nginx/nginx.conf omcs-nginx:/etc/nginx/nginx.conf")
# Test nginx config
out, err = run(client, "docker exec omcs-nginx nginx -t 2>&1")
if 'syntax is ok' in out or 'successful' in out:
    print('Config OK! Reloading nginx...')
    run(client, "docker exec omcs-nginx nginx -s reload")
    print('Nginx reloaded.')
else:
    print('ERROR in nginx config! Checking...')
    print(out)

# Final verification
time.sleep(2)
run(client, "docker ps --format 'table {{.Names}}\t{{.Status}}'")
run(client, "curl -s -o /dev/null -w 'admin: %{http_code}\\n' https://admin.omcs.com.ly")
run(client, "curl -s -o /dev/null -w 'shop: %{http_code}\\n' https://shop.omcs.com.ly")

client.close()
print('\nDone!')
