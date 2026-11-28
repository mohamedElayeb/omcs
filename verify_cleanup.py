import paramiko
import sys

# Ensure stdout handles unicode
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(HOST, username=USER, password=PASS, timeout=30)

def query(sql):
    cmd = f"docker exec omcs-db psql -U omcs_user -d omcs -c \"{sql}\""
    stdin, stdout, stderr = ssh.exec_command(cmd)
    return stdout.read().decode('utf-8', errors='replace').strip()

print("=== CHECKING NON-NUMERIC SKUs ===")
non_numeric_count = query("SELECT COUNT(*) FROM product_variants WHERE sku !~ '^[0-9]+$';")
print(f"Variants with non-numeric SKUs: {non_numeric_count}")

print("\n=== CHECKING DUPLICATE VARIANTS ===")
duplicate_variants = query("""
SELECT product_id, COALESCE(size, '') as size, COALESCE(color, '') as color, COUNT(*) 
FROM product_variants 
GROUP BY product_id, size, color 
HAVING COUNT(*) > 1;
""")
print(f"Duplicate variant groups:\n{duplicate_variants}")

print("\n=== CHECKING DUPLICATE INVENTORY RECORDS ===")
duplicate_inventory = query("""
SELECT variant_id, branch_id, COUNT(*) 
FROM inventory 
GROUP BY variant_id, branch_id 
HAVING COUNT(*) > 1;
""")
print(f"Duplicate inventory groups:\n{duplicate_inventory}")

ssh.close()
