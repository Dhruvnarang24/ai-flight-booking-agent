// ─── Config ────────────────────────────────────────────────────────────────
// FastAPI backend (same origin when served by the backend)
const API_BASE = window.location.protocol.startsWith("http")
    ? window.location.origin
    : "http://127.0.0.1:8000";

// ─── Session ID (unique per browser tab, persisted in sessionStorage) ────────
const SESSION_ID = sessionStorage.getItem("flight_agent_session_id") || "sess_" + Math.random().toString(36).slice(2, 10);
sessionStorage.setItem("flight_agent_session_id", SESSION_ID);

// ─── DOM refs ───────────────────────────────────────────────────────────────
const sendBtn      = document.getElementById("send-btn");
const userInput    = document.getElementById("user-input");
const chatBox      = document.getElementById("chat-box");
const paymentModal = document.getElementById("payment-modal");
const paymentForm  = document.getElementById("payment-form");
const closeModal   = document.getElementById("close-modal");
const dummyPayBtn  = document.getElementById("dummy-pay-btn");

// ─── Chat persistence (localStorage) ──────────────────────────────────────
const STORAGE_KEY = "flight_agent_chat_" + SESSION_ID;

function saveMessage(html, sender) {
    const history = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    history.push({ html, sender, ts: Date.now() });
    // Keep max 100 messages to avoid bloat
    if (history.length > 100) history.splice(0, history.length - 100);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
}

function restoreChat() {
    const history = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (history.length === 0) return;

    // Clear default welcome message
    chatBox.innerHTML = "";

    history.forEach(({ html, sender }) => {
        const div = document.createElement("div");
        div.classList.add(sender === "user" ? "user-message" : "bot-message");
        div.innerHTML = html;
        chatBox.appendChild(div);
    });

    // Re-attach download button if last bot message had it
    const last = history[history.length - 1];
    if (last && last.sender === "bot" && last.html.includes("new booking")) {
        // Booking was confirmed — show download button again
        addDownloadButton();
    }

    chatBox.scrollTop = chatBox.scrollHeight;

    // Show restore notice
    const notice = document.createElement("div");
    notice.className = "bot-message";
    notice.style.cssText = "background:#fff8e1;border-color:#ffd54f;font-size:12px;color:#7c6000;";
    notice.innerHTML = "💾 Previous conversation restored. <a href='#' onclick='clearChat();return false;' style='color:#005DAA;'>Start fresh</a>";
    chatBox.appendChild(notice);
    chatBox.scrollTop = chatBox.scrollHeight;
}

function clearChat() {
    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem("flight_agent_session_id");
    location.reload();
}

// ─── Add a message bubble ───────────────────────────────────────────────────
function addMessage(html, sender) {
    const div = document.createElement("div");
    div.classList.add(sender === "user" ? "user-message" : "bot-message");
    div.innerHTML = html;
    chatBox.appendChild(div);
    chatBox.scrollTop = chatBox.scrollHeight;
    saveMessage(html, sender);   // persist to localStorage
}

// ─── Typing indicator ───────────────────────────────────────────────────────
function showTyping() {
    const el = document.createElement("div");
    el.classList.add("bot-message", "typing-indicator");
    el.id = "typing";
    el.innerHTML = "<span></span><span></span><span></span>";
    chatBox.appendChild(el);
    chatBox.scrollTop = chatBox.scrollHeight;
}

function removeTyping() {
    const el = document.getElementById("typing");
    if (el) el.remove();
}

// ─── Send message ───────────────────────────────────────────────────────────
async function sendMessage() {
    const text = userInput.value.trim();
    if (!text) return;

    addMessage(text, "user");
    userInput.value = "";
    userInput.disabled = true;
    sendBtn.disabled  = true;
    showTyping();

    try {
        const res = await fetch(`${API_BASE}/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ session_id: SESSION_ID, message: text }),
        });

        const data = await res.json();
        removeTyping();

        if (data.show_payment || data.reply === "__SHOW_PAYMENT__") {
            openPaymentModal();
        } else if (data.state === "collecting_passenger_details") {
            addMessage(data.reply, "bot");
            await openPaxModalFromSession();
        } else if (data.reply && data.reply.includes("__SHOW_DOWNLOAD__")) {
            const cleanReply = data.reply.replace("__SHOW_DOWNLOAD__<br>", "");
            addMessage(cleanReply, "bot");
            addDownloadButton();
        } else {
            addMessage(data.reply, "bot");
        }

    } catch (err) {
        removeTyping();
        addMessage(
            "⚠️ Could not reach the server. Make sure the backend is running on port 8000.",
            "bot"
        );
    }

    userInput.disabled = false;
    sendBtn.disabled   = false;
    userInput.focus();
}

// ─── Payment modal ──────────────────────────────────────────────────────────
function openPaymentModal() {
    paymentModal.classList.remove("hidden");
}

function closePaymentModal() {
    paymentModal.classList.add("hidden");
}

closeModal.addEventListener("click", closePaymentModal);

// Close modal if user clicks outside the card
paymentModal.addEventListener("click", (e) => {
    if (e.target === paymentModal) closePaymentModal();
});

paymentForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    closePaymentModal();
    showTyping();

    try {
        const res = await fetch(`${API_BASE}/complete-booking/${SESSION_ID}`, { method: "POST" });
        const data = await res.json();
        removeTyping();
        if (data.reply && data.reply.includes("__SHOW_DOWNLOAD__")) {
            const cleanReply = data.reply.replace("__SHOW_DOWNLOAD__<br>", "");
            addMessage(cleanReply, "bot");
            addDownloadButton();
        } else {
            addMessage(data.reply, "bot");
        }
    } catch (err) {
        removeTyping();
        addMessage("⚠️ Payment processed but could not retrieve confirmation.", "bot");
    }
});

// ─── Dummy Pay button ───────────────────────────────────────────────────────
dummyPayBtn.addEventListener("click", async () => {
    closePaymentModal();
    showTyping();
    try {
        const res = await fetch(`${API_BASE}/complete-booking/${SESSION_ID}`, { method: "POST" });
        const data = await res.json();
        removeTyping();
        if (data.reply && data.reply.includes("__SHOW_DOWNLOAD__")) {
            const cleanReply = data.reply.replace("__SHOW_DOWNLOAD__<br>", "");
            addMessage(cleanReply, "bot");
            addDownloadButton();
        } else {
            addMessage(data.reply, "bot");
        }
    } catch (err) {
        removeTyping();
        addMessage("⚠️ Could not complete booking. Please try again.", "bot");
    }
});

// ─── Voice input (Web Speech API) ──────────────────────────────────────────
const voiceBtn = document.getElementById("voice-btn");

if ("webkitSpeechRecognition" in window || "SpeechRecognition" in window) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    recognition.lang           = "en-IN";   // supports Hindi too
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    voiceBtn.addEventListener("click", () => {
        voiceBtn.classList.add("listening");
        voiceBtn.textContent = "🔴";
        recognition.start();
    });

    recognition.onresult = (event) => {
        const transcript = event.results[0][0].transcript;
        userInput.value = transcript;
        voiceBtn.classList.remove("listening");
        voiceBtn.textContent = "🎤";
        sendMessage();
    };

    recognition.onerror = () => {
        voiceBtn.classList.remove("listening");
        voiceBtn.textContent = "🎤";
    };

    recognition.onend = () => {
        voiceBtn.classList.remove("listening");
        voiceBtn.textContent = "🎤";
    };
} else {
    // Browser doesn't support voice — hide the button
    voiceBtn.style.display = "none";
}

// ─── Event listeners ────────────────────────────────────────────────────────
sendBtn.addEventListener("click", sendMessage);

userInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") sendMessage();
});

// ─── Restore chat on page load ──────────────────────────────────────────────
restoreChat();

// ─── Open passenger modal (fetches flight info from backend) ───────────────
async function openPaxModalFromSession() {
    try {
        const res  = await fetch(`${API_BASE}/flight-info/${SESSION_ID}`);
        const data = await res.json();
        if (data.flight) {
            openPaxModal(data.flight, data.passengers, data.currency);
        }
    } catch (err) {
        addMessage("⚠️ Could not open passenger form. Please type details directly.", "bot");
    }
}

// ══════════════════════════════════════════════════════════════════════════
// PASSENGER DETAILS MODAL
// ══════════════════════════════════════════════════════════════════════════

// State stored here so backend receives it all at once
let _paxModalData = { flight: null, passengers: 1, currency: "USD" };

const paxModal      = document.getElementById("pax-modal");
const paxCloseBtn   = document.getElementById("pax-close-modal");
const paxTabsEl     = document.getElementById("pax-tabs");
const paxFormsEl    = document.getElementById("pax-forms");
const baggageEl     = document.getElementById("baggage-section");
const paxSubmitBtn  = document.getElementById("pax-submit-btn");

// Taken seats (pre-occupied, shown as grey)
const TAKEN_SEATS = ["11B","12B","13C","14A","15F","16D","17E","18C","20A","21F"];

// ── Build & open modal ──────────────────────────────────────────────────────
function openPaxModal(flightInfo, numPassengers, currency) {
    _paxModalData = { flight: flightInfo, passengers: numPassengers, currency: currency || "USD" };

    // Build flight strip
    document.getElementById("pax-flight-strip").innerHTML = `
        <div>
            <div class="flt-num">✈️ ${flightInfo.flight_number}</div>
            <div class="flt-route">${flightInfo.from} (${flightInfo.from_code}) → ${flightInfo.to} (${flightInfo.to_code})</div>
            <div class="flt-info">🕐 ${flightInfo.departure} → ${flightInfo.arrival} &nbsp;|&nbsp; ${flightInfo.duration} &nbsp;|&nbsp; ${flightInfo.stops}</div>
        </div>
        <div class="flt-price">${flightInfo.price_display || "$" + flightInfo.price_economy}</div>
    `;

    // Build tabs + forms
    paxTabsEl.innerHTML  = "";
    paxFormsEl.innerHTML = "";

    for (let i = 1; i <= numPassengers; i++) {
        // Tab
        const tab = document.createElement("button");
        tab.className   = "pax-tab" + (i === 1 ? " active" : "");
        tab.textContent = `Passenger ${i}`;
        tab.dataset.pax = i;
        tab.addEventListener("click", () => switchPaxTab(i));
        paxTabsEl.appendChild(tab);

        // Form
        paxFormsEl.appendChild(buildPaxForm(i, numPassengers));
    }

    // Build baggage section
    buildBaggageSection(numPassengers);

    paxModal.classList.remove("hidden");
}

function closePaxModal() {
    paxModal.classList.add("hidden");
}

function switchPaxTab(n) {
    document.querySelectorAll(".pax-tab").forEach(t => t.classList.toggle("active", +t.dataset.pax === n));
    document.querySelectorAll(".pax-form").forEach(f => f.classList.toggle("active", +f.dataset.pax === n));
}

// ── Build single passenger form ─────────────────────────────────────────────
function buildPaxForm(n, total) {
    const div = document.createElement("div");
    div.className   = "pax-form" + (n === 1 ? " active" : "");
    div.dataset.pax = n;

    const sameP1 = n > 1 ? `
        <label class="same-as-p1">
            <input type="checkbox" id="same-p1-${n}" onchange="applySameAsP1(${n})">
            📋 Use same email &amp; phone as Passenger 1
        </label>` : "";

    div.innerHTML = `
        <!-- Personal info -->
        <div class="section-title">Personal Information</div>
        <div class="form-grid">
            <div class="form-group">
                <label>Full Name (as on passport) *</label>
                <input type="text" id="pax-name-${n}" placeholder="John Smith" required>
                <span class="error-msg">Please enter full name</span>
            </div>
            <div class="form-group">
                <label>Date of Birth *</label>
                <input type="date" id="pax-dob-${n}" required>
                <span class="error-msg">Please enter date of birth</span>
            </div>
            <div class="form-group">
                <label>Passport Number *</label>
                <input type="text" id="pax-passport-${n}" placeholder="A1234567" required>
                <span class="error-msg">Please enter passport number</span>
            </div>
            <div class="form-group">
                <label>Nationality *</label>
                <input type="text" id="pax-nationality-${n}" placeholder="Indian" required>
                <span class="error-msg">Please enter nationality</span>
            </div>
            ${sameP1}
            <div class="form-group">
                <label>Email Address *</label>
                <input type="email" id="pax-email-${n}" placeholder="passenger@example.com" required>
                <span class="error-msg">Please enter a valid email</span>
            </div>
            <div class="form-group">
                <label>Phone Number *</label>
                <input type="tel" id="pax-phone-${n}" placeholder="+91 9000000000" required
                    pattern="[+]?[0-9\\s\\-]{8,15}">
                <span class="error-msg">Please enter a valid phone number</span>
            </div>
        </div>

        <!-- Seat selection -->
        <div class="section-title">Seat Selection</div>
        <div class="seat-selector" id="seat-selector-${n}">
            <div class="seat-legend">
                <div class="seat-legend-item"><div class="seat-dot window"></div> Window</div>
                <div class="seat-legend-item"><div class="seat-dot middle"></div> Middle</div>
                <div class="seat-legend-item"><div class="seat-dot aisle"></div> Aisle</div>
                <div class="seat-legend-item"><div class="seat-dot selected"></div> Selected</div>
                <div class="seat-legend-item"><div class="seat-dot" style="background:#fee2e2;border:1.5px solid #ef4444"></div> Taken by other passenger</div>
            </div>
            ${buildSeatGrid(n)}
            <div class="selected-seat-display" id="seat-display-${n}">No seat selected</div>
        </div>

        <!-- Meal preference -->
        <div class="section-title">Meal Preference</div>
        <div class="meal-options">
            <label class="meal-option">
                <input type="radio" name="meal-${n}" value="Veg" checked>
                <span class="meal-icon">🥦</span>
                <span class="meal-label">Veg</span>
            </label>
            <label class="meal-option">
                <input type="radio" name="meal-${n}" value="Non-Veg">
                <span class="meal-icon">🍗</span>
                <span class="meal-label">Non-Veg</span>
            </label>
            <label class="meal-option">
                <input type="radio" name="meal-${n}" value="Vegan">
                <span class="meal-icon">🌱</span>
                <span class="meal-label">Vegan</span>
            </label>
        </div>
    `;
    return div;
}

// ── Build seat grid (rows 10-20, cols A B C | D E F) ───────────────────────
function buildSeatGrid(paxNum) {
    let html = "";
    for (let row = 10; row <= 20; row++) {
        html += `<div class="seat-row"><span class="seat-row-num">${row}</span>`;
        ["A","B","C"].forEach(col => {
            const id   = `${row}${col}`;
            const type = col === "A" || col === "F" ? "window" : col === "B" || col === "E" ? "middle" : "aisle";
            const taken = TAKEN_SEATS.includes(id) ? "taken" : "";
            html += `<button class="seat-btn ${type} ${taken}" data-seat="${id}" data-pax="${paxNum}"
                        onclick="selectSeat('${id}',${paxNum})" ${taken ? "disabled" : ""}>${col}</button>`;
        });
        html += `<div class="seat-aisle-gap"></div>`;
        ["D","E","F"].forEach(col => {
            const id   = `${row}${col}`;
            const type = col === "A" || col === "F" ? "window" : col === "B" || col === "E" ? "middle" : "aisle";
            const taken = TAKEN_SEATS.includes(id) ? "taken" : "";
            html += `<button class="seat-btn ${type} ${taken}" data-seat="${id}" data-pax="${paxNum}"
                        onclick="selectSeat('${id}',${paxNum})" ${taken ? "disabled" : ""}>${col}</button>`;
        });
        html += `</div>`;
    }
    return html;
}

// Track selected seats per passenger
const _selectedSeats = {};

function selectSeat(seatId, paxNum) {
    // Deselect previous seat for this passenger
    const prev = _selectedSeats[paxNum];
    if (prev) {
        const prevBtn = document.querySelector(`[data-seat="${prev}"][data-pax="${paxNum}"]`);
        if (prevBtn) prevBtn.classList.remove("selected");
    }

    _selectedSeats[paxNum] = seatId;

    // Select new seat for this passenger
    const btn = document.querySelector(`[data-seat="${seatId}"][data-pax="${paxNum}"]`);
    if (btn) btn.classList.add("selected");

    // Update all OTHER passengers' grids — mark this seat as booked-by-other
    // and unmark prev seat if no other passenger is using it
    const total = _paxModalData.passengers;
    for (let i = 1; i <= total; i++) {
        if (i === paxNum) continue;

        // Re-render taken status for prev seat on passenger i's grid
        if (prev) {
            const prevOtherBtn = document.querySelector(`[data-seat="${prev}"][data-pax="${i}"]`);
            if (prevOtherBtn) {
                // Only remove booked-by-other if no other passenger has that seat
                const stillUsed = Object.entries(_selectedSeats).some(
                    ([p, s]) => +p !== paxNum && s === prev
                );
                if (!stillUsed) {
                    prevOtherBtn.classList.remove("booked-by-other");
                    prevOtherBtn.disabled = TAKEN_SEATS.includes(prev);
                }
            }
        }

        // Mark new seat as booked-by-other on passenger i's grid
        const otherBtn = document.querySelector(`[data-seat="${seatId}"][data-pax="${i}"]`);
        if (otherBtn && _selectedSeats[i] !== seatId) {
            otherBtn.classList.add("booked-by-other");
            otherBtn.disabled = true;
        }
    }

    const col  = seatId.slice(-1);
    const type = col === "A" || col === "F" ? "Window 🪟" : col === "B" || col === "E" ? "Middle 💺" : "Aisle 🚪";
    document.getElementById(`seat-display-${paxNum}`).textContent = `✅ Seat ${seatId} — ${type}`;
    document.getElementById(`seat-display-${paxNum}`).style.color = "#005DAA";
}

// ── Same as P1 checkbox ─────────────────────────────────────────────────────
function applySameAsP1(n) {
    const checked = document.getElementById(`same-p1-${n}`).checked;
    if (checked) {
        document.getElementById(`pax-email-${n}`).value = document.getElementById("pax-email-1").value;
        document.getElementById(`pax-phone-${n}`).value = document.getElementById("pax-phone-1").value;
        document.getElementById(`pax-email-${n}`).disabled = true;
        document.getElementById(`pax-phone-${n}`).disabled = true;
    } else {
        document.getElementById(`pax-email-${n}`).disabled = false;
        document.getElementById(`pax-phone-${n}`).disabled = false;
    }
}

// ── Baggage section ─────────────────────────────────────────────────────────
const _baggageExtras = {};  // { 1: 0/5/10, 2: 0/5/10 }

function buildBaggageSection(numPassengers) {
    let html = `<h4>🧳 Baggage Allowance</h4>`;
    for (let i = 1; i <= numPassengers; i++) {
        _baggageExtras[i] = 0;
        html += `
        <div class="baggage-pax">
            <div class="baggage-pax-name">Passenger ${i}</div>
            <div class="baggage-default">✅ Included: 24 kg check-in + 7 kg cabin</div>
            <div class="baggage-extras">
                <button class="baggage-extra-btn" id="bag-${i}-5" onclick="selectBaggage(${i},5)">
                    <span class="bag-kg">+5 kg</span>
                    <span class="bag-price">$20</span>
                </button>
                <button class="baggage-extra-btn" id="bag-${i}-10" onclick="selectBaggage(${i},10)">
                    <span class="bag-kg">+10 kg</span>
                    <span class="bag-price">$38</span>
                </button>
                <button class="baggage-extra-btn" id="bag-${i}-0" onclick="selectBaggage(${i},0)" style="max-width:80px">
                    <span class="bag-kg" style="font-size:12px">No extra</span>
                </button>
            </div>
        </div>`;
    }
    baggageEl.innerHTML = html;
    // Default select "No extra" for all
    for (let i = 1; i <= numPassengers; i++) selectBaggage(i, 0);
}

function selectBaggage(paxNum, kg) {
    _baggageExtras[paxNum] = kg;
    [0, 5, 10].forEach(k => {
        const btn = document.getElementById(`bag-${paxNum}-${k}`);
        if (btn) btn.classList.toggle("selected", k === kg);
    });
}

// ── Validation ──────────────────────────────────────────────────────────────
function validatePaxForm(n) {
    let valid = true;
    const required = [`pax-name-${n}`,`pax-dob-${n}`,`pax-passport-${n}`,`pax-nationality-${n}`,`pax-email-${n}`,`pax-phone-${n}`];
    required.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        if (!el.value.trim() || (el.type === "email" && !el.checkValidity()) || (el.type === "tel" && !el.checkValidity())) {
            el.classList.add("error");
            valid = false;
        } else {
            el.classList.remove("error");
        }
    });
    if (!_selectedSeats[n]) {
        document.getElementById(`seat-display-${n}`).style.color = "#e53935";
        document.getElementById(`seat-display-${n}`).textContent = "⚠️ Please select a seat";
        valid = false;
    }
    return valid;
}

// ── Submit passenger form ───────────────────────────────────────────────────
paxSubmitBtn.addEventListener("click", async () => {
    const total = _paxModalData.passengers;

    // Validate all passengers
    let allValid = true;
    for (let i = 1; i <= total; i++) {
        if (!validatePaxForm(i)) {
            allValid = false;
            switchPaxTab(i);  // Jump to first invalid tab
            break;
        }
    }
    if (!allValid) return;

    // Collect all data
    const passengersData = [];
    for (let i = 1; i <= total; i++) {
        const meal = document.querySelector(`input[name="meal-${i}"]:checked`)?.value || "Veg";
        const seat = _selectedSeats[i] || "Not selected";
        const col  = seat.slice(-1);
        const seatType = col === "A" || col === "F" ? "Window" : col === "B" || col === "E" ? "Middle" : "Aisle";
        const bagExtra = _baggageExtras[i] || 0;
        const bagCost  = bagExtra === 5 ? 20 : bagExtra === 10 ? 38 : 0;

        passengersData.push({
            full_name:       document.getElementById(`pax-name-${i}`).value.trim(),
            dob:             document.getElementById(`pax-dob-${i}`).value,
            passport:        document.getElementById(`pax-passport-${i}`).value.trim(),
            nationality:     document.getElementById(`pax-nationality-${i}`).value.trim(),
            email:           document.getElementById(`pax-email-${i}`).value.trim(),
            phone:           document.getElementById(`pax-phone-${i}`).value.trim(),
            seat_number:     seat,
            seat_preference: seatType,
            meal_preference: meal,
            extra_baggage:   bagExtra > 0 ? `+${bagExtra}kg ($${bagCost})` : "None",
        });
    }

    closePaxModal();
    showTyping();

    // Send to backend as a structured message
    const msgPayload = JSON.stringify({ passengers: passengersData });

    try {
        const res = await fetch(`${API_BASE}/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ session_id: SESSION_ID, message: `__PAX_FORM__${msgPayload}` }),
        });
        const data = await res.json();
        removeTyping();
        if (data.show_payment || data.reply === "__SHOW_PAYMENT__") {
            openPaymentModal();
        } else {
            addMessage(data.reply, "bot");
        }
    } catch (err) {
        removeTyping();
        addMessage("⚠️ Could not submit passenger details. Please try again.", "bot");
    }
});

// ── Close on overlay click ──────────────────────────────────────────────────
paxCloseBtn.addEventListener("click", closePaxModal);
paxModal.addEventListener("click", e => { if (e.target === paxModal) closePaxModal(); });

// ─── Download button ────────────────────────────────────────────────────────
function addDownloadButton() {
    const div = document.createElement("div");
    div.className = "bot-message";
    div.innerHTML = `
        <button onclick="downloadPDF()" style="
            background: linear-gradient(135deg,#005DAA,#003580);
            color:white; border:none; border-radius:10px;
            padding:12px 24px; font-size:14px; font-weight:bold;
            cursor:pointer; display:flex; align-items:center; gap:8px;
            transition:opacity 0.2s;">
            📄 Download Booking Confirmation (PDF)
        </button>`;
    chatBox.appendChild(div);
    chatBox.scrollTop = chatBox.scrollHeight;
}

// ─── PDF generation ─────────────────────────────────────────────────────────

// Convert SVG URL to base64 PNG via canvas
function svgToBase64(url) {
    return new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = function () {
            const canvas = document.createElement("canvas");
            canvas.width  = 120;
            canvas.height = 120;
            const ctx = canvas.getContext("2d");
            // White background first (PDF header is dark so we invert)
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, 120, 120);
            ctx.drawImage(img, 0, 0, 120, 120);
            resolve(canvas.toDataURL("image/png"));
        };
        img.onerror = () => resolve(null);
        img.src = url;
    });
}

async function downloadPDF() {
    const { jsPDF } = window.jspdf;

    let bk;
    try {
        const r = await fetch(`${API_BASE}/booking-details/${SESSION_ID}`);
        bk = await r.json();
    } catch(e) {
        alert("Could not fetch booking details. Please try again.");
        return;
    }

    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const W   = 210;
    const M   = 15;   // margin
    let   y   = 0;

    // Load the actual AI Flight Booking Agent logo
    const logoBase64 = await svgToBase64(`${API_BASE}/resources/img.svg`);

    // ══════════════════════════════════════════
    // HEADER
    // ══════════════════════════════════════════
    doc.setFillColor(0, 34, 68);
    doc.rect(0, 0, W, 42, "F");

    // Logo image (white bg canvas → placed on dark header)
    // We draw it inverted — render on dark bg using multiply-like effect
    // Actually: render SVG on white canvas, then use it as-is
    if (logoBase64) {
        // Draw white circle background behind logo
        doc.setFillColor(255, 255, 255);
        doc.circle(M + 9, 21, 10, "F");
        doc.addImage(logoBase64, "PNG", M + 1, 11, 16, 16);
    }

    // AI Flight Booking Agent text
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(20);
    doc.setFont("helvetica", "bold");
    doc.text("AI FLIGHT BOOKING AGENT", M + 24, 17);

    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(180, 210, 255);
    doc.text("Official Booking Confirmation", M + 24, 25);

    // Status badge
    doc.setFillColor(16, 185, 129);
    doc.roundedRect(M + 24, 28, 28, 7, 2, 2, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(7);
    doc.setFont("helvetica", "bold");
    doc.text("CONFIRMED", M + 29, 33);

    // PNR box (top right)
    doc.setFillColor(255, 255, 255);
    doc.setFillColor(0, 70, 130);
    doc.roundedRect(W - 62, 6, 50, 30, 4, 4, "F");
    doc.setTextColor(180, 210, 255);
    doc.setFontSize(7);
    doc.setFont("helvetica", "normal");
    doc.text("BOOKING REFERENCE", W - 59, 14);
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.text(bk.pnr, W - 59, 27);

    y = 52;

    // ══════════════════════════════════════════
    // FLIGHT INFO BOX
    // ══════════════════════════════════════════
    doc.setFillColor(241, 247, 255);
    doc.roundedRect(M, y, W - 2*M, 44, 4, 4, "F");
    doc.setDrawColor(0, 93, 170);
    doc.setLineWidth(0.4);
    doc.roundedRect(M, y, W - 2*M, 44, 4, 4, "S");

    // Left color bar
    doc.setFillColor(0, 93, 170);
    doc.roundedRect(M, y, 3, 44, 2, 2, "F");

    // Route
    doc.setTextColor(0, 34, 68);
    doc.setFontSize(15);
    doc.setFont("helvetica", "bold");
    const fromText = `${bk.flight.from_code}`;
    const toText   = `${bk.flight.to_code}`;
    doc.text(fromText, M + 8, y + 13);
    doc.setFontSize(9);
    doc.setTextColor(0, 93, 170);
    doc.text("- - - - - - - ->", M + 22, y + 13);
    doc.setFontSize(15);
    doc.setTextColor(0, 34, 68);
    doc.setFont("helvetica", "bold");
    doc.text(toText, M + 65, y + 13);

    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(80, 80, 80);
    doc.text(bk.flight.from, M + 8, y + 19);
    doc.text(bk.flight.to, M + 65, y + 19);

    // Flight details row
    doc.setDrawColor(200, 220, 240);
    doc.setLineWidth(0.3);
    doc.line(M + 5, y + 24, W - M - 5, y + 24);

    doc.setFontSize(8.5);
    doc.setTextColor(50, 50, 50);
    doc.text(`Flight: ${bk.flight.flight_number}`, M + 8, y + 31);
    doc.text(`Date: ${bk.date}`, M + 50, y + 31);
    doc.text(`${bk.flight.departure} - ${bk.flight.arrival}`, M + 90, y + 31);
    doc.text(`Duration: ${bk.flight.duration}`, M + 130, y + 31);

    doc.setTextColor(100, 100, 100);
    doc.setFontSize(8);
    doc.text(`${bk.flight.stops}   |   ${bk.flight.aircraft}   |   ${bk.flight.meal}`, M + 8, y + 39);

    y += 54;

    // ══════════════════════════════════════════
    // PASSENGER DETAILS
    // ══════════════════════════════════════════
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(0, 34, 68);
    doc.text("PASSENGER DETAILS", M, y);
    doc.setDrawColor(0, 93, 170);
    doc.setLineWidth(0.5);
    doc.line(M, y + 2, W - M, y + 2);
    y += 8;

    bk.passengers.forEach((p, i) => {
        const rowH = 30;
        // Alternating background
        doc.setFillColor(i % 2 === 0 ? 246 : 255, i % 2 === 0 ? 250 : 255, 255);
        doc.roundedRect(M, y, W - 2*M, rowH, 2, 2, "F");

        // Passenger number circle
        doc.setFillColor(0, 93, 170);
        doc.circle(M + 5, y + 8, 4, "F");
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(8);
        doc.setFont("helvetica", "bold");
        doc.text(`${i+1}`, M + 3.5, y + 10);

        // Name
        doc.setTextColor(0, 34, 68);
        doc.setFontSize(10);
        doc.setFont("helvetica", "bold");
        doc.text(p.full_name, M + 12, y + 9);

        // Details grid
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor(60, 60, 60);

        // Row 1
        doc.setFont("helvetica", "bold"); doc.setTextColor(100,100,100);
        doc.text("DOB", M + 12, y + 16);
        doc.setFont("helvetica", "normal"); doc.setTextColor(40,40,40);
        doc.text(p.dob, M + 22, y + 16);

        doc.setFont("helvetica", "bold"); doc.setTextColor(100,100,100);
        doc.text("PASSPORT", M + 55, y + 16);
        doc.setFont("helvetica", "normal"); doc.setTextColor(40,40,40);
        doc.text(p.passport, M + 76, y + 16);

        doc.setFont("helvetica", "bold"); doc.setTextColor(100,100,100);
        doc.text("NATIONALITY", M + 105, y + 16);
        doc.setFont("helvetica", "normal"); doc.setTextColor(40,40,40);
        doc.text(p.nationality, M + 126, y + 16);

        // Row 2
        doc.setFont("helvetica", "bold"); doc.setTextColor(100,100,100);
        doc.text("SEAT", M + 12, y + 23);
        doc.setFont("helvetica", "normal"); doc.setTextColor(40,40,40);
        doc.text(`${p.seat_number} (${p.seat_preference})`, M + 22, y + 23);

        doc.setFont("helvetica", "bold"); doc.setTextColor(100,100,100);
        doc.text("MEAL", M + 55, y + 23);
        doc.setFont("helvetica", "normal"); doc.setTextColor(40,40,40);
        doc.text(p.meal_preference, M + 67, y + 23);

        doc.setFont("helvetica", "bold"); doc.setTextColor(100,100,100);
        doc.text("BAGGAGE", M + 90, y + 23);
        doc.setFont("helvetica", "normal"); doc.setTextColor(40,40,40);
        doc.text(`24kg incl. + ${p.extra_baggage || "None"}`, M + 110, y + 23);

        y += rowH + 3;
    });

    y += 6;

    // ══════════════════════════════════════════
    // FARE BREAKDOWN
    // ══════════════════════════════════════════
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(0, 34, 68);
    doc.text("FARE BREAKDOWN", M, y);
    doc.setDrawColor(0, 93, 170);
    doc.setLineWidth(0.5);
    doc.line(M, y + 2, W - M, y + 2);
    y += 10;

    // Base fare row
    doc.setFillColor(248, 251, 255);
    doc.rect(M, y - 4, W - 2*M, 9, "F");
    doc.setFontSize(9.5);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(50, 50, 50);
    doc.text(`Base Fare  (${bk.passengers.length} passenger${bk.passengers.length > 1 ? "s" : ""})`, M + 4, y + 2);
    doc.text(bk.base_fare, W - M - 4, y + 2, { align: "right" });
    y += 12;

    // Baggage row (only if applicable)
    const noBaggage = ["$0.00","0.00","0","INR 0","INR 0.00"];
    const hasBaggage = bk.baggage_cost && !noBaggage.some(n => bk.baggage_cost.includes(n) || bk.baggage_cost === n);
    if (hasBaggage) {
        doc.setFillColor(255, 252, 240);
        doc.rect(M, y - 4, W - 2*M, 9, "F");
        doc.setTextColor(50, 50, 50);
        doc.text("Extra Baggage Add-on", M + 4, y + 2);
        doc.text(bk.baggage_cost, W - M - 4, y + 2, { align: "right" });
        y += 12;
    }

    // Total row
    doc.setFillColor(0, 34, 68);
    doc.roundedRect(M, y - 2, W - 2*M, 13, 2, 2, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.text("TOTAL CHARGED  (" + bk.currency_name + ")", M + 4, y + 7);
    doc.text(bk.grand_total, W - M - 4, y + 7, { align: "right" });
    y += 22;

    // ══════════════════════════════════════════
    // DISCLAIMER
    // ══════════════════════════════════════════
    doc.setFontSize(7.5);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(150, 150, 150);
    doc.text("This is a demo booking confirmation generated by the AI Flight Booking Agent (portfolio project).", M, y);
    doc.text("Demo project - not for real bookings. Prices shown in " + bk.currency_name + ".", M, y + 5);

    // ══════════════════════════════════════════
    // FOOTER
    // ══════════════════════════════════════════
    doc.setFillColor(0, 34, 68);
    doc.rect(0, 284, W, 13, "F");

    // Left: logo text
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    doc.text("AI FLIGHT BOOKING AGENT", M, 292);

    // Center: made by
    doc.setFont("helvetica", "normal");
    doc.setTextColor(180, 210, 255);
    doc.text("AI Flight Booking Agent  |  Portfolio Project", W/2, 292, { align: "center" });

    // Right: date
    doc.setTextColor(180, 210, 255);
    doc.text(new Date().toLocaleDateString("en-IN"), W - M, 292, { align: "right" });

    doc.save(`UA_Booking_${bk.pnr}.pdf`);
}

