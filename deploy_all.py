#!/usr/bin/env python3
"""Deploy backend + frontend together"""
import paramiko, os, sys, time
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

host = '102.203.200.71'
password = os.environ.get('VPS_PASS', '')
client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(host, username='root', password=password, timeout=30)
sftp = client.open_sftp()

# Upload changed files
files = [
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\products\page.tsx',
     '/opt/omcs/frontend/src/app/products/page.tsx'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\pos\page.tsx',
     '/opt/omcs/frontend/src/app/pos/page.tsx'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\entities\product-variant.entity.ts',
     '/opt/omcs/backend/src/entities/product-variant.entity.ts'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\modules\products\products.service.ts',
     '/opt/omcs/backend/src/modules/products/products.service.ts'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\modules\products\products.controller.ts',
     '/opt/omcs/backend/src/modules/products/products.controller.ts'),
]
for local, remote in files:
    name = local.split('\\')[-2] + '/' + local.split('\\')[-1]
    print(f'Uploading {name}...')
    sftp.put(local, remote)
sftp.close()

def run(cmd, timeout=360):
    print(f'\n[SSH] {cmd[:90]}')
    _, sout, serr = client.exec_command(cmd, timeout=timeout)
    out = sout.read().decode('utf-8', errors='replace')
    err = serr.read().decode('utf-8', errors='replace')
    if out.strip(): print(out[-800:])
    if err.strip() and 'warn' not in err.lower() and '#' not in err:
        print('ERR:', err[:300])
    return out

# Build + restart backend
print('\n=== Building Backend ===')
run("cd /opt/omcs && docker compose -f docker-compose.prod.yml build omcs-backend 2>&1 | tail -8", timeout=300)
run("cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d omcs-backend", timeout=60)
time.sleep(5)

# Build + restart frontend
print('\n=== Building Frontend ===')
run("cd /opt/omcs && docker compose -f docker-compose.prod.yml build omcs-frontend 2>&1 | tail -5", timeout=360)
run("cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d omcs-frontend", timeout=60)
time.sleep(5)

run("docker ps --format 'table {{.Names}}\t{{.Status}}'")

# Quick test: verify originalPrice column exists in DB
print('\n=== Verifying DB ===')
out = run("docker exec omcs-db psql -U omcs_user -d omcs -t -A -c \"SELECT column_name FROM information_schema.columns WHERE table_name='product_variants' AND column_name='original_price';\"")
if 'original_price' in out:
    print('✅ original_price column exists in DB')
else:
    print('⚠️ original_price column missing - adding it...')
    run("docker exec omcs-db psql -U omcs_user -d omcs -c \"ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS original_price NUMERIC(12,3);\"")
    print('✅ Column added')

client.close()
print('\nDone!')
