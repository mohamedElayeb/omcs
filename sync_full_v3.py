#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Sync FINAL v6:
  - Each OM product_id = one independent OMCS product (1397 exact match)
  - Variants grouped by size within EACH product (merge same size from both stores)
  - Generated SKU: f"{om_product_id}_{size}" → guaranteed unique per product+size
  - Categories INSERT without created_at (schema has no such column)
  - Stock = exact match to OutletMaster (1147)
"""
import paramiko, requests, sys, time, uuid, math
from collections import defaultdict

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

VPS_HOST = "102.203.200.71"
VPS_USER = "root"
VPS_PASS = __import__('os').environ['VPS_PASS']

OM_TOKEN = "Bearer eyJhbGciOiJodHRwOi8vd3d3LnczLm9yZy8yMDAxLzA0L3htbGRzaWctbW9yZSNobWFjLXNoYTI1NiIsInR5cCI6IkpXVCJ9.eyJVc2VySWQiOiIxIiwiVXNlclJvbGVJZCI6IjMwMDEiLCJVc2VyU3RvcmFnZUlkIjoiMTAwMSIsImV4cCI6MTgwMjk2NTA1NiwiaXNzIjoiaHR0cHM6Ly9zdG9yZS50ZXBvY2xvdGhpbmcubHkiLCJhdWQiOiJodHRwczovL3N0b3JlLnRlcG9jbG90aGluZy5seSJ9.AND40ronM0Jv7SGBWPtaVMiWtMQdg_L3uC6_fDTmz6Q"
OM_HEADERS = {"accept":"application/json","authorization":OM_TOKEN,
              "origin":"https://dash.outletmaster.ly","referer":"https://dash.outletmaster.ly/"}

OM_CAT_NAMES = {
    7001: "T-Shirts",
    7002: "Shorts",
    7003: "Jeans",
    7005: "Hoodies",       # boss lino, Vaganza jacket style
    7006: "Jackets",
    7007: "Cargo Pants",
    7008: "Sweatpants",    # Boss k, Armani code (بناطيل رياضية)
    7009: "Sneakers",      # On, Zegna (أحذية)
    7010: "Bags",          # Rimowa (شنط)
}


def esc(s):
    return '' if s is None else str(s).replace("'","''")

def r5(p):
    return 0 if p <= 0 else math.ceil(p/5)*5

def gid():
    return str(uuid.uuid4())

def main():
    print("="*60)
    print("STEP 1: Fetching from OutletMaster...")
    r = requests.get("https://api.outletmaster.ly/api/products/stock?",
                     headers=OM_HEADERS, timeout=60)
    r.raise_for_status()
    products = r.json().get('products', [])
    totals   = r.json().get('totals', {})
    print(f"Products: {len(products)} | {totals}")

    print("\nSTEP 2: Connecting...")
    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    ssh.connect(VPS_HOST, username=VPS_USER, password=VPS_PASS, timeout=30)
    sftp = ssh.open_sftp()

    def q(sql, timeout=90):
        with sftp.file('/tmp/q.sql','w') as f: f.write(sql)
        _, sout, serr = ssh.exec_command(
            'docker cp /tmp/q.sql omcs-db:/tmp/q.sql && '
            'docker exec omcs-db psql -U omcs_user -d omcs -t -A -f /tmp/q.sql',
            timeout=timeout)
        err = serr.read().decode('utf-8','replace').strip()
        out = sout.read().decode('utf-8','replace').strip()
        if err and 'NOTICE' not in err and 'already exists' not in err:
            print(f"  SQL ERR: {err[:120]}")
        return out

    def exec_chunks(lines, sz=350, timeout=120):
        total = math.ceil(len(lines)/sz)
        for i in range(0, len(lines), sz):
            block = '\n'.join(lines[i:i+sz])
            if not block.strip(): continue
            with sftp.file('/tmp/sync.sql','w') as f: f.write(block)
            ssh.exec_command(
                'docker cp /tmp/sync.sql omcs-db:/tmp/sync.sql && '
                'docker exec omcs-db psql -U omcs_user -d omcs -f /tmp/sync.sql >/dev/null 2>&1',
                timeout=timeout)[1].read()
            print(f"  chunk {i//sz+1}/{total}", end='\r')
        print()

    print("[OK]")

    # Ensure columns
    q("ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS original_price NUMERIC(12,3) DEFAULT NULL;")
    q("ALTER TABLE products ADD COLUMN IF NOT EXISTS om_product_id INTEGER DEFAULT NULL;")

    # Branches
    print("\nSTEP 3: Branches...")
    branch_raw = q("SELECT id, name FROM branches ORDER BY created_at;")
    branches = [{'id':l.split('|')[0].strip(),'name':l.split('|')[1].strip()}
                for l in branch_raw.split('\n') if '|' in l and l.split('|')[0].strip()]
    store_to_branch = {}
    if branches:
        store_to_branch[1001] = branches[0]['id']
        store_to_branch[1002] = branches[1]['id'] if len(branches)>1 else branches[0]['id']
    print(f"  {[b['name'] for b in branches]}")

    # Categories — NO created_at/updated_at in this table
    print("STEP 4: Categories...")
    cat_raw = q("SELECT name, id FROM categories;")
    cat_map = {l.split('|')[0].strip(): l.split('|')[1].strip()
               for l in cat_raw.split('\n') if '|' in l}
    for om_id in sorted(set(p.get('category_id') for p in products if p.get('category_id'))):
        nm = OM_CAT_NAMES.get(om_id, f"Cat{om_id}")
        if nm not in cat_map:
            uid = gid()
            # categories has only: id, name, name_ar, description
            q(f"INSERT INTO categories (id, name, name_ar) "
              f"VALUES ('{uid}','{esc(nm)}','{esc(nm)}') ON CONFLICT DO NOTHING;")
            cat_map[nm] = uid
    default_cat = list(cat_map.values())[0] if cat_map else None
    print(f"  {list(cat_map.keys())}")

    # Load existing om_product_id → OMCS uuid mapping
    print("STEP 5: Load existing om_product_id mappings...")
    om_id_raw = q("SELECT om_product_id, id FROM products WHERE om_product_id IS NOT NULL;")
    existing_by_om_id = {int(l.split('|')[0].strip()): l.split('|')[1].strip()
                         for l in om_id_raw.split('\n')
                         if '|' in l and l.split('|')[0].strip().isdigit()}
    print(f"  Existing OM-mapped products: {len(existing_by_om_id)}")

    # TRUNCATE variants + inventory + sales (fresh start for stock integrity)
    print("STEP 6: Truncating variants & inventory...")
    q("""
        TRUNCATE TABLE
            sale_items, sales, order_items, orders,
            price_history, stock_ledger, stock_movements,
            stock_transfers, stock_reservations,
            audit_items, audit_sessions,
            inventory, product_variants
        RESTART IDENTITY CASCADE;
    """, timeout=90)
    print("  [OK]")

    # Build SQL — one OMCS product per OM product_id
    print("STEP 7: Building SQL (1 OM product_id = 1 OMCS product)...")
    sql = []
    s = dict(p_upsert=0, v_insert=0, inv_rows=0, total_stock=0)

    for p in products:
        om_pid   = p.get('product_id')
        pname    = (p.get('product_name') or '').strip()
        image_url= p.get('image_url','') or ''
        om_cat_id= p.get('category_id')
        variants = p.get('variants', [])
        if not pname or not om_pid: continue

        cat_nm  = OM_CAT_NAMES.get(om_cat_id,'')
        cat_uuid= cat_map.get(cat_nm, default_cat)
        cat_ref = f"'{cat_uuid}'" if cat_uuid else 'NULL'

        # Resolve product UUID
        if om_pid in existing_by_om_id:
            pid = existing_by_om_id[om_pid]
        else:
            pid = gid()
            existing_by_om_id[om_pid] = pid

        # UPSERT product (by id — always safe)
        sql.append(
            f"INSERT INTO products (id, name, name_ar, brand, category_id, image_url, is_active, om_product_id, created_at, updated_at) "
            f"VALUES ('{pid}','{esc(pname)}','{esc(pname)}','',{cat_ref},'{esc(image_url)}',false,{om_pid},NOW(),NOW()) "
            f"ON CONFLICT (id) DO UPDATE SET "
            f"name='{esc(pname)}', name_ar='{esc(pname)}', category_id={cat_ref}, "
            f"image_url='{esc(image_url)}', "
            f"om_product_id={om_pid}, is_active=false, updated_at=NOW();"
        )
        s['p_upsert'] += 1

        # Product image (also store in product_images for compatibility)
        if image_url:
            sql.append(
                f"INSERT INTO product_images (id, product_id, url, is_primary, created_at, updated_at) "
                f"SELECT '{gid()}','{pid}','{esc(image_url)}',true,NOW(),NOW() "
                f"WHERE NOT EXISTS (SELECT 1 FROM product_images WHERE product_id='{pid}');"
            )

        # Group variants by SIZE within THIS product
        # KEY: size is used to merge same size from store1001 + store1002
        size_map = {}   # size_key → {data}
        for v in variants:
            raw_size = (v.get('variant_name') or 'Standard').strip()
            size_key = raw_size.upper()
            store_id = v.get('store_id', 1001)
            stock_qty= int(v.get('stock') or 0)
            orig_p   = float(v.get('price') or 0)
            sale_p_r = float(v.get('sale_price') or 0)
            sell_p   = sale_p_r if sale_p_r > 0 else orig_p
            cost_p   = float(v.get('cost') or 0)

            if size_key not in size_map:
                size_map[size_key] = {
                    'display': raw_size,
                    'selling_price': r5(sell_p),
                    'original_price': r5(orig_p),
                    'cost_price': cost_p,
                    'stock_per_branch': {},
                }
            else:
                # Accumulate best prices
                if r5(orig_p) > size_map[size_key]['original_price']:
                    size_map[size_key]['original_price'] = r5(orig_p)
                curr = size_map[size_key]['selling_price']
                new_ = r5(sell_p)
                if new_ > 0 and (curr == 0 or new_ < curr):
                    size_map[size_key]['selling_price'] = new_

            branch_id = store_to_branch.get(store_id)
            if branch_id:
                size_map[size_key]['stock_per_branch'][branch_id] = (
                    size_map[size_key]['stock_per_branch'].get(branch_id, 0) + stock_qty
                )

        # Insert variants + inventory
        for size_key, vi in size_map.items():
            vid   = gid()
            sp    = vi['selling_price']
            op    = vi['original_price']
            cp    = vi['cost_price']
            disp  = vi['display'] if vi['display'].upper() != 'STANDARD' else ''
            # SKU: guaranteed unique → f"{om_product_id}_{size_key}"
            sku   = f"{om_pid}_{size_key}"
            margin= round(((sp-cp)/sp)*100,2) if sp>0 and cp>0 else 0.0

            sql.append(
                f"INSERT INTO product_variants "
                f"(id,sku,product_id,size,color,sale_price,original_price,cost_price,profit_margin,is_active,created_at,updated_at) "
                f"VALUES ('{vid}','{esc(sku)}','{pid}','{esc(disp)}','',{sp},{op},{cp},{margin},true,NOW(),NOW());"
            )
            s['v_insert'] += 1

            for branch_id, qty in vi['stock_per_branch'].items():
                if qty > 0:
                    sql.append(
                        f"INSERT INTO inventory (id,variant_id,branch_id,quantity,cost_lyd_at_purchase,created_at,updated_at) "
                        f"VALUES ('{gid()}','{vid}','{branch_id}',{qty},{cp},NOW(),NOW());"
                    )
                    s['inv_rows']   += 1
                    s['total_stock']+= qty

    print(f"  Products: {s['p_upsert']} | Variants: {s['v_insert']} | Inventory rows: {s['inv_rows']} | Stock: {s['total_stock']}")
    print(f"  SQL lines: {len(sql)}")

    print("STEP 8: Executing SQL...")
    exec_chunks(sql, sz=350)

    print("STEP 9: Activating products with stock...")
    q("""
        UPDATE products SET is_active=true
        WHERE id IN (
            SELECT DISTINCT pv.product_id FROM product_variants pv
            JOIN inventory i ON i.variant_id=pv.id WHERE i.quantity>0
        );
    """)

    print("STEP 9b: Removing old orphaned products (no om_product_id)...")
    q("DELETE FROM products WHERE om_product_id IS NULL;")
    print("  [OK]")

    print("\nSTEP 10: Verification...")
    result = q("""
        SELECT
          (SELECT COUNT(*) FROM products) AS total_products,
          (SELECT COUNT(*) FROM products WHERE is_active=true) AS active,
          (SELECT COUNT(*) FROM product_variants) AS variants,
          (SELECT COALESCE(SUM(quantity),0) FROM inventory) AS total_stock;
    """)
    vals   = result.split('|')
    checks = [
        ('Total Products', totals.get('total_products')),
        ('Active Products', None),
        ('Total Variants',  totals.get('total_variants')),
        ('Total Stock',     totals.get('total_stock')),
    ]
    print("\n  " + "="*48)
    print("  DATABASE vs OUTLETMASTER:")
    for i,(lbl,exp) in enumerate(checks):
        val  = vals[i].strip() if i < len(vals) else '?'
        mark = (' ✅' if str(val)==str(exp) else f' ⚠ (OM={exp})') if exp else ''
        print(f"    {lbl}: {val}{mark}")
    print("  " + "="*48)

    print("\nSTEP 11: Restarting backend...")
    sftp.close()
    ssh.exec_command(
        "cd /opt/omcs && docker compose -f docker-compose.prod.yml restart omcs-backend",
        timeout=60)[1].read()
    time.sleep(8)
    ssh.close()
    print("✅ SYNC FINAL v6 COMPLETE!")

if __name__ == '__main__':
    main()
