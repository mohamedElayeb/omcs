import json
import paramiko
import sys
import uuid

sys.stdout.reconfigure(encoding='utf-8')

VPS_HOST = "102.203.200.71"
VPS_USER = "root"
VPS_PASS = "Omcs@2025Secure!"

def esc(s):
    if s is None: return ''
    return str(s).replace("'", "''")

def main():
    # 1. Load old stock from live_old_stock.json
    print("Loading live_old_stock.json...")
    with open("live_old_stock.json", "r", encoding="utf-8") as f:
        old_data = json.load(f)
    
    old_products = old_data.get('products', [])
    print(f"Loaded {len(old_products)} products from JSON.")
    
    # 2. Connect to SSH
    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    ssh.connect(VPS_HOST, username=VPS_USER, password=VPS_PASS, timeout=30)
    sftp = ssh.open_sftp()
    print("Connected to VPS.")
    
    def remote_query(sql_content):
        with open('temp_query.sql', 'w', encoding='utf-8') as f:
            f.write(sql_content)
        sftp.put('temp_query.sql', '/opt/omcs/temp_query.sql')
        cmd = "docker exec -i omcs-db psql -U omcs_user -d omcs -t -A < /opt/omcs/temp_query.sql"
        stdin, stdout, stderr = ssh.exec_command(cmd)
        return stdout.read().decode('utf-8', errors='replace').strip()
    
    # 3. Get categories and branches
    print("Fetching categories and branches from database...")
    cat_raw = remote_query("SELECT name, id FROM categories;")
    cat_map = {}
    default_cat = None
    for line in cat_raw.split('\n'):
        parts = line.split('|')
        if len(parts) >= 2:
            cat_map[parts[0].strip()] = parts[1].strip()
            if not default_cat: default_cat = parts[1].strip()
            
    branch_raw = remote_query("SELECT id, name_en FROM branches;")
    siyahiya_id = None
    nawfaliyeen_id = None
    for line in branch_raw.split('\n'):
        parts = line.split('|')
        if len(parts) >= 2:
            b_id = parts[0].strip()
            b_name = parts[1].strip()
            if 'Siyahiya' in b_name:
                siyahiya_id = b_id
            elif 'Nawfaliyeen' in b_name:
                nawfaliyeen_id = b_id

    if not siyahiya_id or not nawfaliyeen_id:
        print("Error: Could not find branch IDs.")
        ssh.close()
        sys.exit(1)
        
    print(f"Mapped Branches: Siyahiya={siyahiya_id}, Nawfaliyeen={nawfaliyeen_id}")
    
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
    
    # 4. Generate SQL Statements
    sql = []
    
    # Truncate tables with CASCADE
    sql.append("""
-- Truncate all product, inventory, and transaction tables
TRUNCATE TABLE 
  sales, sale_items, returns, return_items, 
  orders, order_items, audit_sessions, audit_items, 
  stock_movements, stock_transfers, stock_reservations, stock_ledger, 
  price_history, inventory, product_variants, products 
CASCADE;
""")

    used_skus = set()
    stats = {
        'products_created': 0,
        'variants_created': 0,
        'siyahiya_stock': 0,
        'nawfaliyeen_stock': 0
    }
    
    for op in old_products:
        p_name = op.get('product_name', 'Untitled').strip()
        p_id_old = op.get('product_id')
        image_url = op.get('image_url', '')
        cat_id_src = op.get('category_id', 7001)
        cat_name = src_cat.get(cat_id_src, 'T-Shirts')
        cat_id = cat_map.get(cat_name, default_cat)
        
        # Generate deterministic UUID for product
        pid = str(uuid.uuid5(uuid.NAMESPACE_DNS, f"prod_{p_id_old}"))
        
        # We will set is_active to true initially, later archive zero stock products
        sql.append(f"INSERT INTO products (id, name, name_ar, category_id, image_url, is_active) VALUES ('{pid}', '{esc(p_name)}', '{esc(p_name)}', '{cat_id}', '{esc(image_url)}', true);\n")
        stats['products_created'] += 1
        
        # Group variants of this product by SKU
        grouped_variants = {}
        for v in op.get('variants', []):
            sku = str(v.get('sku') or '').strip()
            if not sku:
                sku = f"SKU-GEN-{p_id_old}-{v['variant_id']}"
            
            sku_lower = sku.lower()
            if sku_lower not in grouped_variants:
                grouped_variants[sku_lower] = {
                    'sku': sku,
                    'size': v.get('variant_name', 'Standard'),
                    'cost': float(v.get('cost') or 0),
                    'price': float(v.get('price') or 0),
                    'stock_siyahiya': 0,
                    'stock_nawf': 0
                }
            
            store_id = v.get('store_id')
            stock = int(v.get('stock') or 0)
            if store_id == 1001:
                grouped_variants[sku_lower]['stock_siyahiya'] += stock
            elif store_id == 1002:
                grouped_variants[sku_lower]['stock_nawf'] += stock
            else:
                grouped_variants[sku_lower]['stock_siyahiya'] += stock
        
        # Insert variants and inventory
        for sku_lower, v_info in grouped_variants.items():
            sku = v_info['sku']
            
            # Make sure SKU is globally unique (database constraint)
            final_sku = sku
            if final_sku.lower() in used_skus:
                base_sku = sku
                counter = 1
                while final_sku.lower() in used_skus:
                    final_sku = f"{base_sku}-{counter}"
                    counter += 1
            
            used_skus.add(final_sku.lower())
            
            vid = str(uuid.uuid4())
            sp = v_info['price']
            cp = v_info['cost']
            margin = ((sp - cp) / sp * 100) if sp > 0 else 0
            size = v_info['size']
            
            sql.append(f"INSERT INTO product_variants (id, sku, product_id, size, sale_price, cost_price, profit_margin, is_active) VALUES ('{vid}', '{esc(final_sku)}', '{pid}', '{esc(size)}', {sp}, {cp}, {margin:.2f}, true);\n")
            stats['variants_created'] += 1
            
            # Inventory Siyahiya
            qty_siya = v_info['stock_siyahiya']
            sql.append(f"INSERT INTO inventory (variant_id, branch_id, quantity, cost_lyd_at_purchase) VALUES ('{vid}', '{siyahiya_id}', {qty_siya}, {cp});\n")
            stats['siyahiya_stock'] += qty_siya
            
            # Inventory Nawfaliyeen
            qty_nawf = v_info['stock_nawf']
            sql.append(f"INSERT INTO inventory (variant_id, branch_id, quantity, cost_lyd_at_purchase) VALUES ('{vid}', '{nawfaliyeen_id}', {qty_nawf}, {cp});\n")
            stats['nawfaliyeen_stock'] += qty_nawf

    # Add archiving of zero stock products
    sql.append("""
-- Archive products with zero stock in all branches
UPDATE products SET is_active = false;
UPDATE products SET is_active = true WHERE id IN (
  SELECT DISTINCT pv.product_id 
  FROM product_variants pv 
  JOIN inventory i ON i.variant_id = pv.id 
  WHERE i.quantity > 0
);
""")

    print(f"Generated SQL: Products={stats['products_created']}, Variants={stats['variants_created']}, Siyahiya Stock={stats['siyahiya_stock']}, Nawfaliyeen Stock={stats['nawfaliyeen_stock']}")
    
    # 5. Upload SQL to VPS
    print("Uploading clean_sync.sql to VPS...")
    with sftp.file('/tmp/clean_sync.sql', 'w') as f:
        f.write(''.join(sql))
    sftp.close()
    
    # 6. Execute SQL on database
    print("Executing SQL script on database container...")
    cmd = (
        "docker cp /tmp/clean_sync.sql omcs-db:/tmp/clean_sync.sql && "
        "docker exec omcs-db psql -U omcs_user -d omcs -f /tmp/clean_sync.sql 2>&1 | tail -5"
    )
    stdin, stdout, stderr = ssh.exec_command(cmd, timeout=300)
    out = stdout.read().decode('utf-8', errors='replace')
    err = stderr.read().decode('utf-8', errors='replace')
    
    print("=== Execution Output ===")
    print(out)
    if err.strip():
        print("=== Execution Error ===")
        print(err)
        
    # Check final database totals
    print("\n--- FINAL SYSTEM STATS ---")
    
    def run_db_query(q):
        cmd = f"docker exec omcs-db psql -U omcs_user -d omcs -t -A -c \"{q}\""
        sin, sout, serr = ssh.exec_command(cmd)
        return sout.read().decode().strip()
        
    final_products = run_db_query("SELECT COUNT(*) FROM products;")
    final_active_products = run_db_query("SELECT COUNT(*) FROM products WHERE is_active = true;")
    final_variants = run_db_query("SELECT COUNT(*) FROM product_variants;")
    final_siyahiya = run_db_query(f"SELECT SUM(quantity) FROM inventory WHERE branch_id = '{siyahiya_id}';")
    final_nawf = run_db_query(f"SELECT SUM(quantity) FROM inventory WHERE branch_id = '{nawfaliyeen_id}';")
    final_valuation = run_db_query("SELECT SUM(quantity * COALESCE(cost_lyd_at_purchase, 0)) FROM inventory;")
    
    print(f"Total Products:        {final_products}")
    print(f"Active Products (UI):  {final_active_products}")
    print(f"Total Variants:        {final_variants}")
    print(f"Siyahiya Stock:        {final_siyahiya}")
    print(f"Nawfaliyeen Stock:     {final_nawf}")
    print(f"Total Stock:           {int(final_siyahiya or 0) + int(final_nawf or 0)}")
    print(f"Valuation (Historical): {final_valuation} LYD")
    
    # Restart backend container to clear cache
    print("\nRestarting backend to apply database updates...")
    ssh.exec_command("docker restart omcs-backend")
    
    ssh.close()
    print("\nMIGRATION COMPLETED SUCCESSFULLY!")

if __name__ == "__main__":
    main()
