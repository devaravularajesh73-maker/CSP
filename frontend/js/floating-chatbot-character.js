/**
 * CIVIX.AI — Reusable Animated Floating AI Chatbot Character Controller
 * Supports states: idle | listening | thinking | speaking | success | error
 * Contextual speech bubbles, light/dark theme toggle, eye blinking, sound waves, and reduced motion support.
 */
const FloatingChatbot = {
    state: "idle",
    bubbleTimer: null,
    hideTimer: null,
    resetStateTimer: null,
    bubbleIdx: 0,
    isDarkTheme: false,

    CONTEXTUAL_BUBBLES: [
        "Hi! How can I help you today?",
        "Want to report a civic issue?",
        "You can speak in your preferred language!",
        "Upload a photo to report a complaint.",
        "Need help tracking your complaint?"
    ],

    STATE_LABELS: {
        idle: "Online • Agentic AI",
        listening: "Listening... Speak now",
        thinking: "Thinking & Analyzing...",
        speaking: "Speaking response...",
        success: "Success! Complaint Filed",
        error: "Attention needed"
    },

    init() {
        this.mountStandaloneIfNeeded();

        const savedTheme = localStorage.getItem("civix_chat_theme");
        if (savedTheme === "dark") {
            this.setTheme(true);
        } else if (!savedTheme && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
            this.setTheme(true);
        }

        // Start rotating contextual speech bubbles after short initial greeting delay
        setTimeout(() => this.showNextBubble(), 1500);
        this.bubbleTimer = setInterval(() => this.showNextBubble(), 9000);
        this.setState("idle");
    },

    setRoleContext(role) {
        const base = [
            "Hi! How can I help you today?",
            "Want to report a civic issue?",
            "You can speak in your preferred language!",
            "Upload a photo to report a complaint.",
            "Need help tracking your complaint?"
        ];
        if (role === "administrator") {
            this.CONTEXTUAL_BUBBLES = [
                "Hi Admin! Ready to assist with triage & ward analytics.",
                "Ask me about BBMP Wards, SLA bottlenecks, or routing.",
                "Need Ward or Municipality details? Use the Ward search!",
                ...base
            ];
        } else if (role === "department_officer") {
            this.CONTEXTUAL_BUBBLES = [
                "Hello Officer! Need multilingual translation or ward lookup?",
                "Ask me about SLA deadlines or department dispatches.",
                ...base
            ];
        } else if (role === "field_worker") {
            this.CONTEXTUAL_BUBBLES = [
                "Hi Team! Need live GPS or ward info for a work site?",
                "Speak your field update in any Indian language!",
                ...base
            ];
        } else {
            this.CONTEXTUAL_BUBBLES = base;
        }
        this.applyRolePermissions(role);
    },

    applyRolePermissions(role) {
        const chipsBox = document.querySelector("#aiChatWindow .ai-quick-chips");
        const titleEl = document.querySelector("#aiChatWindow .ai-header-title");
        if (titleEl) {
            const names = {
                citizen: "CIVIX Citizen AI Copilot",
                administrator: "CIVIX Command AI Copilot",
                department_officer: "CIVIX Officer AI Copilot",
                field_worker: "CIVIX Field Site Copilot"
            };
            if (names[role]) titleEl.innerText = names[role];
        }
        if (!chipsBox) return;
        if (role === "administrator" || role === "department_officer") {
            chipsBox.innerHTML = `
                <button class="ai-quick-chip" onclick="sendQuickPrompt('What is the SLA deadline for this issue?')">⏱️ SLA Rules</button>
                <button class="ai-quick-chip" onclick="sendQuickPrompt('List BBMP wards & zones directory')">🏛️ Ward Directory</button>
                <button class="ai-quick-chip" onclick="sendQuickPrompt('What is the BBMP Sahaya helpline number?')">📞 Helplines</button>
            `;
        } else if (role === "field_worker") {
            chipsBox.innerHTML = `
                <button class="ai-quick-chip" onclick="shareGpsLocationWithAI()">📍 Site GPS Check</button>
                <button class="ai-quick-chip" onclick="sendQuickPrompt('How do I upload photo proof after repair?')">📸 Proof Guide</button>
                <button class="ai-quick-chip" onclick="sendQuickPrompt('What is the BBMP Sahaya helpline number?')">📞 Support</button>
            `;
        }
    },

    mountStandaloneIfNeeded() {
        if (document.getElementById("floatingChatbotDock")) return;

        const wrapper = document.createElement("div");
        wrapper.className = "ai-fab-container";
        wrapper.innerHTML = `
            <div id="aiChatWindow" class="ai-chat-window">
                <div class="ai-chat-header">
                    <div class="ai-chat-header-info">
                        <div class="ai-avatar-icon ai-avatar-character">
                            <img src="assets/chatbot-character.png" alt="CIVIX AI Character" class="ai-header-char-img">
                        </div>
                        <div>
                            <div class="ai-header-title">CIVIX Agentic Copilot</div>
                            <div class="ai-header-status">
                                <span class="ai-header-status-dot"></span>
                                <span id="aiCharacterStateText">Online • Agentic AI</span>
                            </div>
                        </div>
                    </div>
                    <div class="ai-chat-header-actions">
                        <button id="aiThemeToggleBtn" class="ai-header-btn" onclick="FloatingChatbot.toggleTheme()" title="Toggle Light/Dark Theme">🌙</button>
                        <button id="aiTtsToggleBtn" class="ai-header-btn tts-active" onclick="toggleChatTTS()" title="Voice Output On/Off">🔊</button>
                        <button class="ai-header-btn" onclick="FloatingChatbot.minimizeChat()" title="Minimize Chat">—</button>
                        <button class="ai-header-btn" onclick="FloatingChatbot.closeChat()" title="Close Chat">&times;</button>
                    </div>
                </div>
                <div class="ai-ward-search-bar">
                    <span class="ai-ward-search-icon">🔍</span>
                    <input type="text" id="aiWardSearchInput" class="ai-ward-search-input"
                        placeholder="Search Municipal Zone, GBA 369 Ward, or BBMP Ward..."
                        oninput="FloatingChatbot.standaloneWardSearch(this.value)">
                    <div id="aiWardSearchResults" class="ai-ward-search-results" style="display:none;"></div>
                </div>
                <div id="aiChatMessages" class="ai-chat-messages">
                    <div class="ai-message assistant" id="aiStep1LanguageCard">
                        🌐 <strong>Step 1 — Choose Language / ನಿಮ್ಮ ಭಾಷೆ / अपनी भाषा:</strong>
                        <div id="aiLangSelectPills" class="ai-lang-pills">
                            <button type="button" class="ai-lang-pill" onclick="selectChatLanguageMode('en')">🇬🇧 English</button>
                            <button type="button" class="ai-lang-pill" onclick="selectChatLanguageMode('kn')">ಕನ್ನಡ</button>
                            <button type="button" class="ai-lang-pill" onclick="selectChatLanguageMode('hi')">हिन्दी</button>
                            <button type="button" class="ai-lang-pill" onclick="selectChatLanguageMode('ta')">தமிழ்</button>
                            <button type="button" class="ai-lang-pill" onclick="selectChatLanguageMode('te')">తెలుగు</button>
                        </div>
                        <div style="font-size:0.76rem; color:var(--color-mocha); margin-top:6px;">
                            Ask civic questions, look up wards/municipalities, or sign in to submit photo grievances!
                        </div>
                    </div>
                </div>
                <div class="ai-quick-chips">
                    <button class="ai-quick-chip" onclick="shareGpsLocationWithAI()">📍 Share GPS</button>
                    <button class="ai-quick-chip" onclick="sendAIChatMessage('What is the BBMP Sahaya helpline number?')">📞 Helpline</button>
                    <button class="ai-quick-chip" onclick="window.location.href='portal.html?tab=new'">➕ Full Report</button>
                </div>
                <div class="ai-chat-input-bar">
                    <button type="button" class="ai-input-btn" onclick="shareGpsLocationWithAI()" title="Share GPS Location">📍</button>
                    <textarea id="aiChatInput" class="ai-chat-textarea" rows="1" placeholder="Ask CIVIX AI in any language..."
                        onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();sendAIChatMessage();}"></textarea>
                    <button type="button" class="ai-btn-send" onclick="sendAIChatMessage()" title="Send">➤</button>
                </div>
            </div>

            <div id="floatingChatbotDock" class="floating-char-dock state-idle">
                <div id="floatingSpeechBubble" class="floating-speech-bubble" onclick="toggleAIChatbot()" role="status" aria-live="polite">
                    <span id="floatingSpeechText">Hi! How can I help you today?</span>
                    <button type="button" class="floating-speech-close" onclick="FloatingChatbot.dismissBubble(event)" aria-label="Dismiss tip">&times;</button>
                </div>
                <button id="aiFabBtn" class="ai-fab-char-btn state-idle" onclick="toggleAIChatbot()" title="Open CIVIX Agentic AI Assistant">
                    <span class="char-glow-aura"></span>
                    <span class="char-thinking-ring"></span>
                    <span class="char-sound-wave wave-1"></span>
                    <span class="char-sound-wave wave-2"></span>
                    <span class="char-success-burst">✨🎉✨</span>
                    <div class="char-avatar-stage">
                        <img src="assets/chatbot-character.png" alt="CIVIX Virtual Civic Assistant" class="char-logo-img" />
                        <span class="char-eyelid eyelid-left"></span>
                        <span class="char-eyelid eyelid-right"></span>
                        <span class="char-thinking-dots"><i></i><i></i><i></i></span>
                    </div>
                </button>
            </div>
        `;
        document.body.appendChild(wrapper);
        this.installStandaloneFallbacks();
    },

    installStandaloneFallbacks() {
        let standaloneLang = (typeof I18N !== "undefined" && I18N.getLanguage) ? I18N.getLanguage() : "en";
        let standaloneTts = true;
        let standaloneAudio = null;

        if (typeof window.toggleAIChatbot !== "function") {
            window.toggleAIChatbot = () => {
                const win = document.getElementById("aiChatWindow");
                if (!win) return;
                const open = win.classList.toggle("active");
                if (open) {
                    this.dismissBubble();
                    document.getElementById("aiChatInput")?.focus();
                }
            };
        }
        if (typeof window.toggleChatTTS !== "function") {
            window.toggleChatTTS = () => {
                standaloneTts = !standaloneTts;
                const btn = document.getElementById("aiTtsToggleBtn");
                if (btn) btn.innerText = standaloneTts ? "🔊" : "🔇";
                if (!standaloneTts && standaloneAudio) { try { standaloneAudio.pause(); } catch (e) {} }
            };
        }
        if (typeof window.selectChatLanguageMode !== "function") {
            window.selectChatLanguageMode = (lang) => {
                standaloneLang = lang || "en";
                if (typeof I18N !== "undefined" && I18N.setLanguage) I18N.setLanguage(standaloneLang);
                document.querySelectorAll(".ai-lang-pill").forEach(b => b.classList.toggle("active", (b.getAttribute("onclick") || "").includes(`'${standaloneLang}'`)));
                window.sendAIChatMessage(`Language set to ${standaloneLang}. Tell me how I can report an issue.`);
            };
        }
        if (typeof window.shareGpsLocationWithAI !== "function") {
            window.shareGpsLocationWithAI = () => {
                if (!navigator.geolocation) return alert("GPS unavailable in this browser.");
                navigator.geolocation.getCurrentPosition(
                    (pos) => window.sendAIChatMessage({ message: `📍 My Current GPS Location: ${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`, latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
                    () => alert("Allow browser Location permission to share GPS."),
                    { enableHighAccuracy: true, timeout: 9000, maximumAge: 0 }
                );
            };
        }
        if (typeof window.sendAIChatMessage !== "function") {
            window.sendAIChatMessage = async (payload) => {
                const inp = document.getElementById("aiChatInput");
                let msg = typeof payload === "object" && payload ? payload.message : (typeof payload === "string" ? payload : (inp ? inp.value.trim() : ""));
                const lat = typeof payload === "object" && payload ? payload.latitude : null;
                const lng = typeof payload === "object" && payload ? payload.longitude : null;
                if (!msg) return;
                if (inp && typeof payload !== "string") inp.value = "";
                const box = document.getElementById("aiChatMessages");
                if (box) {
                    const div = document.createElement("div");
                    div.className = "ai-message user";
                    div.textContent = msg;
                    box.appendChild(div);
                    box.scrollTop = box.scrollHeight;
                }
                this.setState("thinking");
                try {
                    const res = await API.aiChat({ message: msg, language: standaloneLang, latitude: lat, longitude: lng });
                    const reply = res.reply || res.reply_text || "";
                    if (box) {
                        const rDiv = document.createElement("div");
                        rDiv.className = "ai-message assistant";
                        rDiv.textContent = reply;
                        box.appendChild(rDiv);
                        box.scrollTop = box.scrollHeight;
                    }
                    if (standaloneTts && reply && API.synthesizeTTS) {
                        this.setState("speaking");
                        const blob = await API.synthesizeTTS(reply.slice(0, 350), standaloneLang);
                        const url = URL.createObjectURL(blob);
                        standaloneAudio = new Audio(url);
                        standaloneAudio.onended = () => { URL.revokeObjectURL(url); this.setState("idle"); };
                        standaloneAudio.play().catch(() => this.setState("idle"));
                    } else {
                        this.setState("idle");
                    }
                } catch (err) {
                    this.setState("error", 3500);
                }
            };
        }
    },

    async standaloneWardSearch(q) {
        const resBox = document.getElementById("aiWardSearchResults");
        if (!resBox) return;
        const clean = (q || "").trim();
        if (!clean) { resBox.style.display = "none"; return; }
        try {
            const data = await API.getWardsDirectory(clean, true);
            const list = [...(data.gba_wards || []), ...(data.wards || [])].slice(0, 10);
            resBox.innerHTML = list.length
                ? list.map(w => `<div class="ai-ward-search-item" onclick="document.getElementById('aiWardSearchResults').style.display='none'; sendAIChatMessage({message:'Show details for Ward ${w.ward_number} (${w.ward_name})', latitude:${w.latitude || 12.9716}, longitude:${w.longitude || 77.5946}})"><strong>Ward #${w.ward_number} — ${w.ward_name}</strong><br><span style="color:var(--color-mocha);">${w.zone_name || w.municipal_zone || ''} ${w.corporation || w.gba_corporation || ''}</span></div>`).join("")
                : `<div class="ai-ward-search-item">No matching ward found.</div>`;
            resBox.style.display = "block";
        } catch (e) { }
    },

    setState(newState = "idle", autoResetMs = 0) {
        this.state = newState;
        clearTimeout(this.resetStateTimer);

        const dock = document.getElementById("floatingChatbotDock");
        const fab = document.getElementById("aiFabBtn");
        const statusLabel = document.getElementById("aiCharacterStateText");

        const allStates = ["state-idle", "state-listening", "state-thinking", "state-speaking", "state-success", "state-error"];
        [dock, fab].forEach(el => {
            if (!el) return;
            el.classList.remove(...allStates);
            el.classList.add(`state-${newState}`);
        });

        if (statusLabel && this.STATE_LABELS[newState]) {
            statusLabel.innerText = this.STATE_LABELS[newState];
        }

        if (autoResetMs > 0 && newState !== "idle") {
            this.resetStateTimer = setTimeout(() => this.setState("idle"), autoResetMs);
        }
    },

    showNextBubble(customText = null) {
        const bubble = document.getElementById("floatingSpeechBubble");
        const textEl = document.getElementById("floatingSpeechText");
        const chatWin = document.getElementById("aiChatWindow");
        if (!bubble || !textEl) return;

        // Do not cover the open chat window with floating promo bubbles unless explicit custom prompt
        if (!customText && chatWin && chatWin.classList.contains("active")) {
            bubble.classList.remove("visible");
            return;
        }

        const msg = customText || this.CONTEXTUAL_BUBBLES[this.bubbleIdx % this.CONTEXTUAL_BUBBLES.length];
        if (!customText) this.bubbleIdx++;

        textEl.innerText = msg;
        bubble.classList.add("visible");

        clearTimeout(this.hideTimer);
        this.hideTimer = setTimeout(() => {
            bubble.classList.remove("visible");
        }, 4500);
    },

    dismissBubble(e) {
        if (e) e.stopPropagation();
        const bubble = document.getElementById("floatingSpeechBubble");
        if (bubble) bubble.classList.remove("visible");
        clearTimeout(this.hideTimer);
    },

    toggleTheme() {
        this.setTheme(!this.isDarkTheme);
    },

    setTheme(dark) {
        this.isDarkTheme = Boolean(dark);
        const win = document.getElementById("aiChatWindow");
        const btn = document.getElementById("aiThemeToggleBtn");
        if (win) win.classList.toggle("ai-theme-dark", this.isDarkTheme);
        if (btn) {
            btn.innerText = this.isDarkTheme ? "☀️" : "🌙";
            btn.title = this.isDarkTheme ? "Switch to Light Chat Theme" : "Switch to Dark Chat Theme";
        }
        localStorage.setItem("civix_chat_theme", this.isDarkTheme ? "dark" : "light");
    },

    minimizeChat() {
        const win = document.getElementById("aiChatWindow");
        if (win) win.classList.remove("active");
        if (typeof isChatbotOpen !== "undefined") window.isChatbotOpen = false;
        this.showNextBubble("Chat minimized — click me anytime!");
    },

    closeChat() {
        const win = document.getElementById("aiChatWindow");
        if (win) win.classList.remove("active");
        if (typeof isChatbotOpen !== "undefined") window.isChatbotOpen = false;
        if (window.speechSynthesis) window.speechSynthesis.cancel();
        if (typeof activeTtsAudio !== "undefined" && activeTtsAudio) {
            try { activeTtsAudio.pause(); } catch (e) { }
        }
        this.setState("idle");
    }
};

document.addEventListener("DOMContentLoaded", () => {
    FloatingChatbot.init();
});
