import paramiko
import sys
import json

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

HOST = "102.203.200.71"
USER = "root"
PASS = "Omcs@2025Secure!"

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(HOST, username=USER, password=PASS, timeout=30)

# Run a node script inside the omcs-backend container to call the NestJS service directly
node_script = """
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('./dist/app.module');
const { InventoryService } = require('./dist/modules/inventory/inventory.service');

async function bootstrap() {
    const app = await NestFactory.createApplicationContext(AppModule);
    const service = app.get(InventoryService);
    
    // Call findAll for Siyahya branch
    const branchId = '15807df9-4a67-4a37-a320-fd3bce9d580a';
    const result = await service.findAll(branchId);
    
    // Find Armani items in the result
    const armaniItems = result.filter(item => 
        item.variant && item.variant.product && item.variant.product.name === 'Armani'
    );
    
    console.log(JSON.stringify(armaniItems, null, 2));
    await app.close();
}
bootstrap().catch(err => {
    console.error(err);
    process.exit(1);
});
"""

# Write node script to a file on the VPS
sftp = ssh.open_sftp()
with sftp.file('/tmp/test_service.js', 'w') as f:
    f.write(node_script)
sftp.close()

# Copy to backend container and execute
ssh.exec_command("docker cp /tmp/test_service.js omcs-backend:/app/test_service.js")
stdin, stdout, stderr = ssh.exec_command("docker exec omcs-backend node test_service.js")

out = stdout.read().decode('utf-8', errors='replace')
err = stderr.read().decode('utf-8', errors='replace')

print("=== service output ===")
print(out)
if err.strip():
    print("=== service error ===")
    print(err)

# Clean up
ssh.exec_command("docker exec omcs-backend rm test_service.js")
ssh.exec_command("rm /tmp/test_service.js")
ssh.close()
