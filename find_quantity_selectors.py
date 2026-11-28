import re
import sys
import json

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

files = [
    r"C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\audits\page.tsx",
    r"C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\pos\page.tsx",
    r"C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\transfers\page.tsx",
    r"C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\returns\page.tsx",
]

results = {}

for filepath in files:
    results[filepath] = []
    try:
        with open(filepath, 'r', encoding='utf-8') as f:
            content = f.read()
            
        # Find all occurrences of buttons containing "+" or "-" that are likely quantity adjusters
        # Let's read by lines
        lines = content.split('\n')
        for idx, line in enumerate(lines):
            # Check for pattern of +/- quantity adjustment
            # e.g., onClick={() => updateQuantity(..., ... - 1)} or onClick={() => handleQuantity(..., -1)}
            # Or buttons displaying "+" or "-" and modifying some quantity
            if ("<button" in line) and any(op in line for op in ["+", "-", "qty", "quantity"]):
                # Get block of 5 lines around it
                start = max(0, idx - 4)
                end = min(len(lines), idx + 5)
                block = "\n".join([f"{j+1}: {lines[j]}" for j in range(start, end)])
                results[filepath].append({
                    "line_number": idx + 1,
                    "line": line.strip(),
                    "block": block
                })
    except Exception as e:
        print(f"Error reading {filepath}: {e}")

# Save to scratch folder
output_path = r"C:\Users\USER\.gemini\antigravity\scratch\quantity_blocks.json"
with open(output_path, 'w', encoding='utf-8') as f:
    json.dump(results, f, indent=4, ensure_ascii=False)

print(f"Saved blocks to {output_path}")
for filepath, blocks in results.items():
    print(f"{filepath}: {len(blocks)} matches found.")
