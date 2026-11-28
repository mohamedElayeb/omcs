import paramiko
import sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect("102.203.200.71", username="root", password="Omcs@2025Secure!", timeout=30)

tables = [
    'sale_items', 'return_items', 'order_items', 'price_history', 
    'stock_movements', 'stock_transfers', 'stock_reservations', 'stock_ledger', 'inventory'
]

tables_str = ", ".join([f"'{t}'" for t in tables])
sql = f"SELECT tablename, indexname, indexdef FROM pg_indexes WHERE tablename IN ({tables_str}) AND indexdef LIKE '%UNIQUE%';"

sin, sout, serr = ssh.exec_command(
    f"docker exec omcs-db psql -U omcs_user -d omcs -c \"{sql}\"",
    timeout=15
)
print("=== Unique Indexes ===")
print(sout.read().decode('utf-8', errors='replace'))
ssh.close()
