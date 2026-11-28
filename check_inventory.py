import paramiko
import sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect("102.203.200.71", username="root", password="Omcs@2025Secure!", timeout=30)

# Query constraints/indexes for inventory table
sin, sout, serr = ssh.exec_command(
    "docker exec omcs-db psql -U omcs_user -d omcs -c "
    "\"SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'inventory'::regclass;\"",
    timeout=15
)
print("=== Inventory constraints ===")
print(sout.read().decode('utf-8', errors='replace'))

# Check columns
sin, sout, serr = ssh.exec_command(
    "docker exec omcs-db psql -U omcs_user -d omcs -c "
    "\"SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'inventory';\"",
    timeout=15
)
print("=== Inventory columns ===")
print(sout.read().decode('utf-8', errors='replace'))

ssh.close()
