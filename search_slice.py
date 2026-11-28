with open(r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\barcodes\page.tsx', 'r', encoding='utf-8') as f:
    content = f.read()

print("Occurrences of slice:")
import re
for m in re.finditer(r'\bslice\b', content):
    start = max(0, m.start() - 40)
    end = min(len(content), m.end() + 40)
    print(f"Context: {content[start:end].strip()}")
