import re
import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

filepath = r"C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\returns\page.tsx"
with open(filepath, 'r', encoding='utf-8') as f:
    lines = f.readlines()

for idx, line in enumerate(lines):
    if "<input" in line or "onChange" in line or "onClick" in line:
        if any(term in line.lower() for term in ["qty", "quantity", "return", "item", "count", "number"]):
            print(f"Line {idx+1}: {line.strip()}")
