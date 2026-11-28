import sys

sys.stdout.reconfigure(encoding='utf-8')

with open("frontend/src/app/audits/page.tsx", "r", encoding="utf-8") as f:
    lines = f.readlines()

for i, line in enumerate(lines):
    if "showCreateModal &&" in line or "showScannerModal &&" in line:
        print(f"Line {i+1}: {line.strip()}")
        start = max(0, i-2)
        end = min(len(lines), i+25)
        print("=== CONTEXT ===")
        for j in range(start, end):
            print(f"{j+1}: {lines[j].rstrip()}")
        print("===============")
