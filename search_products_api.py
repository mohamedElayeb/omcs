with open(r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\barcodes\page.tsx', 'r', encoding='utf-8') as f:
    lines = f.readlines()

print("Occurrences of productsApi in page.tsx:")
for i, line in enumerate(lines):
    if 'productsapi' in line.lower():
        print(f"L{i+1}: {line.strip()}")
