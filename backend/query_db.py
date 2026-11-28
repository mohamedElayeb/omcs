import os

filepath = r"C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\audits\page.tsx"

with open(filepath, 'r', encoding='utf-8', errors='ignore') as f:
    lines = f.readlines()

for idx, line in enumerate(lines):
    if 'api' in line.lower() or 'session' in line.lower() or 'status' in line.lower() or 'active' in line.lower():
        clean_line = line.encode('ascii', errors='replace').decode('ascii')
        print(f"Line {idx+1}: {clean_line.strip()}")
