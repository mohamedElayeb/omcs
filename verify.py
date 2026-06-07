import paramiko, time
ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect("102.203.200.71", username="root", password="Omcs@2025Secure!")
i, o, e = ssh.exec_command('sleep 3 && curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/')
print(f"HTTP: {o.read().decode()}")
ssh.close()
