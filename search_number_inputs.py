import re
import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

files = [
    r"C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\audits\page.tsx",
    r"C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\transfers\page.tsx",
    r"C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\returns\page.tsx",
    r"C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\pos\page.tsx",
]

for filepath in files:
    print(f"\n=========================================\nFILE: {filepath}\n=========================================")
    try:
        with open(filepath, 'r', encoding='utf-8') as f:
            lines = f.readlines()
        for idx, line in enumerate(lines):
            if "<input" in line and ('type="number"' in line or "type='number'" in line or "quantity" in line or "qty" in line or "count" in line):
                start = max(0, idx - 2)
                end = min(len(lines), idx + 3)
                print(f"--- Line {idx + 1} ---")
                for j in range(start, end):
                    print(f"{j+1}: {lines[j].strip()}")
                print("-" * 20)
    except Exception as e:
        print(f"Error: {e}")
