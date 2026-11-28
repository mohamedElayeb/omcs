#!/usr/bin/env python3
"""Deploy: Finance module + Product Wizard + supplier_code + DB migration"""
import paramiko, os, sys, time
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

B = r'C:\Users\USER\.gemini\antigravity\scratch\omcs'
VPS = '102.203.200.71'
PASS = os.environ.get('VPS_PASS', '')

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(VPS, username='root', password=PASS, timeout=30)
sftp = client.open_sftp()

def upload(local_rel, remote_abs=None):
    local = os.path.join(B, *local_rel.split('/'))
    remote = remote_abs or ('/opt/omcs/' + local_rel)
    # ensure remote dir exists
    rdir = remote.rsplit('/', 1)[0]
    try: sftp.stat(rdir)
    except FileNotFoundError:
        # mkdir -p via ssh
        client.exec_command(f'mkdir -p {rdir}')[1].read()
    print('⬆', local_rel)
    sftp.put(local, remote)

# ── Backend files ──────────────────────────────────────────
upload('backend/src/entities/product.entity.ts')
upload('backend/src/entities/expense.entity.ts')
upload('backend/src/entities/index.ts')
upload('backend/src/app.module.ts')
upload('backend/src/modules/products/products.service.ts')
upload('backend/src/modules/finance/finance.service.ts')
upload('backend/src/modules/finance/finance.controller.ts')
upload('backend/src/modules/finance/finance.module.ts')

# ── Frontend files ─────────────────────────────────────────
upload('frontend/src/app/products/page.tsx')
upload('frontend/src/app/finance/page.tsx')
upload('frontend/src/components/Sidebar.tsx')
upload('frontend/src/components/AuthLayout.tsx')
upload('frontend/messages/ar.json')

sftp.close()
print('\n✅ Upload complete\n')

def run(cmd, timeout=600, show_all=False):
    print(f'\n[SSH] {cmd[:100]}')
    _, so, se = client.exec_command(cmd, timeout=timeout, get_pty=False)
    out = so.read().decode('utf-8', 'replace')
    err = se.read().decode('utf-8', 'replace')
    if show_all and out.strip(): print(out[-2000:])
    elif out.strip(): print(out[-800:])
    if err.strip(): print('ERR:', err[-400:])
    return out

# ── DB migration: add supplier_code and expenses table ──────
run("""docker exec omcs-db psql -U omcs -d omcs -c "
  ALTER TABLE products ADD COLUMN IF NOT EXISTS supplier_code VARCHAR(100);
  CREATE TABLE IF NOT EXISTS expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id UUID REFERENCES branches(id),
    category VARCHAR(50) NOT NULL DEFAULT 'OTHER',
    amount DECIMAL(14,3) NOT NULL,
    expense_date DATE NOT NULL,
    note VARCHAR(500),
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW()
  );
  ALTER TABLE stock_ledger ADD COLUMN IF NOT EXISTS movement_type VARCHAR(50);
  UPDATE stock_ledger SET movement_type = 'WRITE_OFF' WHERE note LIKE '[%]%' AND qty_delta < 0 AND movement_type IS NULL;
"
""", 60, True)

# ── Rebuild & restart ──────────────────────────────────────
print('\n🔨 Building...')
run("""cd /opt/omcs && docker compose -f docker-compose.prod.yml build omcs-backend omcs-frontend 2>&1 | grep -iE 'error|warning|built|done|failed' | tail -20""", 600, True)

print('\n🚀 Restarting...')
run("""cd /opt/omcs && docker compose -f docker-compose.prod.yml up -d omcs-backend omcs-frontend""", 120, True)

time.sleep(8)
run("""cd /opt/omcs && docker compose -f docker-compose.prod.yml ps""", 30, True)

print('\n✅ Deploy complete!')
client.close()
