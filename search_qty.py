import os
import re

app_dir = r"C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app"
patterns = [
    r'[\-+]\s*1',
    r'quantity',
    r'qty',
    r'increment',
    r'decrement',
    r'\+\s*=',
    r'-\s*='
]

results = []
for root, dirs, files in os.walk(app_dir):
    for file in files:
        if file.endswith(".tsx"):
            filepath = os.path.join(root, file)
            try:
                with open(filepath, 'r', encoding='utf-8') as f:
                    content = f.read()
                # Check if it has buttons with + or - and some quantity state
                if ("+" in content or "-" in content) and ("quantity" in content or "qty" in content):
                    results.append(filepath)
            except Exception as e:
                pass

print("Files that might have quantity increment/decrement controls:")
for r in results:
    print(r)
