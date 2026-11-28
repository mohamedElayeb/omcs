filepath = r"C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\products\page.tsx"

with open(filepath, 'r', encoding='utf-8') as f:
    lines = f.readlines()

for i, line in enumerate(lines):
    if 'editproduct &&' in line.lower() or 'edit product' in line.lower():
        clean_line = line.encode('ascii', errors='replace').decode('ascii')
        print(f"Line {i+1}: {clean_line.strip()}")
