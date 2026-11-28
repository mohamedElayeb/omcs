with open(r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\audits\page.tsx', 'r', encoding='utf-8') as f:
    for line_num, line in enumerate(f, 1):
        if 'storage' in line.lower() or 'local' in line.lower():
            print(f"{line_num} | {line.strip()}")
