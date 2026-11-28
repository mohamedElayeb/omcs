import os
import re
import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

app_dir = r"C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend"
results = []
for root, dirs, files in os.walk(app_dir):
    for file in files:
        if file.endswith(".tsx"):
            filepath = os.path.join(root, file)
            try:
                with open(filepath, 'r', encoding='utf-8') as f:
                    content = f.read()
                if "إجمالي المخزون" in content or "Restock" in content or "Enter quantity" in content:
                    results.append(filepath)
            except Exception as e:
                pass

print("Matching files:")
for r in results:
    print(r)
