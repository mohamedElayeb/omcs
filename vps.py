"""Run a shell command on the VPS. Password is read from env var VPS_PASS (never hardcoded)."""
import os, sys, paramiko
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

def connect():
    c = paramiko.SSHClient()
    c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    c.connect('102.203.200.71', port=int(os.environ.get('VPS_PORT', '22')), username='root',
              password=os.environ['VPS_PASS'], timeout=30, allow_agent=False, look_for_keys=False)
    return c

if __name__ == '__main__':
    c = connect()
    cmd = sys.argv[1]
    if cmd.endswith('.sh') and os.path.exists(cmd):
        cmd = open(cmd, encoding='utf-8').read().replace('\r\n', '\n')
    _, o, e = c.exec_command(cmd, timeout=1800)
    print(o.read().decode('utf-8', 'replace'))
    err = e.read().decode('utf-8', 'replace')
    if err: print('STDERR:', err)
    c.close()
