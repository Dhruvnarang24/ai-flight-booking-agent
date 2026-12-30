"""
Currency conversion for the AI Flight Booking Agent.
Base currency: USD. Rates are approximate/static (no API needed).
"""

# Exchange rates vs USD (1 USD = X currency)
RATES = {
    "USD": {"rate": 1.0,       "symbol": "$",   "pdf_symbol": "$",    "name": "US Dollar"},
    "INR": {"rate": 83.5,      "symbol": "₹",   "pdf_symbol": "INR ", "name": "Indian Rupee"},
    "EUR": {"rate": 0.92,      "symbol": "€",   "pdf_symbol": "EUR ", "name": "Euro"},
    "GBP": {"rate": 0.79,      "symbol": "£",   "pdf_symbol": "GBP ", "name": "British Pound"},
    "AED": {"rate": 3.67,      "symbol": "AED", "pdf_symbol": "AED ", "name": "UAE Dirham"},
    "CAD": {"rate": 1.36,      "symbol": "CA$", "pdf_symbol": "CA$",  "name": "Canadian Dollar"},
    "AUD": {"rate": 1.53,      "symbol": "A$",  "pdf_symbol": "A$",   "name": "Australian Dollar"},
    "JPY": {"rate": 149.5,     "symbol": "¥",   "pdf_symbol": "JPY ", "name": "Japanese Yen"},
    "CNY": {"rate": 7.24,      "symbol": "¥",   "pdf_symbol": "CNY ", "name": "Chinese Yuan"},
    "SGD": {"rate": 1.34,      "symbol": "S$",  "pdf_symbol": "S$",   "name": "Singapore Dollar"},
    "HKD": {"rate": 7.82,      "symbol": "HK$", "pdf_symbol": "HK$",  "name": "Hong Kong Dollar"},
    "SAR": {"rate": 3.75,      "symbol": "SAR", "pdf_symbol": "SAR ", "name": "Saudi Riyal"},
    "QAR": {"rate": 3.64,      "symbol": "QAR", "pdf_symbol": "QAR ", "name": "Qatari Riyal"},
    "KWD": {"rate": 0.308,     "symbol": "KWD", "pdf_symbol": "KWD ", "name": "Kuwaiti Dinar"},
    "BHD": {"rate": 0.376,     "symbol": "BHD", "pdf_symbol": "BHD ", "name": "Bahraini Dinar"},
    "PKR": {"rate": 278.0,     "symbol": "PKR", "pdf_symbol": "PKR ", "name": "Pakistani Rupee"},
    "BDT": {"rate": 110.0,     "symbol": "BDT", "pdf_symbol": "BDT ", "name": "Bangladeshi Taka"},
    "MXN": {"rate": 17.2,      "symbol": "MX$", "pdf_symbol": "MX$",  "name": "Mexican Peso"},
    "BRL": {"rate": 4.97,      "symbol": "R$",  "pdf_symbol": "R$",   "name": "Brazilian Real"},
    "CHF": {"rate": 0.90,      "symbol": "CHF", "pdf_symbol": "CHF ", "name": "Swiss Franc"},
    "NZD": {"rate": 1.63,      "symbol": "NZ$", "pdf_symbol": "NZ$",  "name": "New Zealand Dollar"},
    "ZAR": {"rate": 18.6,      "symbol": "R",   "pdf_symbol": "ZAR ", "name": "South African Rand"},
    "MYR": {"rate": 4.72,      "symbol": "RM",  "pdf_symbol": "RM ",  "name": "Malaysian Ringgit"},
    "THB": {"rate": 35.1,      "symbol": "THB", "pdf_symbol": "THB ", "name": "Thai Baht"},
    "IDR": {"rate": 15600.0,   "symbol": "Rp",  "pdf_symbol": "Rp ",  "name": "Indonesian Rupiah"},
    "PHP": {"rate": 56.5,      "symbol": "PHP", "pdf_symbol": "PHP ", "name": "Philippine Peso"},
    "KRW": {"rate": 1325.0,    "symbol": "KRW", "pdf_symbol": "KRW ", "name": "South Korean Won"},
    "TRY": {"rate": 32.5,      "symbol": "TRY", "pdf_symbol": "TRY ", "name": "Turkish Lira"},
    "EGP": {"rate": 30.9,      "symbol": "EGP", "pdf_symbol": "EGP ", "name": "Egyptian Pound"},
    "NGN": {"rate": 1550.0,    "symbol": "NGN", "pdf_symbol": "NGN ", "name": "Nigerian Naira"},
}

# Keywords that map to a currency code
_KEYWORDS: dict[str, str] = {
    # INR
    "inr": "INR", "indian rupee": "INR", "rupee": "INR", "rupees": "INR",
    "rs": "INR", "₹": "INR", "indian price": "INR", "indian currency": "INR",
    "indian money": "INR", "india currency": "INR", "india price": "INR",
    "show in india": "INR", "indian": "INR",
    # EUR
    "eur": "EUR", "euro": "EUR", "euros": "EUR", "€": "EUR",
    # GBP
    "gbp": "GBP", "pound": "GBP", "pounds": "GBP", "british pound": "GBP",
    "sterling": "GBP", "£": "GBP",
    # AED
    "aed": "AED", "dirham": "AED", "dirhams": "AED", "uae dirham": "AED",
    "emirati": "AED",
    # CAD
    "cad": "CAD", "canadian dollar": "CAD", "canadian": "CAD", "ca$": "CAD",
    # AUD
    "aud": "AUD", "australian dollar": "AUD", "australian": "AUD", "a$": "AUD",
    # JPY
    "jpy": "JPY", "yen": "JPY", "japanese yen": "JPY",
    # CNY
    "cny": "CNY", "yuan": "CNY", "chinese yuan": "CNY", "rmb": "CNY",
    "renminbi": "CNY",
    # SGD
    "sgd": "SGD", "singapore dollar": "SGD", "s$": "SGD",
    # HKD
    "hkd": "HKD", "hong kong dollar": "HKD", "hk$": "HKD",
    # SAR
    "sar": "SAR", "riyal": "SAR", "riyals": "SAR", "saudi riyal": "SAR",
    # QAR
    "qar": "QAR", "qatari riyal": "QAR",
    # KWD
    "kwd": "KWD", "kuwaiti dinar": "KWD", "kuwait dinar": "KWD",
    # BHD
    "bhd": "BHD", "bahraini dinar": "BHD",
    # PKR
    "pkr": "PKR", "pakistani rupee": "PKR",
    # BDT
    "bdt": "BDT", "taka": "BDT",
    # MXN
    "mxn": "MXN", "mexican peso": "MXN", "peso": "MXN",
    # BRL
    "brl": "BRL", "real": "BRL", "brazilian real": "BRL",
    # CHF
    "chf": "CHF", "swiss franc": "CHF", "franc": "CHF",
    # NZD
    "nzd": "NZD", "new zealand dollar": "NZD",
    # USD (default)
    "usd": "USD", "dollar": "USD", "dollars": "USD", "$": "USD",
    "us dollar": "USD",
}


def detect_currency(text: str) -> str | None:
    """Return currency code if user mentioned one, else None."""
    text_lower = text.lower()
    # Sort by length descending so longer phrases match first (e.g. "canadian dollar" before "dollar")
    for keyword in sorted(_KEYWORDS.keys(), key=len, reverse=True):
        if keyword in text_lower:
            return _KEYWORDS[keyword]
    return None


def convert(usd_amount: float, to_currency: str) -> str:
    """Convert USD amount to target currency and return formatted string."""
    to_currency = to_currency.upper()
    info = RATES.get(to_currency, RATES["USD"])
    converted = usd_amount * info["rate"]
    if info["rate"] >= 100:
        formatted = f"{converted:,.0f}"
    else:
        formatted = f"{converted:,.2f}"
    return f"{info['symbol']}{formatted}"


def convert_pdf(usd_amount: float, to_currency: str) -> str:
    """Same as convert but uses PDF-safe ASCII symbol (no Unicode)."""
    to_currency = to_currency.upper()
    info = RATES.get(to_currency, RATES["USD"])
    converted = usd_amount * info["rate"]
    if info["rate"] >= 100:
        formatted = f"{converted:,.0f}"
    else:
        formatted = f"{converted:,.2f}"
    return f"{info['pdf_symbol']}{formatted}"


def get_currency_name(code: str) -> str:
    return RATES.get(code.upper(), RATES["USD"])["name"]
