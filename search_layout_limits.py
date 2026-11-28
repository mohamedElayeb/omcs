with open(r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\barcodes\page.tsx', 'r', encoding='utf-8') as f:
    content = f.read()

import re
print("Occurrences of max-height or maxheight:")
for m in re.finditer(r'max-?height', content, re.IGNORECASE):
    start = max(0, m.start() - 40)
    end = min(len(content), m.end() + 40)
    print(content[start:end].strip())

print("\nOccurrences of overflow:")
for m in re.finditer(r'overflow', content, re.IGNORECASE):
    start = max(0, m.start() - 40)
    end = min(len(content), m.end() + 40)
    print(content[start:end].strip())
