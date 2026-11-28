import json
import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

with open(r"C:\Users\USER\.gemini\antigravity\scratch\quantity_blocks.json", 'r', encoding='utf-8') as f:
    data = json.load(f)

for file, blocks in data.items():
    print(f"\n=========================================\nFILE: {file}\n=========================================")
    for block in blocks:
        line_num = block["line_number"]
        line = block["line"]
        # Filter blocks that are actually quantity increment/decrement layouts
        # e.g., if we see styling, +/- symbols, or updateQuantity calls
        if any(x in line for x in ["updateQuantity", "updateQty", "setQuantity", "handleQty", "handleQuantity", "qty", "quantity"]) or any(x in block["block"] for x in ["updateQuantity", "updateQty", "setQuantity", "handleQty", "handleQuantity", "qty", "quantity"]):
            print(f"--- Line {line_num} ---")
            print(block["block"])
            print("-" * 30)
