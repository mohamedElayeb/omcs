import paramiko
import time
import os
import sys

# Ensure stdout handles unicode
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

HOST = "102.203.200.71"
USER = "root"
PASS = os.environ['VPS_PASS']

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(HOST, username=USER, password=PASS, timeout=30, banner_timeout=30)
sftp = ssh.open_sftp()

print("[OK] Connected to VPS via SSH & SFTP")

# Define directories to ensure they exist on the VPS
dirs = [
    '/opt/omcs/backend/src/entities',
    '/opt/omcs/backend/src/modules/audit',
    '/opt/omcs/frontend/src/app/audits',
    '/opt/omcs/nginx',
]

for d in dirs:
    try:
        sftp.mkdir(d)
        print(f"[OK] Created directory {d}")
    except IOError:
        pass

# Files to upload: (local_path, remote_path)
files = [
    # Enums
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\common\enums\index.ts',
     '/opt/omcs/backend/src/common/enums/index.ts'),
     
    # Entities
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\entities\audit-session.entity.ts',
     '/opt/omcs/backend/src/entities/audit-session.entity.ts'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\entities\audit-item.entity.ts',
     '/opt/omcs/backend/src/entities/audit-item.entity.ts'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\entities\inventory.entity.ts',
     '/opt/omcs/backend/src/entities/inventory.entity.ts'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\entities\index.ts',
     '/opt/omcs/backend/src/entities/index.ts'),

    # Username login
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\entities\user.entity.ts',
     '/opt/omcs/backend/src/entities/user.entity.ts'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\modules\auth\auth.service.ts',
     '/opt/omcs/backend/src/modules/auth/auth.service.ts'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\modules\auth\dto\login.dto.ts',
     '/opt/omcs/backend/src/modules/auth/dto/login.dto.ts'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\modules\users\users.service.ts',
     '/opt/omcs/backend/src/modules/users/users.service.ts'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\users\page.tsx',
     '/opt/omcs/frontend/src/app/users/page.tsx'),
      
    # Events Gateway
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\modules\events\events.gateway.ts',
     '/opt/omcs/backend/src/modules/events/events.gateway.ts'),

    # Audit Module
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\modules\audit\audit.module.ts',
     '/opt/omcs/backend/src/modules/audit/audit.module.ts'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\modules\audit\audit.controller.ts',
     '/opt/omcs/backend/src/modules/audit/audit.controller.ts'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\modules\audit\audit.service.ts',
     '/opt/omcs/backend/src/modules/audit/audit.service.ts'),
     
    # App Module & Other Services
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\app.module.ts',
     '/opt/omcs/backend/src/app.module.ts'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\modules\inventory\inventory.service.ts',
     '/opt/omcs/backend/src/modules/inventory/inventory.service.ts'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\modules\products\products.service.ts',
     '/opt/omcs/backend/src/modules/products/products.service.ts'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\modules\sales\sales.service.ts',
     '/opt/omcs/backend/src/modules/sales/sales.service.ts'),

    # Seeds
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\database\seed.ts',
     '/opt/omcs/backend/src/database/seed.ts'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\backend\src\database\seed-production.ts',
     '/opt/omcs/backend/src/database/seed-production.ts'),
     
    # Translations
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\messages\ar.json',
     '/opt/omcs/frontend/messages/ar.json'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\messages\en.json',
     '/opt/omcs/frontend/messages/en.json'),
     
    # Sidebar
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\components\Sidebar.tsx',
     '/opt/omcs/frontend/src/components/Sidebar.tsx'),
     
    # API Wrapper
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\lib\api.ts',
     '/opt/omcs/frontend/src/lib/api.ts'),
     
    # POS & Login Pages
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\login\page.tsx',
     '/opt/omcs/frontend/src/app/login/page.tsx'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\pos\page.tsx',
     '/opt/omcs/frontend/src/app/pos/page.tsx'),
     
    # Audits Page
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\audits\page.tsx',
     '/opt/omcs/frontend/src/app/audits/page.tsx'),

    # Barcodes page & globals.css
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\barcodes\page.tsx',
     '/opt/omcs/frontend/src/app/barcodes/page.tsx'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\globals.css',
     '/opt/omcs/frontend/src/app/globals.css'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\transfers\page.tsx',
     '/opt/omcs/frontend/src/app/transfers/page.tsx'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\returns\page.tsx',
     '/opt/omcs/frontend/src/app/returns/page.tsx'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\exchange-rate\page.tsx',
     '/opt/omcs/frontend/src/app/exchange-rate/page.tsx'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\inventory\page.tsx',
     '/opt/omcs/frontend/src/app/inventory/page.tsx'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\products\page.tsx',
     '/opt/omcs/frontend/src/app/products/page.tsx'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\package.json',
     '/opt/omcs/frontend/package.json'),

    # Configs
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\docker-compose.prod.yml',
     '/opt/omcs/docker-compose.prod.yml'),
    (r'C:\Users\USER\.gemini\antigravity\scratch\omcs\nginx\nginx.conf',
     '/opt/omcs/nginx/nginx.conf'),
]

for local, remote in files:
    with open(local, 'r', encoding='utf-8') as f:
        content = f.read()
    with sftp.file(remote, 'w') as f:
        f.write(content)
    print(f"[OK] Uploaded {local.split(os.sep)[-1]} -> {remote}")

sftp.close()

def execute_remote(cmd, timeout=900):
    print(f"\n>> {cmd}")
    stdin, stdout, stderr = ssh.exec_command(cmd, timeout=timeout)
    out = stdout.read().decode('utf-8', errors='replace')
    err = stderr.read().decode('utf-8', errors='replace')
    print(out)
    if err.strip():
        print(f"Errors/Warnings:\n{err}")
    return out, err

print("\n--- Rebuilding Docker Containers on VPS ---")
execute_remote('cd /opt/omcs && docker compose -f docker-compose.prod.yml build omcs-backend omcs-frontend omcs-storefront')

print("\n--- Recreating and starting containers ---")
execute_remote('cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d --force-recreate omcs-backend omcs-frontend omcs-storefront')

print("\nWaiting 15 seconds for services to settle...")
time.sleep(15)

print("\n--- Restarting Nginx proxy ---")
execute_remote('cd /opt/omcs && docker compose -f docker-compose.prod.yml restart omcs-nginx')
time.sleep(5)

print("\n--- Checking service status ---")
execute_remote('docker ps --format "table {{.Names}}\t{{.Status}}" | grep omcs')

ssh.close()
print("\n[DEPLOYMENT COMPLETE]")
