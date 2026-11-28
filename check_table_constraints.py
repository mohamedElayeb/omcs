import paramiko
import sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect("102.203.200.71", username="root", password="Omcs@2025Secure!", timeout=30)

tables = [
    'products', 'product_variants', 'inventory'
]

for table in tables:
    sql = f"""
    SELECT
        conname, pg_get_constraintdef(oid) 
    FROM pg_constraint 
    WHERE conrelid = '{table}'::regclass AND contype IN ('u', 'p');
    """
    sin, sout, serr = ssh.exec_command(
        f"docker exec omcs-db psql -U omcs_user -d omcs -c \"{sql}\"",
        timeout=15
    )
    print(f"=== {table} unique/primary constraints ===")
    print(sout.read().decode('utf-8', errors='replace').strip())

ssh.close()
