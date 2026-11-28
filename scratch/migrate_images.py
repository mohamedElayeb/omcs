import paramiko
import json

HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(HOST, username=USER, password=PASS, timeout=60)
# Keep connection alive during long download loops
ssh.get_transport().set_keepalive(30)

def execute_remote(cmd):
    stdin, stdout, stderr = ssh.exec_command(cmd)
    out = stdout.read().decode('utf-8', errors='replace')
    err = stderr.read().decode('utf-8', errors='replace')
    return out, err

print("[OK] Connected to VPS")

# 1. Fetch products with image URLs pointing to outletmaster.ly
db_cmd = 'docker exec -i omcs-db psql -U omcs_user -d omcs -t -A -c "SELECT id, name, image_url FROM products WHERE image_url LIKE \'%outletmaster.ly%\';"'
out, err = execute_remote(db_cmd)

if err.strip():
    print(f"Error querying DB: {err}")
    ssh.close()
    exit(1)

products_to_migrate = []
lines = out.strip().split('\n')
for line in lines:
    if not line.strip():
        continue
    parts = line.split('|')
    if len(parts) >= 3:
        pid, name, img_url = parts[0], parts[1], parts[2]
        products_to_migrate.append({
            'id': pid,
            'name': name,
            'url': img_url
        })

total_products = len(products_to_migrate)
print(f"Found {total_products} products to migrate.")

if total_products == 0:
    print("No products need migration.")
    ssh.close()
    exit(0)

# 2. Write a temporary python script to run directly on the VPS host to perform the download and DB update locally.
# This is much faster than downloading locally and uploading back to VPS.
vps_script = """
import urllib.request
import os
import subprocess
import json

uploads_dir = "/opt/omcs/backend/uploads"
if not os.path.exists(uploads_dir):
    os.makedirs(uploads_dir)

products = json.loads('''{products_json}''')

success_count = 0
fail_count = 0

print(f"Starting migration of {len(products)} images on VPS...")

for idx, p in enumerate(products):
    old_url = p['url']
    pid = p['id']
    name = p['name']
    
    # Extract filename (e.g., NMVUbBxW.webp)
    filename = old_url.split('/')[-1]
    local_path = os.path.join(uploads_dir, filename)
    new_db_url = f"/uploads/{filename}"
    
    print(f"[{idx+1}/{len(products)}] Migrating {name}...")
    
    # Download image
    downloaded = False
    try:
        req = urllib.request.Request(
            old_url, 
            headers={'User-Agent': 'Mozilla/5.0'}
        )
        with urllib.request.urlopen(req, timeout=15) as response:
            with open(local_path, 'wb') as out_file:
                out_file.write(response.read())
        downloaded = True
        print(f"  - Downloaded to {local_path}")
    except Exception as e:
        print(f"  - Download failed: {e}")
        
    if downloaded:
        # Update database
        # We use docker exec to run psql update
        sql = f'UPDATE products SET image_url = \\'{new_db_url}\\' WHERE id = \\'{pid}\\';'
        cmd = ['docker', 'exec', '-i', 'omcs-db', 'psql', '-U', 'omcs_user', '-d', 'omcs', '-c', sql]
        
        try:
            res = subprocess.run(cmd, capture_output=True, text=True)
            if res.returncode == 0:
                print(f"  - Updated DB to {new_db_url}")
                success_count += 1
            else:
                print(f"  - DB Update Failed: {res.stderr}")
                fail_count += 1
        except Exception as e:
            print(f"  - DB Update Error: {e}")
            fail_count += 1
    else:
        fail_count += 1

print(f"Migration completed. Success: {success_count}, Failed: {fail_count}")
"""

# Format python script with the JSON product list
formatted_script = vps_script.replace('{products_json}', json.dumps(products_to_migrate))

# Write temporary script to VPS
sftp = ssh.open_sftp()
with sftp.file('/tmp/migrate_vps_images.py', 'w') as f:
    f.write(formatted_script)
sftp.close()

print("[OK] Uploaded migration script to VPS /tmp/migrate_vps_images.py")

# Execute migration script on VPS
print("\n--- Running migration script on VPS ---")
out, err = execute_remote('python3 /tmp/migrate_vps_images.py')
print(out)
if err.strip():
    print(f"Errors/Warnings:\n{err}")

# Clean up
execute_remote('rm /tmp/migrate_vps_images.py')

ssh.close()
print("\n[MIGRATION COMPLETE]")
