#!/usr/bin/env python3
"""Fix deploy: TypeScript errors + DB migration with correct credentials."""
import paramiko, os, sys, time
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

B = r'C:\Users\USER\.gemini\antigravity\scratch\omcs'
VPS = '102.203.200.71'
PASS = os.environ.get('VPS_PASS', '')

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(VPS, username='root', password=PASS, timeout=30)
sftp = client.open_sftp()

def upload(rel):
    local = os.path.join(B, *rel.split('/'))
    remote = '/opt/omcs/' + rel
    rdir = remote.rsplit('/', 1)[0]
    try: sftp.stat(rdir)
    except FileNotFoundError:
        client.exec_command(f'mkdir -p {rdir}')[1].read()
    print('⬆', rel)
    sftp.put(local, remote)

# Upload only the fixed service file
upload('backend/src/modules/finance/finance.service.ts')

sftp.close()
print('✅ Upload done\n')

def run(cmd, timeout=600):
    print(f'[SSH] {cmd[:100]}')
    _, o, e = client.exec_command(cmd, timeout=timeout)
    out = o.read().decode('utf-8', 'replace')
    err = e.read().decode('utf-8', 'replace')
    if out.strip(): print(out[-1500:])
    if err.strip(): print('ERR:', err[-300:])
    return out

# DB migration with correct user
print('\n🗄️  Running DB migration...')
run(r"""docker exec omcs-db psql -U omcs_user -d omcs -c "ALTER TABLE products ADD COLUMN IF NOT EXISTS supplier_code VARCHAR(100);" 2>&1""", 30)
run(r"""docker exec omcs-db psql -U omcs_user -d omcs -c "CREATE TABLE IF NOT EXISTS expenses (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), branch_id UUID REFERENCES branches(id), category VARCHAR(50) NOT NULL DEFAULT 'OTHER', amount DECIMAL(14,3) NOT NULL, expense_date DATE NOT NULL, note VARCHAR(500), created_by UUID REFERENCES users(id), created_at TIMESTAMPTZ DEFAULT NOW());" 2>&1""", 30)
run(r"""docker exec omcs-db psql -U omcs_user -d omcs -c "SELECT column_name FROM information_schema.columns WHERE table_name='products' AND column_name='supplier_code';" 2>&1""", 20)
run(r"""docker exec omcs-db psql -U omcs_user -d omcs -c "SELECT column_name FROM information_schema.tables WHERE table_name='expenses';" 2>&1""", 20)
print('✅ DB done\n')

# Rebuild backend only
print('🔨 Building backend...')
run("""cd /opt/omcs && docker compose -f docker-compose.prod.yml build omcs-backend 2>&1 | grep -iE 'error|warning|built|done|failed|Found' | tail -20""", 600)

print('\n🚀 Restarting backend...')
run("""cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d omcs-backend""", 60)

time.sleep(6)
print('\n📊 Status:')
run("""cd /opt/omcs && docker compose -f docker-compose.prod.yml ps --format 'table {{.Name}}\t{{.Status}}'""", 20)

# Quick health check
time.sleep(4)
run("""curl -s -o /dev/null -w '%{http_code}' http://localhost:4000/api/health 2>/dev/null || echo 'no /health'""", 10)
run("""curl -s http://localhost:4000/api/finance/pnl 2>&1 | head -5""", 10)

print('\n✅ Done!')
client.close()
