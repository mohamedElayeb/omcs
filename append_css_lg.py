filepath = r"C:\Users\USER\.gemini\antigravity\scratch\omcs\frontend\src\app\globals.css"

css_to_append = """

/* Large Quantity Selector Pill for Forms (e.g. Exchange Rate) */
.qty-pill-lg {
    display: inline-flex !important;
    align-items: center !important;
    background: #13151a !important;
    border: 1px solid var(--border-color, #334155) !important;
    border-radius: 24px !important;
    padding: 6px 18px !important;
    gap: 12px !important;
    direction: ltr !important;
    width: 100% !important;
    max-width: 260px !important;
    justify-content: space-between !important;
    box-sizing: border-box !important;
    margin: 0 auto !important;
}

.qty-pill-input-lg {
    background: none !important;
    border: none !important;
    color: var(--gold, #fbbf24) !important;
    font-weight: 700 !important;
    font-size: 20px !important;
    width: 90px !important;
    text-align: center !important;
    padding: 0 !important;
    outline: none !important;
}

/* Hide standard HTML5 number input spinner for large inputs */
.qty-pill-input-lg::-webkit-outer-spin-button,
.qty-pill-input-lg::-webkit-inner-spin-button {
    -webkit-appearance: none;
    margin: 0;
}
.qty-pill-input-lg {
    -moz-appearance: textfield;
}
"""

try:
    with open(filepath, 'a', encoding='utf-8') as f:
        f.write(css_to_append)
    print("Large CSS successfully appended to globals.css")
except Exception as e:
    print(f"Error appending CSS: {e}")
