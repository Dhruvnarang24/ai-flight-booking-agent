"""
AI Flight Booking Agent — conversational booking agent.
Powered by Groq (Llama 3.1) for language understanding and extraction.
"""

import os
import json
import random
import string
from groq import Groq
from flight_search import search_flights, format_flight_list
from currency import detect_currency, convert, get_currency_name

# ---------------------------------------------------------------------------
# Groq setup — lazy init so dotenv loads first
# ---------------------------------------------------------------------------
_MODEL = "llama-3.1-8b-instant"   # fast + free on Groq
_CLIENT: Groq | None = None

def _get_client() -> Groq:
    global _CLIENT
    # Re-load .env so key changes take effect without full restart
    from dotenv import load_dotenv
    load_dotenv(override=True)
    api_key = os.environ.get("GROQ_API_KEY", "")
    if not api_key:
        raise RuntimeError("GROQ_API_KEY is not set. Copy backend/.env.example to backend/.env and add your key.")
    if _CLIENT is None:
        _CLIENT = Groq(api_key=api_key)
    return _CLIENT

_SYSTEM_PROMPT = (
    "You are a friendly AI Flight Booking Agent booking assistant. "
    "You understand English, Hindi, and Hinglish equally well. "
    "Always reply in the same language the user used. "
    "Be concise, warm, and professional. "
    "Never make up flight data — that is handled separately by the system."
)

# ---------------------------------------------------------------------------
# Core LLM helper
# ---------------------------------------------------------------------------

def _ask(messages: list[dict]) -> str:
    """Send messages to Groq and return response text."""
    try:
        resp = _get_client().chat.completions.create(
            model=_MODEL,
            messages=[{"role": "system", "content": _SYSTEM_PROMPT}] + messages,
            temperature=0.3,
            max_tokens=512,
        )
        return resp.choices[0].message.content.strip()
    except Exception as e:
        return f"I'm having trouble connecting right now. Please try again. ({str(e)[:60]})"


def _ask_json(prompt: str) -> str:
    """Ask Groq for a JSON-only response."""
    try:
        resp = _get_client().chat.completions.create(
            model=_MODEL,
            messages=[
                {"role": "system", "content": "You are a data extraction assistant. Return ONLY valid JSON, no markdown, no explanation."},
                {"role": "user", "content": prompt},
            ],
            temperature=0,
            max_tokens=400,
            response_format={"type": "json_object"},
        )
        return resp.choices[0].message.content.strip()
    except Exception:
        return "{}"

# ---------------------------------------------------------------------------
# Travel info extraction
# ---------------------------------------------------------------------------

def _extract_travel_info(text: str) -> dict:
    prompt = (
        f"Extract travel details from this message.\n"
        f"Message: \"{text}\"\n"
        f"Return JSON with keys: origin, destination, date, passengers (integer). "
        f"Use null for missing values."
    )
    try:
        return json.loads(_ask_json(prompt))
    except Exception:
        return {"origin": None, "destination": None, "date": None, "passengers": None}

# ---------------------------------------------------------------------------
# Passenger fields
# ---------------------------------------------------------------------------
PASSENGER_FIELDS = [
    ("full_name",       "Full name (as on passport)"),
    ("dob",             "Date of birth (DD/MM/YYYY)"),
    ("passport",        "Passport number"),
    ("nationality",     "Nationality"),
    ("seat_preference", "Seat preference — Window 🪟 or Aisle 🚪?"),
    ("meal_preference", "Meal preference — Veg 🥦, Non-Veg 🍗, or Vegan 🌱?"),
    ("email",           "Email address"),
    ("phone",           "Phone number"),
]


def _extract_passenger_details(msg: str, pax_num: int, total: int,
                                existing: dict, all_passengers: list) -> dict:
    already = [k for k, v in existing.items() if v]
    seat_ctx = ""
    if all_passengers:
        seat_ctx = "Seats already assigned: " + ", ".join(
            f"P{i+1}={p.get('seat_preference','?')}({p.get('seat_number','?')})"
            for i, p in enumerate(all_passengers)
        ) + ". "

    prompt = (
        f"Extract Passenger {pax_num} of {total} details from this message.\n"
        f"Message: \"{msg}\"\n"
        f"{seat_ctx}"
        f"Already collected: {already}. Skip these.\n"
        f"Rules:\n"
        f"- seat_preference: MUST be exactly 'Window' or 'Aisle' or null\n"
        f"  If user says 'beside P1'/'next to passenger 1'/'adjacent'/'same row':\n"
        f"  look at P1 seat and assign the OTHER type (Window->Aisle, Aisle->Window)\n"
        f"  Never store descriptive phrases.\n"
        f"- meal_preference: MUST be exactly 'Veg', 'Non-Veg', or 'Vegan' or null\n"
        f"- All other fields: string or null\n"
        f"Return JSON with keys: full_name, dob, passport, nationality, "
        f"seat_preference, meal_preference, email, phone."
    )
    try:
        return json.loads(_ask_json(prompt))
    except Exception:
        return {}


def _what_is_missing(pax: dict) -> list[str]:
    return [label for key, label in PASSENGER_FIELDS if not pax.get(key)]


def _assign_seat_number(seat_pref: str, pax_num: int) -> str:
    row = 10 + pax_num
    col = "A" if seat_pref and "window" in seat_pref.lower() else "C"
    return f"{row}{col}"


def _pnr() -> str:
    return "FB" + "".join(random.choices(string.ascii_uppercase + string.digits, k=6))

# ---------------------------------------------------------------------------
# Agent
# ---------------------------------------------------------------------------

class Agent:
    def __init__(self):
        self.state = "greeting"
        self.history: list[dict] = []
        self.travel_info: dict = {}
        self.found_flights: list[dict] = []
        self.selected_flight: dict = {}
        self.passengers_data: list[dict] = []
        self._current_passenger = 0
        self._current_passenger_dict: dict = {}
        self.booking_ref = ""
        self.currency = "USD"   # default, changes if user requests another

    def handle(self, user_message: str) -> tuple[str, bool]:
        show_payment = False
        self.history.append({"role": "user", "content": user_message})

        # Detect currency change request in any message
        detected = detect_currency(user_message)
        if detected and detected != self.currency:
            self.currency = detected
            # If flights already shown, re-display with new currency
            if self.state == "showing_flights" and self.found_flights:
                pax = int(self.travel_info.get("passengers", 1))
                flight_list = format_flight_list(self.found_flights[:3], pax, self.currency)
                reply = (
                    f"Sure! Here are the same flights in <b>{get_currency_name(self.currency)}</b>:<br><br>"
                    f"{flight_list}<br><br>"
                    "Which flight? Reply <b>1</b>, <b>2</b>, or <b>3</b>."
                )
                self.history.append({"role": "assistant", "content": reply})
                return reply, show_payment

        if self.state == "greeting":
            self.state = "collecting_travel_info"
            reply = self._handle_travel_info(user_message)

        elif self.state == "collecting_travel_info":
            reply = self._handle_travel_info(user_message)

        elif self.state == "showing_flights":
            reply = self._handle_flight_selection(user_message)

        elif self.state == "collecting_passenger_details":
            # Check if this is a structured form submission from the modal
            if user_message.startswith("__PAX_FORM__"):
                reply = self._handle_pax_form(user_message[len("__PAX_FORM__"):])
            else:
                reply = self._handle_passenger_details(user_message)

        elif self.state == "confirm_booking":
            reply = self._handle_booking_confirmation(user_message)
            if self.state == "payment":
                show_payment = True

        elif self.state == "payment":
            show_payment = True
            reply = "__SHOW_PAYMENT__"

        elif self.state == "done":
            if any(w in user_message.lower() for w in ["new", "again", "restart", "naya"]):
                self.__init__()
                reply = "Sure! Where would you like to travel? ✈️"
            else:
                reply = (
                    f"Your booking is confirmed! 🎉 PNR: <b>{self.booking_ref}</b><br>"
                    "Type <b>new booking</b> to book another flight."
                )
        else:
            reply = "Something went wrong. Please refresh the page."

        self.history.append({"role": "assistant", "content": reply})
        return reply, show_payment

    # ── Travel info ──────────────────────────────────────────────────────────

    def _handle_travel_info(self, msg: str) -> str:
        info = _extract_travel_info(msg)
        for key in ["origin", "destination", "date", "passengers"]:
            if info.get(key) is not None:
                self.travel_info[key] = info[key]

        missing = []
        if not self.travel_info.get("origin"):      missing.append("origin city")
        if not self.travel_info.get("destination"): missing.append("destination city")
        if not self.travel_info.get("passengers"):  missing.append("number of passengers")

        if missing:
            return _ask(
                self.history + [{"role": "user",
                    "content": f"Missing: {', '.join(missing)}. Ask for them politely."}]
            )

        origin = self.travel_info["origin"]
        dest   = self.travel_info["destination"]
        pax    = int(self.travel_info["passengers"])

        self.found_flights = search_flights(origin, dest, pax)

        if not self.found_flights:
            self.travel_info = {}
            return (
                f"Sorry, no flights found from <b>{origin}</b> to "
                f"<b>{dest}</b>. 😔<br>"
                "Available cities: New York, Los Angeles, Chicago, Miami, "
                "San Francisco, Houston, Denver, Seattle, Washington."
            )

        self.state = "showing_flights"
        date_str   = self.travel_info.get("date") or "your selected date"
        flight_list = format_flight_list(self.found_flights[:3], pax, self.currency)

        return (
            f"Great! Flights from <b>{origin}</b> to <b>{dest}</b> "
            f"on <b>{date_str}</b> for <b>{pax}</b> passenger(s) "
            f"(prices in <b>{get_currency_name(self.currency)}</b>):<br><br>"
            f"{flight_list}<br><br>"
            "Which flight? Reply <b>1</b>, <b>2</b>, or <b>3</b>.<br>"
            "<small>💱 You can also ask to see prices in INR, EUR, AED, CAD, etc.</small>"
        )

    # ── Flight selection ──────────────────────────────────────────────────────

    def _handle_flight_selection(self, msg: str) -> str:
        m = msg.strip().lower()
        choice = None
        if m in ("1","2","3"):              choice = int(m) - 1
        elif "1" in m or "first"  in m or "pehli"  in m: choice = 0
        elif "2" in m or "second" in m or "doosri" in m: choice = 1
        elif "3" in m or "third"  in m or "teesri" in m: choice = 2

        if choice is None or choice >= len(self.found_flights):
            return "Please reply with <b>1</b>, <b>2</b>, or <b>3</b>."

        self.selected_flight = self.found_flights[choice]
        pax = int(self.travel_info.get("passengers", 1))
        self._current_passenger = 0
        self._current_passenger_dict = {}
        self.state = "collecting_passenger_details"

        f = self.selected_flight
        return (
            f"✅ <b>Flight {f['flight_number']}</b> selected!<br>"
            f"{f['from']} ({f['from_code']}) → {f['to']} ({f['to_code']})<br>"
            f"Departure: {f['departure']} | Arrival: {f['arrival']}<br><br>"
            f"Please share details for <b>Passenger 1 of {pax}</b>.<br>"
            "You can share everything at once, e.g.:<br>"
            "<i>John Smith, 15/03/1990, A1234567, American, Window, Veg, "
            "passenger@example.com, +1 555 010 1234</i>"
        )

    # ── Structured form submission from modal ────────────────────────────────

    def _handle_pax_form(self, json_payload: str) -> str:
        """Handle structured passenger data submitted from the frontend modal."""
        try:
            data = json.loads(json_payload)
            self.passengers_data = data.get("passengers", [])
            self.state = "confirm_booking"
            return self._build_summary()
        except Exception as e:
            return f"Sorry, there was an issue processing passenger details. Please try again. ({str(e)[:60]})"

    # ── Passenger details (chat-based fallback) ───────────────────────────────

    def _handle_passenger_details(self, msg: str) -> str:
        pax_total = int(self.travel_info.get("passengers", 1))

        extracted = _extract_passenger_details(
            msg,
            self._current_passenger + 1,
            pax_total,
            self._current_passenger_dict,
            self.passengers_data,
        )

        for key, _ in PASSENGER_FIELDS:
            val = extracted.get(key)
            if val and not self._current_passenger_dict.get(key):
                self._current_passenger_dict[key] = val

        missing = _what_is_missing(self._current_passenger_dict)
        if missing:
            missing_str = "<br>".join(f"• {m}" for m in missing[:3])
            return (
                f"Got some details! Still need for "
                f"<b>Passenger {self._current_passenger + 1}</b>:<br>{missing_str}"
            )

        # Assign seat number
        seat_num = _assign_seat_number(
            self._current_passenger_dict.get("seat_preference", ""),
            self._current_passenger + 1,
        )
        self._current_passenger_dict["seat_number"] = seat_num
        self.passengers_data.append(dict(self._current_passenger_dict))
        self._current_passenger += 1
        self._current_passenger_dict = {}

        if self._current_passenger < pax_total:
            return (
                f"✅ Passenger {self._current_passenger} saved!<br><br>"
                f"Now details for <b>Passenger {self._current_passenger + 1} "
                f"of {pax_total}</b>:<br>"
                "Share all at once: name, DOB, passport, nationality, "
                "seat (Window/Aisle), meal (Veg/Non-Veg/Vegan), email, phone."
            )

        self.state = "confirm_booking"
        return self._build_summary()

    # ── Summary ───────────────────────────────────────────────────────────────

    def _build_summary(self) -> str:
        f   = self.selected_flight
        pax = int(self.travel_info.get("passengers", 1))
        base_per_person = f["price_economy"]
        base_total      = base_per_person * pax

        # Calculate baggage extras
        baggage_cost = 0
        pax_lines    = ""
        for i, p in enumerate(self.passengers_data, 1):
            extra_bag = p.get("extra_baggage", "None")
            bag_cost  = 0
            if "+5kg" in str(extra_bag):
                bag_cost = 20
            elif "+10kg" in str(extra_bag):
                bag_cost = 38
            baggage_cost += bag_cost

            bag_str = f"+${bag_cost} baggage" if bag_cost > 0 else "No extra baggage"

            pax_lines += (
                f"<b>Passenger {i}:</b> {p.get('full_name','-')} | "
                f"DOB: {p.get('dob','-')} | "
                f"Passport: {p.get('passport','-')} | "
                f"Seat: {p.get('seat_preference','-')} "
                f"<b>({p.get('seat_number','-')})</b> | "
                f"Meal: {p.get('meal_preference','-')} | "
                f"Baggage: 24kg + {p.get('extra_baggage','None')} ({bag_str})<br>"
            )

        grand_total_usd = base_total + baggage_cost
        from currency import convert, get_currency_name
        base_str    = convert(base_total,       self.currency)
        bag_str_tot = convert(baggage_cost,      self.currency)
        grand_str   = convert(grand_total_usd,   self.currency)
        per_str     = convert(base_per_person,   self.currency)

        baggage_line = (
            f"🧳 Baggage add-on: <b>{bag_str_tot}</b><br>"
            if baggage_cost > 0 else ""
        )

        return (
            "📋 <b>Booking Summary</b><br>"
            "─────────────────────────<br>"
            f"✈️ Flight: <b>{f['flight_number']}</b><br>"
            f"🛫 From: <b>{f['from']} ({f['from_code']})</b><br>"
            f"🛬 To: <b>{f['to']} ({f['to_code']})</b><br>"
            f"📅 Date: <b>{self.travel_info.get('date','Selected date')}</b><br>"
            f"🕐 Departure: <b>{f['departure']}</b> | Arrival: <b>{f['arrival']}</b><br>"
            f"👥 Passengers: <b>{pax}</b><br><br>"
            f"{pax_lines}<br>"
            "─────────────────────────<br>"
            f"💰 Base fare: <b>{per_str}</b> × {pax} = <b>{base_str}</b><br>"
            f"{baggage_line}"
            f"💳 <b>Grand Total: {grand_str}</b> ({get_currency_name(self.currency)})<br><br>"
            "Does everything look correct? Reply <b>Yes</b> to pay or <b>No</b> to start over."
        )

    # ── Booking confirmation ──────────────────────────────────────────────────

    def _handle_booking_confirmation(self, msg: str) -> str:
        m = msg.lower()
        if any(w in m for w in ["yes","haan","ha","ok","correct","confirm","proceed"]):
            self.state = "payment"
            return "__SHOW_PAYMENT__"
        elif any(w in m for w in ["no","nahi","nope","restart","start over"]):
            self.__init__()
            return "No problem! Let's start fresh. Where would you like to travel? ✈️"
        return "Reply <b>Yes</b> to confirm and pay, or <b>No</b> to start over."

    # ── Complete booking (called after payment) ───────────────────────────────

    def complete_booking(self) -> str:
        self.booking_ref = _pnr()
        self.state = "done"
        f    = self.selected_flight
        pax  = int(self.travel_info.get("passengers", 1))
        names = ", ".join(p.get("full_name", "Guest") for p in self.passengers_data)

        base_total   = f["price_economy"] * pax
        baggage_cost = sum(
            20 if "+5kg"  in str(p.get("extra_baggage","")) else
            38 if "+10kg" in str(p.get("extra_baggage","")) else 0
            for p in self.passengers_data
        )
        from currency import convert, get_currency_name
        grand_str = convert(base_total + baggage_cost, self.currency)

        return (
            "🎉 <b>Booking Confirmed!</b><br>"
            "─────────────────────────<br>"
            f"✅ PNR: <b>{self.booking_ref}</b><br>"
            f"✈️ Flight: <b>{f['flight_number']}</b><br>"
            f"🛫 {f['from']} ({f['from_code']}) → {f['to']} ({f['to_code']})<br>"
            f"📅 {self.travel_info.get('date','Selected date')} | "
            f"Departure: {f['departure']}<br>"
            f"👥 {names}<br>"
            f"💳 Total Charged: <b>{grand_str}</b> ({get_currency_name(self.currency)})<br><br>"
            "Thank you for choosing <b>AI Flight Booking Agent</b>! 💙<br>"
            "__SHOW_DOWNLOAD__<br>"
            "Type <b>new booking</b> to book another flight."
        )
