import paramiko
import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(HOST, username=USER, password=PASS, timeout=30)
sftp = ssh.open_sftp()

def run_sql_file(sql_content):
    with open('temp_query.sql', 'w', encoding='utf-8') as f:
        f.write(sql_content)
    sftp.put('temp_query.sql', '/opt/omcs/temp_query.sql')
    cmd = "docker exec -i omcs-db psql -U omcs_user -d omcs < /opt/omcs/temp_query.sql"
    stdin, stdout, stderr = ssh.exec_command(cmd)
    return stdout.read().decode('utf-8', errors='replace').strip()

print("--- SKU 1807 details after migration ---")
print(run_sql_file("""
SELECT p.id as product_id, p.name, v.sku, v.size, i.quantity, b.name_en
FROM product_variants v
JOIN products p ON v.product_id = p.id
JOIN inventory i ON i.variant_id = v.id
JOIN branches b ON i.branch_id = b.id
WHERE v.sku = '1807';
"""))

sftp.close()
ssh.close()
