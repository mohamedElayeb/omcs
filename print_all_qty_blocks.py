import json
import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

with open(r"C:\Users\USER\.gemini\antigravity\scratch\quantity_blocks.json", 'r', encoding='utf-8') as f:
    data = json.load(f)

for file, blocks in data.items():
    print(f"\n=========================================\nFILE: {file}\n=========================================")
    for block in blocks:
        # Check if the block has "+" or "-" or unicode minus "\u2212" in button tags or text
        block_text = block["block"]
        if (">+" in block_text or ">-" in block_text or ">\u2212" in block_text or ">-</" in block_text or ">+</" in block_text):
            print(f"--- Line {block['line_number']} ---")
            print(block_text)
            print("-" * 30)
