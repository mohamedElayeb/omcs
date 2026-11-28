import os

def search_files(directory, query):
    matches = []
    for root, dirs, files in os.walk(directory):
        for file in files:
            if file.endswith('.tsx') or file.endswith('.ts'):
                path = os.path.join(root, file)
                try:
                    with open(path, 'r', encoding='utf-8') as f:
                        for line_num, line in enumerate(f, 1):
                            if query in line:
                                matches.append(f"{file}:{line_num} | {line.strip()}")
                except Exception:
                    pass
    return matches

print("--- search 'element' ---")
for m in search_files(r'C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src', 'element'):
    if '=' in m: # Only look for assignments
        print(m)
