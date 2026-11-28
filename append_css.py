filepath = r"C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\globals.css"

css_to_append = """

/* Custom Quantity Selector Pill */
.qty-pill {
    display: inline-flex !important;
    align-items: center !important;
    background: #13151a !important;
    border: 1px solid var(--border-color, #334155) !important;
    border-radius: 20px !important;
    padding: 3px 10px !important;
    gap: 8px !important;
    direction: ltr !important;
    width: fit-content !important;
    box-sizing: border-box !important;
}

.qty-pill-btn {
    background: none !important;
    border: none !important;
    color: #94a3b8 !important;
    cursor: pointer !important;
    font-size: 16px !important;
    font-weight: bold !important;
    padding: 0 4px !important;
    user-select: none !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    transition: color 0.2s !important;
}

.qty-pill-btn:hover {
    color: #f8fafc !important;
}

.qty-pill-btn:disabled {
    color: #4b5563 !important;
    cursor: not-allowed !important;
}

.qty-pill-input {
    background: none !important;
    border: none !important;
    color: var(--gold, #fbbf24) !important;
    font-weight: 700 !important;
    font-size: 14px !important;
    width: 30px !important;
    text-align: center !important;
    padding: 0 !important;
    outline: none !important;
}

/* Hide standard HTML5 number input spinner */
.qty-pill-input::-webkit-outer-spin-button,
.qty-pill-input::-webkit-inner-spin-button {
    -webkit-appearance: none;
    margin: 0;
}
.qty-pill-input {
    -moz-appearance: textfield;
}
"""

try:
    with open(filepath, 'a', encoding='utf-8') as f:
        f.write(css_to_append)
    print("CSS successfully appended to globals.css")
except Exception as e:
    print(f"Error appending CSS: {e}")
