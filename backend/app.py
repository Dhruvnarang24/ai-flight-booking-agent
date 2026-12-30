from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
from dotenv import load_dotenv
from agent import Agent
import os

load_dotenv()   # reads GROQ_API_KEY from backend/.env

app = FastAPI(title="AI Flight Booking Agent")

# Allow all origins (needed for dev)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve frontend files (HTML/CSS/JS/resources) from parent folder
FRONTEND_DIR = os.path.join(os.path.dirname(__file__), "..")
app.mount("/resources", StaticFiles(directory=os.path.join(FRONTEND_DIR, "resources")), name="resources")

@app.get("/")
async def serve_index():
    return FileResponse(os.path.join(FRONTEND_DIR, "index.html"))

@app.get("/script.js")
async def serve_js():
    return FileResponse(os.path.join(FRONTEND_DIR, "script.js"))

@app.get("/style.css")
async def serve_css():
    return FileResponse(os.path.join(FRONTEND_DIR, "style.css"))

# One Agent instance per session stored by session_id
sessions: dict[str, Agent] = {}


class ChatRequest(BaseModel):
    session_id: str
    message: str


class ChatResponse(BaseModel):
    reply: str
    state: str          # current conversation stage
    show_payment: bool  # tells frontend to show payment modal


@app.post("/chat", response_model=ChatResponse)
async def chat(req: ChatRequest):
    if req.session_id not in sessions:
        sessions[req.session_id] = Agent()

    agent = sessions[req.session_id]
    reply, show_payment = agent.handle(req.message)

    return ChatResponse(
        reply=reply,
        state=agent.state,
        show_payment=show_payment,
    )


@app.get("/booking-details/{session_id}")
async def booking_details(session_id: str):
    """Returns full booking data for PDF generation."""
    agent = sessions.get(session_id)
    if not agent or not agent.booking_ref:
        return {"error": "No booking found"}
    f = agent.selected_flight
    pax = int(agent.travel_info.get("passengers", 1))
    base_total = f["price_economy"] * pax
    baggage_cost = sum(
        20 if "+5kg"  in str(p.get("extra_baggage","")) else
        38 if "+10kg" in str(p.get("extra_baggage","")) else 0
        for p in agent.passengers_data
    )
    from currency import convert, convert_pdf, get_currency_name
    return {
        "pnr":          agent.booking_ref,
        "flight":       f,
        "date":         agent.travel_info.get("date", ""),
        "passengers":   agent.passengers_data,
        "currency":     agent.currency,
        "currency_name": get_currency_name(agent.currency),
        "base_fare":    convert_pdf(base_total, agent.currency),
        "baggage_cost": convert_pdf(baggage_cost, agent.currency),
        "grand_total":  convert_pdf(base_total + baggage_cost, agent.currency),
    }


@app.get("/flight-info/{session_id}")
async def flight_info(session_id: str):
    """Returns selected flight + passenger count for the modal."""
    agent = sessions.get(session_id)
    if not agent or not agent.selected_flight:
        return {"flight": None, "passengers": 1, "currency": "USD"}
    f = agent.selected_flight
    from currency import convert
    pax = int(agent.travel_info.get("passengers", 1))
    return {
        "flight": {
            **f,
            "price_display": convert(f["price_economy"], agent.currency),
        },
        "passengers": pax,
        "currency": agent.currency,
    }


@app.post("/complete-booking/{session_id}")
async def complete_booking(session_id: str):
    """Called by frontend after mock payment is submitted."""
    agent = sessions.get(session_id)
    if not agent:
        return {"reply": "Session not found.", "state": "error", "show_payment": False}
    confirmation = agent.complete_booking()
    return ChatResponse(reply=confirmation, state="done", show_payment=False)


@app.delete("/session/{session_id}")
async def clear_session(session_id: str):
    sessions.pop(session_id, None)
    return {"status": "cleared"}
