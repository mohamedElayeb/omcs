"""
Clean sync v2: Proper cascade delete + fresh insert.
Uses TRUNCATE CASCADE for fast deletion.
"""
import paramiko
import json
import requests
import time
import uuid

VPS_HOST = "102.203.200.71"
VPS_USER = "root"
VPS_PASS = "Omcs@2025Secure!"
OM_TOKEN = "Bearer eyJhbGciOiJodHRwOi8vd3d3LnczLm9yZy8yMDAxLzA0L3htbGRzaWctbW9yZSNobWFjLXNoYTI1NiIsInR5cCI6IkpXVCJ9.eyJVc2VySWQiOiIxIiwiVXNlclJvbGVJZCI6IjMwMDEiLCJVc2VyU3RvcmFnZUlkIjoiMTAwMSIsImV4cCI6MTgwMjk2NTA1NiwiaXNzIjoiaHR0cHM6Ly9zdG9yZS50ZXBvY2xvdGhpbmcubHkiLCJhdWQiOiJodHRwczovL3N0b3JlLnRlcG9jbG90aGluZy5seSJ9.AND40ronM0Jv7SGBWPtaVMiWtMQdg_L3uC6_fDTmz6Q"

def esc(s):
    if s is None: return ''
    return str(s).replace("'", "''")

def main():
    # 1. Fetch
    print("Fetching stock from outletmaster API...")
    r = requests.get("https://api.outletmaster.ly/api/products/stock?",
                      headers={"accept":"application/json","authorization":OM_TOKEN,
                               "origin":"https://dash.outletmaster.ly","referer":"https://dash.outletmaster.ly/"},
                      timeout=30)
    r.raise_for_status()
    products = r.json().get('products', [])
    print(f"[OK] {len(products)} products fetched")
    
    # 2. Connect
    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    ssh.connect(VPS_HOST, username=VPS_USER, password=VPS_PASS, timeout=30)
    sftp = ssh.open_sftp()
    print("[OK] Connected")
    
    def remote_query(sql):
        with sftp.file('/tmp/q.sql','w') as f:
            f.write(sql)
        sin,sout,serr = ssh.exec_command('docker cp /tmp/q.sql omcs-db:/tmp/q.sql && docker exec omcs-db psql -U omcs_user -d omcs -t -A -f /tmp/q.sql', timeout=30)
        return sout.read().decode('utf-8',errors='replace').strip()
    
    # 3. Get categories and branches
    cat_raw = remote_query("SELECT name, id FROM categories;")
    cat_map = {}
    default_cat = None
    for line in cat_raw.split('\n'):
        parts = line.split('|')
        if len(parts) >= 2:
            cat_map[parts[0].strip()] = parts[1].strip()
            if not default_cat: default_cat = parts[1].strip()
    
    branch_raw = remote_query("SELECT id FROM branches;")
    branch_list = [b.strip() for b in branch_raw.split('\n') if b.strip()]
    store_to_branch = {
        1001: branch_list[0] if len(branch_list) > 0 else '',
        1002: branch_list[1] if len(branch_list) > 1 else branch_list[0],
    }
    
    src_cat = {
        7001: 'T-Shirts',
        7002: 'Shorts',
        7003: 'Jeans',
        7005: 'Jackets',
        7006: 'Jackets',
        7007: 'Cargo Pants',
        7008: 'Sweatpants',
        7009: 'Sneakers',
        7010: 'Bags',
    }
    
    # 4. Build SQL
    sql = []
    
    # TRUNCATE with CASCADE - fast and handles foreign keys
    sql.append("TRUNCATE TABLE inventory CASCADE;\n")
    sql.append("TRUNCATE TABLE product_variants CASCADE;\n")
    sql.append("TRUNCATE TABLE products CASCADE;\n")
    
    stats = {'products': 0, 'variants': 0, 'inventory': 0, 'total_qty': 0}
    used_skus = set()
    
    for p in products:
        pname = p.get('product_name','').strip()
        if not pname: continue
        
        image_url = p.get('image_url','')
        cat_id_src = p.get('category_id', 7001)
        cat_name = src_cat.get(cat_id_src, 'T-Shirts')
        cat_id = cat_map.get(cat_name, default_cat)
        
        pid = str(uuid.uuid4())
        sql.append(f"INSERT INTO products (id, name, name_ar, category_id, image_url) VALUES ('{pid}', '{esc(pname)}', '{esc(pname)}', '{cat_id}', '{esc(image_url)}');\n")
        stats['products'] += 1
        
        for v in p.get('variants', []):
            sku = v.get('sku','').strip()
            size = v.get('variant_name','Standard')
            stock = v.get('stock', 0)
            store_id = v.get('store_id', 1001)
            
            sp = float(v.get('sale_price',0) or 0)
            if sp == 0: sp = float(v.get('price',0) or 0)
            cp = float(v.get('cost',0) or 0)
            margin = ((sp - cp) / sp * 100) if sp > 0 else 0
            
            # Unique SKU
            final_sku = sku
            if sku in used_skus:
                final_sku = f"{sku}_{str(uuid.uuid4())[:4]}"
            used_skus.add(final_sku)
            
            vid = str(uuid.uuid4())
            sql.append(f"INSERT INTO product_variants (id, sku, product_id, size, sale_price, cost_price, profit_margin) VALUES ('{vid}', '{esc(final_sku)}', '{pid}', '{esc(size)}', {sp}, {cp}, {margin:.2f});\n")
            stats['variants'] += 1
            
            if stock > 0:
                bid = store_to_branch.get(store_id, branch_list[0])
                sql.append(f"INSERT INTO inventory (variant_id, branch_id, quantity, cost_lyd_at_purchase) VALUES ('{vid}', '{bid}', {stock}, {cp});\n")
                stats['inventory'] += 1
                stats['total_qty'] += stock
    
    print(f"\nProducts: {stats['products']}")
    print(f"Variants: {stats['variants']}")
    print(f"In-stock: {stats['inventory']}, Total qty: {stats['total_qty']}")
    print(f"SQL lines: {len(sql)}")
    
    # 5. Upload
    print("\nUploading SQL file...")
    with sftp.file('/tmp/sync_stock.sql', 'w') as f:
        f.write(''.join(sql))
    sftp.close()
    
    # 6. Execute directly on VPS (avoid SSH timeout)
    print("Executing on database...")
    sin,sout,serr = ssh.exec_command(
        'docker cp /tmp/sync_stock.sql omcs-db:/tmp/sync_stock.sql && '
        'docker exec omcs-db psql -U omcs_user -d omcs -f /tmp/sync_stock.sql 2>&1 | '
        'tail -3',
        timeout=180
    )
    out = sout.read().decode('utf-8', errors='replace')
    err = serr.read().decode('utf-8', errors='replace')
    print(f"Last output: {out}")
    if err: print(f"Stderr: {err[:200]}")
    
    # 7. Archive products with 0 stock
    print("Archiving zero-stock products...")
    sin,sout,serr = ssh.exec_command(
        'docker exec omcs-db psql -U omcs_user -d omcs -c "'
        'UPDATE products SET is_active = false; '
        'UPDATE products SET is_active = true WHERE id IN '
        '(SELECT DISTINCT pv.product_id FROM product_variants pv '
        'JOIN inventory i ON i.variant_id = pv.id WHERE i.quantity > 0);"',
        timeout=30
    )
    sout.read()
    
    # 8. Check counts
    sin,sout,serr = ssh.exec_command(
        'docker exec omcs-db psql -U omcs_user -d omcs -t -A -c '
        '"SELECT count(*) FROM products;" ',
        timeout=15
    )
    prod_count = sout.read().decode().strip()
    
    sin,sout,serr = ssh.exec_command(
        'docker exec omcs-db psql -U omcs_user -d omcs -t -A -c '
        '"SELECT count(*) FROM product_variants;" ',
        timeout=15
    )
    var_count = sout.read().decode().strip()
    
    sin,sout,serr = ssh.exec_command(
        'docker exec omcs-db psql -U omcs_user -d omcs -t -A -c '
        '"SELECT COALESCE(SUM(quantity),0) FROM inventory;" ',
        timeout=15
    )
    total_qty = sout.read().decode().strip()
    
    print(f"\n{'='*50}")
    print(f"  FINAL (CLEAN) DATABASE:")
    print(f"  Products:     {prod_count}")
    print(f"  Variants:     {var_count}")
    print(f"  Total qty:    {total_qty}")
    print(f"{'='*50}")
    
    # 8. Restart
    print("\nRestarting backend...")
    sin,sout,serr = ssh.exec_command("cd /opt/omcs && docker compose -f docker-compose.prod.yml restart omcs-backend", timeout=60)
    sout.read()
    time.sleep(8)
    print("[OK] Done! Stock is 100% fresh from outletmaster!")
    
    ssh.close()

if __name__ == "__main__":
    main()
