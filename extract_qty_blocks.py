import re
import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

files_to_check = [
    r"C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\audits\page.tsx",
    r"C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\pos\page.tsx",
    r"C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\transfers\page.tsx",
    r"C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\returns\page.tsx",
]

for filepath in files_to_check:
    print(f"\n=========================================\nFILE: {filepath}\n=========================================")
    try:
        with open(filepath, 'r', encoding='utf-8') as f:
            lines = f.readlines()
        
        # Search for buttons containing "+" or "-" near "qty" or "quantity"
        for i, line in enumerate(lines):
            # If line has "+" or "-" in a button or click handler modifying quantity
            if any(term in line for term in ["+", "-", "qty", "quantity", "Quantity", "Qty"]):
                # Let's check context: if it looks like a button or input or flex container
                if any(x in line for x in ["<button", "<input", "onClick", "onChange"]):
                    # print line and surrounding 2 lines
                    start = max(0, i-3)
                    end = min(len(lines), i+4)
                    print(f"--- Line {i+1} ---")
                    for j in range(start, end):
                        print(f"{j+1}: {lines[j].strip()}")
                    print("-" * 20)
    except Exception as e:
        print(f"Error reading {filepath}: {e}")
