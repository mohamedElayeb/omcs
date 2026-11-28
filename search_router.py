import os

frontend_dir = r"C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend"
results = []
for root, dirs, files in os.walk(frontend_dir):
    for file in files:
        if file.endswith((".tsx", ".ts")):
            filepath = os.path.join(root, file)
            try:
                with open(filepath, 'r', encoding='utf-8') as f:
                    content = f.read()
                if "useRouter" in content:
                    results.append((filepath, "useRouter"))
                if "router.push" in content:
                    results.append((filepath, "router.push"))
            except Exception as e:
                pass

for res in results[:20]:
    print(f"{res[0]}: {res[1]}")
