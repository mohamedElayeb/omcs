import json
import sys

sys.stdout.reconfigure(encoding='utf-8')

with open("frontend/messages/ar.json", "r", encoding="utf-8") as f:
    data = json.load(f)

# Find all keys under 'pos' containing discount
pos_data = data.get('pos', {})
for k, v in pos_data.items():
    if 'discount' in k.lower() or 'خصم' in v:
        print(f"ar.json [pos.{k}] : {v}")
