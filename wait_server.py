import paramiko, time, sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

for attempt in range(10):
    print(f"Attempt {attempt+1}/10...")
    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    try:
        ssh.connect('102.203.200.71', username='root', password='Omcs@2025Secure!', timeout=10)
        print("[OK] SERVER IS BACK!")
        si,so,se = ssh.exec_command('uptime', timeout=5)
        print("Uptime:", so.read().decode().strip())
        si,so,se = ssh.exec_command('docker ps -a --format "{{.Names}}: {{.Status}}"', timeout=10)
        print(so.read().decode())
        ssh.close()
        print("\nRun: python harden_server.py")
        sys.exit(0)
    except Exception as e:
        print(f"  Not ready yet: {type(e).__name__}")
        ssh.close()
    time.sleep(30)

print("\n[FAILED] Server did not come back after 5 minutes.")
print("Check your VPS control panel - it may need a different action.")
