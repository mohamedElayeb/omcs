import sys

with open(r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\globals.css', 'r', encoding='utf-8') as f:
    lines = f.readlines()

print("Lines containing barcode:")
for i, line in enumerate(lines):
    if 'barcode' in line.lower():
        print(f"L{i+1}: {line.strip()}")
