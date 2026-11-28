import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

filepath = r"C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\inventory\page.tsx"
with open(filepath, 'r', encoding='utf-8') as f:
    lines = f.readlines()

for idx, line in enumerate(lines):
    if "Restock" in line or "إجمالي" in line or "Enter quantity" in line or "restockQty" in line or "restockModal" in line:
        start = max(0, idx - 4)
        end = min(len(lines), idx + 5)
        print(f"--- Line {idx+1} ---")
        for j in range(start, end):
            print(f"{j+1}: {lines[j].strip()}")
        print("-" * 30)
