"""Check what barcodes look like in the DB vs what the scanner reads"""
import paramiko
import sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect("102.203.200.71", username="root", password="Omcs@2025Secure!", timeout=30)

# Check sample SKUs and see if they have barcodes
sin, sout, serr = ssh.exec_command(
    'docker exec omcs-db psql -U omcs_user -d omcs -c '
    '"SELECT pv.sku, pv.barcode, p.name FROM product_variants pv JOIN products p ON p.id = pv.product_id WHERE pv.barcode IS NOT NULL AND pv.barcode != \'\' LIMIT 15;"',
    timeout=15
)
print("=== SKUs with barcodes ===")
print(sout.read().decode('utf-8', errors='replace'))

# Also check columns
sin, sout, serr = ssh.exec_command(
    'docker exec omcs-db psql -U omcs_user -d omcs -c '
    '"SELECT column_name FROM information_schema.columns WHERE table_name = \'product_variants\' ORDER BY ordinal_position;"',
    timeout=15
)
print("=== Variant columns ===")
print(sout.read().decode('utf-8', errors='replace'))

# Sample SKUs
sin, sout, serr = ssh.exec_command(
    'docker exec omcs-db psql -U omcs_user -d omcs -c '
    '"SELECT sku, size, p.name FROM product_variants pv JOIN products p ON p.id = pv.product_id LIMIT 10;"',
    timeout=15
)
print("=== Sample SKUs ===")
print(sout.read().decode('utf-8', errors='replace'))

ssh.close()
