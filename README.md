# AI Flight Booking Agent

A conversational flight-booking assistant that lets users search, compare, and
book flights by chatting in **English, Hindi, or Hinglish**. It combines a
FastAPI backend, a Groq-hosted Llama 3.1 model for language understanding, and
a lightweight HTML/CSS/JavaScript frontend with voice input and PDF booking
confirmation.

> **Demo project:** flight data is a local sample dataset and payment is
> mocked — no real bookings or charges are made.

## Features

- **Natural conversation** in English, Hindi, and Hinglish, with optional
  voice input (Web Speech API, where the browser supports it)
- **7-state booking flow** — greeting → travel details → flight selection →
  passenger details → confirmation → payment → done
- **LLM-powered extraction** of origin, destination, date, passenger count,
  and passenger details from free-form messages (Groq / Llama 3.1)
- **Flight search** over a sample dataset of 120 flights with city-alias
  resolution (e.g. "NYC", "Bombay") and cheapest-first ranking
- **30-currency pricing** — ask for prices in INR, EUR, AED, CAD, and more;
  conversion uses static approximate rates
- **Passenger modal** with per-passenger forms, seat/meal preferences, and
  extra-baggage options
- **Mock checkout** followed by a confirmed booking with a generated PNR
- **PDF confirmation** generated in the browser (jsPDF) with full fare breakup

## Tech Stack

| Layer    | Technology                                             |
| -------- | ------------------------------------------------------ |
| Backend  | Python, FastAPI, Pydantic, Uvicorn                     |
| LLM      | Groq API — `llama-3.1-8b-instant`                      |
| Frontend | HTML, CSS, vanilla JavaScript, jsPDF                   |
| Data     | Local JSON flight dataset (`data/flights_data.json`)   |

## Project Structure

```text
ai-flight-booking-agent/
├── index.html              # Chat UI, passenger modal, payment modal
├── style.css               # Frontend styles
├── script.js               # Chat logic, voice input, PDF generation
├── resources/
│   └── logo.svg
├── data/
│   └── flights_data.json   # Sample flights + city aliases
└── backend/
    ├── app.py              # FastAPI app and API routes
    ├── agent.py            # 7-state conversational agent (Groq)
    ├── flight_search.py    # Search and ranking over the dataset
    ├── currency.py         # 30-currency detection and conversion
    ├── requirements.txt
    └── .env.example        # Template for required environment variables
```

## Getting Started

### Prerequisites

- Python 3.10+
- A Groq API key — create one at <https://console.groq.com>

### Setup

```bash
# 1. Clone the repository
git clone <your-repository-url>
cd ai-flight-booking-agent

# 2. Create a virtual environment and install dependencies
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r backend/requirements.txt

# 3. Configure your API key
cp backend/.env.example backend/.env
# then edit backend/.env and set GROQ_API_KEY=<your key>

# 4. Run the backend (it also serves the frontend)
cd backend
uvicorn app:app --reload --port 8000
```

Open <http://127.0.0.1:8000> in your browser and start chatting, for example:

```text
I want to fly from Delhi to New York on 15 August for 2 passengers
```

or in Hinglish:

```text
Mujhe Delhi se New York jana hai, 2 passengers ke liye
```

## API Endpoints

| Method   | Endpoint                        | Description                                  |
| -------- | ------------------------------- | -------------------------------------------- |
| `GET`    | `/`                             | Serves the chat frontend                     |
| `POST`   | `/chat`                         | Sends a message, returns reply + state       |
| `GET`    | `/flight-info/{session_id}`     | Selected flight and passenger count          |
| `POST`   | `/complete-booking/{session_id}`| Finalises booking after mock payment         |
| `GET`    | `/booking-details/{session_id}` | Full booking data for PDF generation         |
| `DELETE` | `/session/{session_id}`         | Clears a chat session                        |

## Environment Variables

| Variable       | Required | Description                          |
| -------------- | -------- | ------------------------------------ |
| `GROQ_API_KEY` | Yes      | API key for the Groq LLM service     |

Never commit your real `.env` file — it is excluded via `.gitignore`.

## Notes and Limitations

- Flight inventory, schedules, and prices are **sample data**, not live fares.
- Currency rates are static approximations for display purposes.
- Payment is a **mock checkout**; no card data is processed or stored.
- Sessions are kept in memory and reset when the server restarts.

## Possible Improvements

- Connect a real flight-data API for live inventory and fares
- Persist sessions and bookings in a database
- Add user accounts and booking history
- Live currency exchange rates
