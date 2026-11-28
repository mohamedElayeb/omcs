import os

backend_dir = r"C:\Users\USER\.gemini\antigravity\scratch\omcs\backend"

for root, dirs, files in os.walk(backend_dir):
    for file in files:
        if file.endswith('.ts') or file.endswith('.js') or file.endswith('.json'):
            path = os.path.join(root, file)
            if 'node_modules' in path or 'dist' in path:
                continue
            with open(path, 'r', encoding='utf-8', errors='ignore') as f:
                content = f.read()
                if 'synchronize' in content or 'typeorm' in content.lower():
                    print(f"Found in {path}")
                    lines = content.split('\n')
                    for idx, line in enumerate(lines):
                        if 'synchronize' in line.lower() or 'typeorm' in line.lower():
                            clean_line = line.encode('ascii', errors='replace').decode('ascii')
                            print(f"  {idx+1}: {clean_line.strip()}")
