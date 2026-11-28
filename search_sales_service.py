import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

with open("backend/src/modules/sales/sales.service.ts", "r", encoding="utf-8") as f:
    lines = f.readlines()

for i, line in enumerate(lines):
    if "discount" in line.lower() or "percent" in line.lower() or "total" in line.lower():
        print(f"Line {i+1}: {line.strip()}")
