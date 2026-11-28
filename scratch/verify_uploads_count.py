import paramiko

HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(HOST, username=USER, password=PASS, timeout=30)
sftp = ssh.open_sftp()

try:
    files = sftp.listdir('/opt/omcs/backend/uploads')
    print(f"Total files in uploads: {len(files)}")
    print("Sample files:")
    for f in files[:20]:
        print(f" - {f}")
except Exception as e:
    print(f"Error: {e}")

sftp.close()
ssh.close()
