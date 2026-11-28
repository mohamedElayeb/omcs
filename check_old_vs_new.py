import requests
import paramiko
import json
import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

# 1. Fetch from Old System API
print("--- FETCHING OLD SYSTEM STATS ---")
old_token = "Bearer eyJhbGciOiJodHRwOi8vd3d3LnczLm9yZy8yMDAxLzA0L3htbGRzaWctbW9yZSNobWFjLXNoYTI1NiIsInR5cCI6IkpXVCJ9.eyJVc2VySWQiOiIxIiwiVXNlclJvbGVJZCI6IjMwMDEiLCJVc2VyU3RvcmFnZUlkIjoiMTAwMSIsImV4cCI6MTgwMjk2NTA1NiwiaXNzIjoiaHR0cHM6Ly9zdG9yZS50ZXBvY2xvdGhpbmcubHkiLCJhdWQiOiJodHRwczovL3N0b3JlLnRlcG9jbG90aGluZy5seSJ9.AND40ronM0Jv7SGBWPtaVMiWtMQdg_L3uC6_fDTmz6Q"
old_headers = {"accept": "application/json", "authorization": old_token, "Referer": "https://dash.outletmaster.ly/"}

try:
    res = requests.get("https://api.outletmaster.ly/api/products/stock?pageSize=5000&pageNumber=1", headers=old_headers)
    old_data = res.json()
    old_products_list = old_data.get('products', [])
    old_totals = old_data.get('totals', {})
    print(f"Old System Totals:")
    print(f"  Total Stock: {old_totals.get('totalItems')}")
    print(f"  Total Products: {old_totals.get('totalProducts')}")
    print(f"  Total Cost: {old_totals.get('totalCost')}")
    print(f"  Total Sale: {old_totals.get('totalPrice')}")
    
    # Store-specific totals in old system
    # store_id: 1001 = Siyahiya, 1002 = Nawfaliyeen
    old_siyahiya_stock = 0
    old_nawf_stock = 0
    for op in old_products_list:
        for ov in op.get('variants', []):
            if ov['store_id'] == 1001:
                old_siyahiya_stock += int(ov['stock'] or 0)
            elif ov['store_id'] == 1002:
                old_nawf_stock += int(ov['stock'] or 0)
    print(f"  Siyahiya Stock (Old): {old_siyahiya_stock}")
    print(f"  Nawfaliyeen Stock (Old): {old_nawf_stock}")
    print(f"  Sum stores stock (Old): {old_siyahiya_stock + old_nawf_stock}")

except Exception as e:
    print("Failed to fetch old stats:", e)

# 2. Fetch from New System Database via SSH
print("\n--- FETCHING NEW SYSTEM STATS ---")
HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
try:
    ssh.connect(HOST, username=USER, password=PASS, timeout=30)
    sftp = ssh.open_sftp()
    
    def run_sql(query):
        with open('temp_query.sql', 'w', encoding='utf-8') as f:
            f.write(query)
        sftp.put('temp_query.sql', '/opt/omcs/temp_query.sql')
        cmd = "docker exec -i omcs-db psql -U omcs_user -d omcs < /opt/omcs/temp_query.sql"
        stdin, stdout, stderr = ssh.exec_command(cmd)
        return stdout.read().decode('utf-8', errors='replace').strip()

    # Query active products
    print("New Database Totals:")
    db_totals = run_sql("""
    SELECT 
      (SELECT COUNT(*) FROM products) as total_products,
      (SELECT COUNT(DISTINCT p.id) FROM products p JOIN product_variants v ON v.product_id = p.id JOIN inventory i ON i.variant_id = v.id WHERE i.quantity > 0) as active_products,
      (SELECT COUNT(*) FROM product_variants) as total_variants,
      (SELECT SUM(quantity) FROM inventory) as total_stock,
      (SELECT SUM(quantity) FROM inventory WHERE branch_id = (SELECT id FROM branches WHERE name_en ILIKE '%Siyahiya%' LIMIT 1)) as siyahiya_stock,
      (SELECT SUM(quantity) FROM inventory WHERE branch_id = (SELECT id FROM branches WHERE name_en ILIKE '%Nawfaliyeen%' LIMIT 1)) as nawfaliyeen_stock,
      (SELECT SUM(quantity * COALESCE(cost_lyd_at_purchase, 0)) FROM inventory) as valuation_historical
    """)
    print(db_totals)
    
    sftp.close()
    ssh.close()
except Exception as e:
    print("Failed to fetch new stats:", e)
