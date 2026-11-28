import json

# Update ar.json
with open("frontend/messages/ar.json", "r", encoding="utf-8") as f:
    ar_data = json.load(f)

ar_data['pos']['saleDiscount'] = "خصم البيع (د.ل)"
ar_data['pos']['discountExceeded'] = "⚠️ الخصم يتجاوز الحد المسموح به ({{maxValue}} د.ل). يلزم تصريح المدير."

with open("frontend/messages/ar.json", "w", encoding="utf-8") as f:
    json.dump(ar_data, f, indent=2, ensure_ascii=False)
print("Updated ar.json")

# Update en.json
with open("frontend/messages/en.json", "r", encoding="utf-8") as f:
    en_data = json.load(f)

en_data['pos']['saleDiscount'] = "Sale Discount (LYD)"
en_data['pos']['discountExceeded'] = "⚠️ Discount exceeds limit ({{maxValue}} LYD). Manager override required."

with open("frontend/messages/en.json", "w", encoding="utf-8") as f:
    json.dump(en_data, f, indent=2, ensure_ascii=False)
print("Updated en.json")
