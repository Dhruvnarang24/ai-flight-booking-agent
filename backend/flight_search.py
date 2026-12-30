import json
import os

# Load flights data once at import time
_DATA_PATH = os.path.join(os.path.dirname(__file__), "..", "data", "flights_data.json")

with open(_DATA_PATH, "r") as f:
    _DB = json.load(f)

_FLIGHTS = _DB["flights"]
_ALIASES = _DB["city_aliases"]


def _resolve_code(city: str) -> str | None:
    """Return the primary IATA code for a city name / alias / code."""
    city = city.strip().lower()
    # Direct code match (e.g. 'LAX')
    for flight in _FLIGHTS:
        if flight["from_code"].lower() == city or flight["to_code"].lower() == city:
            return city.upper()
    # Alias lookup
    codes = _ALIASES.get(city)
    if codes:
        return codes[0]
    # Partial match on city name stored in flight records
    for flight in _FLIGHTS:
        if city in flight["from"].lower():
            return flight["from_code"]
        if city in flight["to"].lower():
            return flight["to_code"]
    return None


def search_flights(origin: str, destination: str, passengers: int = 1) -> list[dict]:
    """Return matching flights sorted by economy price (cheapest first)."""
    orig_code = _resolve_code(origin.strip().lower())
    dest_code = _resolve_code(destination.strip().lower())

    if not orig_code or not dest_code:
        return []

    matches = [
        f for f in _FLIGHTS
        if f["from_code"].upper() == orig_code.upper()
        and f["to_code"].upper() == dest_code.upper()
        and f["seats_economy"] >= passengers
    ]

    return sorted(matches, key=lambda x: x["price_economy"])


def format_flight_list(flights: list[dict], passengers: int = 1, currency: str = "USD") -> str:
    """Format a list of flights into a readable chat message."""
    from currency import convert
    if not flights:
        return ""

    lines = []
    for i, f in enumerate(flights, 1):
        price_str = convert(f["price_economy"], currency)
        total_str = convert(f["price_economy"] * passengers, currency)
        lines.append(
            f"{i}. ✈️ <b>Flight {f['flight_number']}</b><br>"
            f"   🕐 {f['departure']} → {f['arrival']} &nbsp;|&nbsp; {f['duration']}<br>"
            f"   💺 {f['stops']} &nbsp;|&nbsp; {f['aircraft']}<br>"
            f"   🍽️ {f['meal']}<br>"
            f"   💰 <b>{price_str}/person</b>"
            + (f" &nbsp; (Total: <b>{total_str}</b> for {passengers} passengers)" if passengers > 1 else "")
        )

    return "<br><br>".join(lines)
