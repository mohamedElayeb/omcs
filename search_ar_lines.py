with open("frontend/messages/ar.json", "r", encoding="utf-8") as f:
    lines = f.readlines()

for i, line in enumerate(lines):
    if "saleDiscount" in line or "discountExceeded" in line:
        print(f"Line {i+1}: {line.strip()}")
