import json
import sys

sys.stdout.reconfigure(encoding='utf-8')

with open("frontend/messages/en.json", "r", encoding="utf-8") as f:
    data = json.load(f)

pos_data = data.get('pos', {})
for k, v in pos_data.items():
    if 'discount' in k.lower() or 'disc' in k.lower():
        print(f"en.json [pos.{k}] : {v}")
