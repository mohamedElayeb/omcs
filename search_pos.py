import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

with open("frontend/src/app/pos/page.tsx", "r", encoding="utf-8") as f:
    lines = f.readlines()

count = 0
for i, line in enumerate(lines):
    if "selectedProduct" in line and ("variants" in line or "map" in line or "&&" in line):
        print(f"Line {i+1}: {line.strip()}")
        start = max(0, i-3)
        end = min(len(lines), i+12)
        print("=== CONTEXT ===")
        for j in range(start, end):
            print(f"{j+1}: {lines[j].rstrip()}")
        print("===============")
        count += 1
        if count > 10:
            break
