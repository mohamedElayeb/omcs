import re

def search_file(filepath):
    print(f"\n--- Searching {filepath} ---")
    with open(filepath, 'r', encoding='utf-8') as f:
        lines = f.readlines()
    for idx, line in enumerate(lines):
        if 'imageUrl' in line or 'imgSrc' in line or '<img' in line:
            print(f"{idx+1}: {line.strip()}")

search_file(r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\products\page.tsx')
search_file(r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\pos\page.tsx')
