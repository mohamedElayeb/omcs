import re
import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

filepath = r"C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\returns\page.tsx"
with open(filepath, 'r', encoding='utf-8') as f:
    lines = f.readlines()

for idx, line in enumerate(lines):
    if any(k in line for k in ["quantity", "qty", "Count", "qtyReturned", "quantityToReturn", "returnQty"]):
        if any(term in line for term in ["input", "button", "onClick", "onChange"]):
            print(f"Line {idx+1}: {line.strip()}")
