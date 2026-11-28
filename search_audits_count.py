import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

with open("frontend/src/app/audits/page.tsx", "r", encoding="utf-8") as f:
    lines = f.readlines()

for i, line in enumerate(lines):
    if "confirm" in line or "إلغاء" in line:
        print(f"Line {i+1}: {line.strip()}")
