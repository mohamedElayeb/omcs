import re

file_path = r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\pos\page.tsx'
with open(file_path, 'r', encoding='utf-8') as f:
    content = f.read()

matches = re.findall(r'className=["\']btn\s+[^"\']+["\']', content)
for m in set(matches):
    print(m)
