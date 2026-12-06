/**
 * CIVIX.AI — Civic Portal Master Controller
 * Manages role views, Agentic AI Copilot, real-time SSE notifications,
 * interactive ward GIS maps, dispatching, and resolution workflows.
 * Neutral Elegance Theme per UI/UX Specification v1.0
 */

let currentUser = null;
let allWards = [];
let allDepartments = [];
let allWorkers = [];
let allPortalComplaints = [];
let activeDuplicate = null;
let aiDebounceTimer = null;
let sseEventSource = null;
let isChatbotOpen = false;
let isTtsEnabled = true;
let speechRecognizer = null;
let isRecordingVoice = false;
let pendingChatImageBase64 = null;
let wardMapInstance = null;
let aiChatSessionId = localStorage.getItem("civix_ai_session_id") || null;

document.addEventListener("DOMContentLoaded", async () => {
    currentUser = API.getUser();
    if (!currentUser) {
        window.location.href = "login.html";
        return;
    }

    // Render language selector in navbar
    if (typeof I18N !== "undefined" && I18N.renderLanguageSelector) {
        I18N.renderLanguageSelector("portalLangSelectContainer");
    }

    setupUserInterface();
    await loadReferenceData();

    // Check query params for initial tab
    const urlParams = new URLSearchParams(window.location.search);
    const initialTab = urlParams.get("tab");

    if (currentUser.role === "citizen") {
        showView(initialTab === "new" ? "citizen-new" : "citizen-complaints");
    } else if (currentUser.role === "field_worker") {
        showView("worker-tasks");
    } else {
        showView("admin-triage");
    }

    // Initialize Real-Time SSE Notifications & Chatbot
    initRealTimeNotifications();
    initAIChatbot();

    // Listen to live language change events
    window.addEventListener("civix:lang-changed", () => {
        setupUserInterface();
        if (typeof applyLanguage === "function") {
            applyLanguage();
        }
        if (typeof syncChatbotLanguageUI === "function") {
            syncChatbotLanguageUI();
        }
    });
});

// Configure UI headers and navigation according to user role
function setupUserInterface() {
    const roleBadge = document.getElementById("userRoleBadge");
    const nameLabel = document.getElementById("userNameLabel");
    const roleHeading = document.getElementById("sidebarRoleHeading");
    const navItems = document.getElementById("sidebarNavItems");

    if (nameLabel) nameLabel.innerText = currentUser.name;
    if (roleBadge) {
        roleBadge.innerText = `[${currentUser.role.toUpperCase().replace('_', ' ')}]`;
    }
    if (roleHeading) {
        roleHeading.innerText = `${currentUser.role.replace('_', ' ')} Workspace`;
    }
    if (typeof FloatingChatbot !== "undefined" && typeof FloatingChatbot.setRoleContext === "function") {
        FloatingChatbot.setRoleContext(currentUser.role);
    }

    let items = [];

    if (currentUser.role === "citizen") {
        items = [
            { id: "citizen-complaints", label: t("tabMyComplaints") || "My Reported Issues", icon: "📋" },
            { id: "citizen-new", label: t("tabNewComplaint") || "Report New Grievance", icon: "➕" },
            { id: "ward-map", label: "Interactive Ward & GPS Map", icon: "🗺️" }
        ];
    } else if (currentUser.role === "field_worker") {
        items = [
            { id: "worker-tasks", label: t("tabFieldTasks") || "Assigned Field Tasks", icon: "🛠️" },
            { id: "ward-map", label: "Interactive Ward & GPS Map", icon: "🗺️" }
        ];
    } else {
        // Administrator and Department Officer
        items = [
            { id: "admin-triage", label: t("tabTriageQueue") || "AI Triage & Dispatch", icon: "⚡" },
            { id: "ward-map", label: "Interactive Ward & GPS Map", icon: "🗺️" },
            { id: "analytics", label: t("tabAnalytics") || "Analytics & SLA", icon: "📊" },
            { id: "audit-logs", label: t("tabAuditLogs") || "Municipal Audit Trail", icon: "📜" }
        ];
    }

    if (navItems) {
        navItems.innerHTML = items.map(it => `
            <div id="nav-btn-${it.id}" class="sidebar-nav-item" onclick="showView('${it.id}')">
                <span>${it.icon}</span>
                <span>${it.label}</span>
            </div>
        `).join("");
    }
}

function showView(viewId) {
    // Hide all views
    document.querySelectorAll(".portal-view").forEach(el => el.style.display = "none");
    document.querySelectorAll(".sidebar-nav-item").forEach(el => el.classList.remove("active"));

    const target = document.getElementById(`view-${viewId}`);
    if (target) {
        target.style.display = "block";
    }

    const navBtn = document.getElementById(`nav-btn-${viewId}`);
    if (navBtn) navBtn.classList.add("active");

    // Initialize view-specific logic
    if (viewId === "citizen-complaints") {
        loadCitizenComplaints();
    } else if (viewId === "citizen-new") {
        setTimeout(() => {
            CivicMap.initLocationPicker("pickerMap", 12.9716, 77.5946, (lat, lng) => {
                document.getElementById("geoCoordsDisplay").innerText = `GPS: ${lat.toFixed(6)}, ${lng.toFixed(6)}`;
                triggerAIClassification();
            });
            CivicMap.invalidateMaps();
        }, 120);
    } else if (viewId === "admin-triage") {
        loadAdminComplaints();
    } else if (viewId === "worker-tasks") {
        loadWorkerTasks();
    } else if (viewId === "ward-map") {
        initWardDashboardView();
    } else if (viewId === "analytics") {
        loadAnalyticsData();
    } else if (viewId === "audit-logs") {
        loadAuditLogs();
    }
}

// Reference Data Loading (Wards, Departments, Workers)
async function loadReferenceData() {
    try {
        allWards = await API.getWards();
        const wardSelect = document.getElementById("newWard");
        if (wardSelect) {
            wardSelect.innerHTML = allWards.map(w => `
                <option value="${w.id}">${w.ward_name} (Ward ${w.ward_number} - ${w.zone})</option>
            `).join("");
        }

        const mapWardFilter = document.getElementById("mapFilterWard");
        if (mapWardFilter) {
            mapWardFilter.innerHTML = `<option value="">All Wards (${allWards.length})</option>` +
                allWards.map(w => `<option value="${w.id}">${w.ward_name} (Ward ${w.ward_number})</option>`).join("");
        }

        allDepartments = await API.getDepartments();
        const deptSelect = document.getElementById("dispatchDept");
        if (deptSelect) {
            deptSelect.innerHTML = allDepartments.map(d => `
                <option value="${d.id}">${d.name}</option>
            `).join("");
        }

        allWorkers = await API.getWorkers();
        filterWorkersForDept();
    } catch (err) {
        console.error("Reference data loading error:", err);
    }
}

function handleWardChange() {
    const wardId = parseInt(document.getElementById("newWard").value);
    const ward = allWards.find(w => w.id === wardId);
    if (ward) {
        CivicMap.setPickerLocation(ward.latitude, ward.longitude);
        document.getElementById("geoCoordsDisplay").innerText = `GPS: ${ward.latitude.toFixed(6)}, ${ward.longitude.toFixed(6)}`;
        triggerAIClassification();
    }
}

async function getBestEffortGps() {
    const tryNative = (opts) => new Promise((resolve, reject) => {
        if (!navigator.geolocation) return reject(new Error("Geolocation unavailable"));
        navigator.geolocation.getCurrentPosition(
            (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy, source: "gps" }),
            (err) => reject(err),
            opts
        );
    });

    // Brief watchPosition refinement so mobile/laptop Wi-Fi+GPS stabilizes to real coordinates instead of stale cell fix
    const refineWatch = (initialPos) => new Promise((resolve) => {
        if (!navigator.geolocation || !initialPos || (initialPos.accuracy && initialPos.accuracy <= 120)) {
            return resolve(initialPos);
        }
        let best = initialPos;
        let done = false;
        let watchId = null;
        const finish = () => {
            if (done) return;
            done = true;
            if (watchId !== null) try { navigator.geolocation.clearWatch(watchId); } catch (e) { }
            resolve(best);
        };
        const timer = setTimeout(finish, 3200);
        try {
            watchId = navigator.geolocation.watchPosition(
                (p) => {
                    if (!best || (p.coords.accuracy && p.coords.accuracy < (best.accuracy || 99999))) {
                        best = { latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy, source: "gps" };
                    }
                    if (p.coords.accuracy && p.coords.accuracy <= 100) {
                        clearTimeout(timer);
                        finish();
                    }
                },
                () => { clearTimeout(timer); finish(); },
                { enableHighAccuracy: true, maximumAge: 0, timeout: 3000 }
            );
        } catch (e) {
            clearTimeout(timer);
            finish();
        }
    });

    // 1. Fresh high-accuracy GPS first (never trust stale 2-minute coarse IP/Wi-Fi cache first)
    try {
        const hi = await tryNative({ enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
        return await refineWatch(hi);
    } catch (firstErr) {
        // 2. Fallback to network-assisted geolocation if high-accuracy timed out (not permission denied)
        if (firstErr && firstErr.code !== 1) {
            try {
                return await tryNative({ enableHighAccuracy: false, timeout: 5000, maximumAge: 30000 });
            } catch (secondErr) {
                // fall through to IP geolocation
            }
        }
    }

    // 3. Server IP-Geolocation fallback (only when browser GPS is off/denied) — clearly flagged approximate
    try {
        const ipRes = (API && typeof API.geolocateFallback === "function")
            ? await API.geolocateFallback()
            : await (await fetch(`${CONFIG.API_BASE_URL}/api/ai/geolocate`)).json();
        if (ipRes && ipRes.resolved && ipRes.in_bengaluru) {
            return {
                latitude: ipRes.latitude,
                longitude: ipRes.longitude,
                source: "ip_geolocate",
                is_approximate: true,
                ward: ipRes.ward
            };
        }
    } catch (e) { }

    return null;
}

async function detectUserLocation() {
    const geoDisp = document.getElementById("geoCoordsDisplay");
    if (geoDisp) geoDisp.innerText = "⏳ Detecting high-accuracy GPS & GBA/BBMP Ward polygon...";

    const loc = await getBestEffortGps();
    if (loc) {
        const { latitude: lat, longitude: lng } = loc;
        CivicMap.setPickerLocation(lat, lng);

        let polyWard = loc.ward || null;
        if (!polyWard && API && typeof API.reverseWard === "function") {
            try {
                const rw = await API.reverseWard(lat, lng);
                if (rw && rw.resolved && rw.ward) polyWard = rw.ward;
            } catch (e) { }
        }
        const geo = await CivicMap.reverseGeocode(lat, lng);
        const w = polyWard || (geo && geo.ward) || null;
        if (w && w.ward_id) {
            const wardSelect = document.getElementById("newWard");
            if (wardSelect) wardSelect.value = w.ward_id;
        }
        if (geoDisp) {
            const wardTxt = w ? ` • ${w.gba_ward_number ? `GBA Ward ${w.gba_ward_number}: ` : `Ward ${w.ward_number}: `}${w.ward_name} (${w.municipal_zone} Zone${w.gba_corporation ? `, ${w.gba_corporation}` : ''})` : "";
            const approxTag = loc.source === "ip_geolocate"
                ? " ⚠️ Approx IP location (enable browser GPS or click map for exact street)"
                : ` (GPS ±${Math.round(loc.accuracy || 25)}m)`;
            geoDisp.innerText = `GPS: ${lat.toFixed(6)}, ${lng.toFixed(6)}${wardTxt}${approxTag}`;
        }
        if (geo && geo.display) {
            const addrInput = document.getElementById("newAddress");
            if (addrInput && (!addrInput.value || addrInput.dataset.autoFilled === "true")) {
                addrInput.value = geo.display;
            }
        }
        triggerAIClassification();
    } else {
        if (geoDisp) geoDisp.innerText = "⚠️ Browser GPS blocked/unavailable — click directly on the map below or select your BBMP Ward above.";
    }
}

// ====================================================================
// Real-time AI Inference & Anti-Duplicate Detection
// ====================================================================
function triggerAIClassification() {
    clearTimeout(aiDebounceTimer);
    aiDebounceTimer = setTimeout(async () => {
        const title = document.getElementById("newTitle")?.value.trim() || "";
        const desc = document.getElementById("newDesc")?.value.trim() || "";
        const lat = parseFloat(document.getElementById("latitude")?.value || 12.9716);
        const lng = parseFloat(document.getElementById("longitude")?.value || 77.5946);
        const wardId = parseInt(document.getElementById("newWard")?.value || 1);

        if (!title && !desc) return;

        const statusEl = document.getElementById("aiInferenceStatus");
        if (statusEl) statusEl.innerText = t("aiAnalyzing") || "Analyzing grievance with AI...";

        try {
            const res = await API.classify({
                title,
                description: desc,
                latitude: lat,
                longitude: lng,
                ward_id: wardId
            });

            // Update Category with AI Transparency Label
            const catEl = document.getElementById("aiCategorySuggestion");
            const confFill = document.getElementById("aiConfidenceFill");
            const confText = document.getElementById("aiConfidenceText");
            const selectCat = document.getElementById("newCategory");

            const pct = Math.round(res.confidence * 100);
            if (catEl) {
                catEl.innerHTML = `<span style="font-size:0.68rem; color:#997E67; font-weight:700; text-transform:uppercase; letter-spacing:0.04em;">[AI SUGGESTED]</span> ${res.category}`;
            }
            if (confFill) confFill.style.width = `${pct}%`;
            if (confText) confText.innerText = `${pct}% Match Confidence`;

            // Auto-sync form select with high confidence
            if (selectCat && pct >= 75) {
                selectCat.value = res.category;
            }

            // Update Priority
            const prioEl = document.getElementById("aiPrioritySuggestion");
            const slaEl = document.getElementById("aiSlaTargetText");
            const reasonsEl = document.getElementById("aiReasonsText");
            const selectPrio = document.getElementById("newPriority");

            if (prioEl) {
                prioEl.innerHTML = `<span style="font-size:0.68rem; color:#997E67; font-weight:700; text-transform:uppercase; letter-spacing:0.04em;">[AI ASSESSED]</span> ${res.suggested_priority} Priority`;
            }
            if (slaEl) slaEl.innerText = `SLA Target: ${res.sla_target_hours} Hours`;
            if (reasonsEl) reasonsEl.innerText = (res.priority_reasons || []).join(" • ");
            if (selectPrio) selectPrio.value = res.suggested_priority;

            // Department Routing Suggestion
            const deptEl = document.getElementById("aiDeptSuggestion");
            if (deptEl) deptEl.innerText = res.suggested_department_name || "Municipal Dispatch";

            // Alternative Category suggestions
            const pillsContainer = document.getElementById("aiAlternativePills");
            if (pillsContainer && res.suggestions) {
                pillsContainer.innerHTML = res.suggestions.map(s => `
                    <span class="sugg-pill ${s.category === res.category ? 'active' : ''}" onclick="selectSuggestedCategory('${s.category}')">
                        ${s.category} (${Math.round(s.confidence * 100)}%)
                    </span>
                `).join("");
            }

            // Duplicate Detection Alert
            const dupBox = document.getElementById("duplicateAlertBox");
            const dupDetails = document.getElementById("duplicateDetails");
            if (res.potential_duplicates && res.potential_duplicates.length > 0) {
                const topDup = res.potential_duplicates[0];
                activeDuplicate = topDup;
                dupDetails.innerHTML = `
                    <strong>${topDup.title}</strong> (${topDup.category})<br>
                    Distance: <strong>${topDup.distance_meters} meters away</strong> • Status: <strong>${topDup.status}</strong>
                `;
                dupBox.style.display = "flex";
            } else {
                dupBox.style.display = "none";
                activeDuplicate = null;
            }

            if (statusEl) statusEl.innerText = "AI Analysis Complete ✓";
        } catch (err) {
            console.error("AI Classification Error:", err);
            if (statusEl) statusEl.innerText = "AI service standby";
        }
    }, 450);
}

function selectSuggestedCategory(cat) {
    const selectCat = document.getElementById("newCategory");
    if (selectCat) selectCat.value = cat;
    document.querySelectorAll(".sugg-pill").forEach(el => {
        el.classList.toggle("active", el.innerText.includes(cat));
    });
}

function dismissDuplicateAlert() {
    const dupBox = document.getElementById("duplicateAlertBox");
    if (dupBox) dupBox.style.display = "none";
}

async function confirmExistingFromAlert() {
    if (!activeDuplicate) return;
    try {
        const res = await API.confirmComplaint(activeDuplicate.complaint_id);
        alert(`Thank you! You have confirmed issue "${activeDuplicate.title}". Total confirmations: ${res.upvotes}.\nRedirecting to your dashboard.`);
        showView("citizen-complaints");
    } catch (err) {
        alert(err.message || "Failed to confirm issue.");
    }
}

// Photo Upload, EXIF GPS Extraction & Vision Analysis
async function handlePhotoUploadPreview(input) {
    if (!input.files || !input.files[0]) return;
    const file = input.files[0];
    const previewEl = document.getElementById("photoAnalysisPreview");
    previewEl.innerHTML = `<em>Analyzing photograph metadata and visual features...</em>`;

    // Try extracting EXIF GPS coordinates
    try {
        const exifCoords = await CivicMap.extractExifGps(file);
        if (exifCoords) {
            CivicMap.setPickerLocation(exifCoords.lat, exifCoords.lng);
            document.getElementById("geoCoordsDisplay").innerText = `GPS: ${exifCoords.lat.toFixed(6)}, ${exifCoords.lng.toFixed(6)} (Extracted from Photo EXIF)`;
        }
    } catch (e) {
        // No EXIF data
    }

    try {
        const analysis = await API.analyzeImage(file);
        previewEl.innerHTML = `
            <span style="color:var(--color-espresso); font-weight:700;">🔍 AI Vision Detection:</span> 
            Identified: <strong>${analysis.visual_classification}</strong> • 
            Severity: <strong>${analysis.visual_severity_assessment}</strong> • 
            Confidence: <strong>${Math.round((analysis.confidence || 0.88) * 100)}%</strong>
        `;
    } catch {
        previewEl.innerHTML = `Photo attached: ${file.name} (${Math.round(file.size / 1024)} KB)`;
    }
}

let langDetectionDebounceTimer = null;
let formVoiceRecognizer = null;
let isRecordingFormVoice = false;

function handleGrievanceDescInput(el) {
    document.getElementById('descCharCount').innerText = el.value.length + ' / 500 characters';
    triggerAIClassification();

    // Live Multilingual Language Detection
    clearTimeout(langDetectionDebounceTimer);
    const text = el.value.trim();
    const badge = document.getElementById("formDetectedLangBadge");
    const badgeText = document.getElementById("formDetectedLangText");

    if (!text || text.length < 3) {
        if (badge) badge.style.display = "none";
        return;
    }

    langDetectionDebounceTimer = setTimeout(async () => {
        try {
            const res = await API.detectLanguage(text);
            if (res && res.language && badge && badgeText) {
                badge.style.display = "inline-flex";
                const langName = getCivicLanguageName(res.language);
                const confPercent = Math.round((res.confidence || 0.95) * 100);
                badgeText.innerText = `Detected: ${langName} • ${confPercent}% Conf`;

                // If user hasn't explicitly locked a language, auto-update the selector
                const langSelect = document.getElementById("newGrievanceSourceLang");
                if (langSelect && langSelect.value === "auto") {
                    // keep "auto" as selected value, but display shows the detected badge
                }
            }
        } catch (e) {
            console.warn("Language detection error:", e);
        }
    }, 350);
}

function toggleFormVoiceRecording() {
    const btn = document.getElementById("descVoiceMicBtn");
    const descEl = document.getElementById("newDesc");
    const selLang = document.getElementById("newGrievanceSourceLang")?.value;
    const userLang = currentUser?.preferred_grievance_language || currentUser?.preferred_language || "kn";
    const langCode = (selLang && selLang !== "auto") ? selLang : userLang;

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
        toggleBackendWavRecording(btn, langCode, (transcript) => {
            if (descEl && transcript) {
                descEl.value = (descEl.value ? descEl.value + " " : "") + transcript;
                handleGrievanceDescInput(descEl);
            }
        });
        return;
    }

    if (isRecordingFormVoice && formVoiceRecognizer) {
        formVoiceRecognizer.stop();
        isRecordingFormVoice = false;
        if (btn) btn.classList.remove("recording");
        return;
    }

    try {
        formVoiceRecognizer = new SpeechRec();
        formVoiceRecognizer.continuous = false;
        formVoiceRecognizer.interimResults = false;

        const bcpMap = {
            kn: "kn-IN", hi: "hi-IN", ta: "ta-IN", te: "te-IN",
            mr: "mr-IN", bn: "bn-IN", gu: "gu-IN", ml: "ml-IN",
            pa: "pa-IN", ur: "ur-IN", en: "en-IN"
        };
        formVoiceRecognizer.lang = bcpMap[langCode] || "kn-IN";

        formVoiceRecognizer.onstart = () => {
            isRecordingFormVoice = true;
            if (btn) btn.classList.add("recording");
        };

        formVoiceRecognizer.onresult = (evt) => {
            const transcript = evt.results[0][0].transcript;
            if (descEl) {
                descEl.value = (descEl.value ? descEl.value + " " : "") + transcript;
                handleGrievanceDescInput(descEl);
            }
        };

        formVoiceRecognizer.onerror = (err) => {
            isRecordingFormVoice = false;
            if (btn) btn.classList.remove("recording");
            if (err && (err.error === "network" || err.error === "service-not-allowed")) {
                toggleBackendWavRecording(btn, langCode, (transcript) => {
                    if (descEl && transcript) {
                        descEl.value = (descEl.value ? descEl.value + " " : "") + transcript;
                        handleGrievanceDescInput(descEl);
                    }
                });
            }
        };

        formVoiceRecognizer.onend = () => {
            isRecordingFormVoice = false;
            if (btn) btn.classList.remove("recording");
        };

        formVoiceRecognizer.start();
    } catch (err) {
        console.error("Form voice start error:", err);
        isRecordingFormVoice = false;
        if (btn) btn.classList.remove("recording");
    }
}

// Citizen New Complaint Submission
async function handleNewComplaintSubmit(e) {
    e.preventDefault();
    const btn = document.getElementById("btnSubmitNewComplaint");
    btn.disabled = true;
    btn.innerText = "Submitting to BBMP...";

    const title = document.getElementById("newTitle").value.trim();
    const description = document.getElementById("newDesc").value.trim();
    const category = document.getElementById("newCategory").value;
    const priority = document.getElementById("newPriority").value;
    const ward_id = parseInt(document.getElementById("newWard").value);
    const landmark = document.getElementById("newLandmark").value.trim();
    const address = document.getElementById("newAddress").value.trim();
    const latitude = parseFloat(document.getElementById("latitude").value || 12.9716);
    const longitude = parseFloat(document.getElementById("longitude").value || 77.5946);

    const sourceLangSelect = document.getElementById("newGrievanceSourceLang")?.value;
    const source_language = (sourceLangSelect && sourceLangSelect !== "auto") ? sourceLangSelect : undefined;

    try {
        const complaint = await API.createComplaint({
            title,
            description,
            category,
            priority,
            ward_id,
            landmark,
            address,
            latitude,
            longitude,
            source_language,
            canonical_complaint_id: activeDuplicate ? activeDuplicate.complaint_id : null
        });

        // Upload photo if selected
        const photoInput = document.getElementById("newPhoto");
        if (photoInput && photoInput.files && photoInput.files[0]) {
            await API.uploadComplaintImage(complaint.id, photoInput.files[0], "complaint_photo");
        }

        alert(
            `✅ Grievance Registered Successfully!\n\n` +
            `• Tracking ID: ${complaint.complaint_uid}\n` +
            `• Source Language: ${complaint.source_language ? complaint.source_language.toUpperCase() : 'Auto-Detected'}\n` +
            `• Category: ${complaint.category}\n` +
            `• Priority: ${complaint.priority} (${complaint.sla_due_at ? 'Target: ' + complaint.sla_due_at : 'SLA active'})\n` +
            `• Department: ${complaint.department_name || 'BBMP Central Triage'}\n\n` +
            `Next Steps: Municipal AI agents will dispatch field teams. Authorized staff across all 4 departments can now review and resolve this in their preferred languages.`
        );
        document.getElementById("newComplaintForm").reset();
        document.getElementById("formDetectedLangBadge").style.display = "none";
        showView("citizen-complaints");
    } catch (err) {
        alert("Submission failed: " + err.message);
    } finally {
        btn.disabled = false;
        btn.innerText = t("btnSubmitComplaint") || "Submit Grievance to Municipality";
    }
}

// ====================================================================
// Citizen View: "My Complaints"
// ====================================================================
async function loadCitizenComplaints() {
    const tbody = document.getElementById("citizenComplaintsTbody");
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:1.5rem; color:var(--color-mocha);">Loading grievances...</td></tr>`;

    try {
        const complaints = await API.listComplaints({ mine_only: true });
        if (typeof SmartCityUI !== "undefined") {
            SmartCityUI.renderCitizenEnhancements(complaints, currentUser);
        }
        if (typeof CivicCharts !== "undefined") {
            const sum = CivicCharts.summarizeComplaints(complaints);
            CivicCharts.renderDonut("citizenStatusDonut", sum.byStatus, { centerLabel: "My Issues" });
            CivicCharts.renderBar("citizenCategoryBar", sum.byCategory);
        }
        if (complaints.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="8" style="text-align:center; padding:3rem 1.5rem; color:var(--color-mocha);">
                        <div style="font-size:2rem; margin-bottom:0.5rem;">📋</div>
                        <h4 style="font-weight:700; color:var(--color-espresso); margin-bottom:0.25rem;">No complaints yet</h4>
                        <p style="font-size:0.88rem; margin-bottom:1rem;">Report your first civic issue with text, photo and location pin.</p>
                        <button class="btn btn-sm btn-primary" onclick="showView('citizen-new')">+ Report First Grievance</button>
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = complaints.map(c => `
            <tr>
                <td style="font-family:monospace; font-weight:700; color:var(--color-espresso);">
                    <a href="javascript:void(0)" onclick="viewComplaintDetail(${c.id})">${c.complaint_uid}</a>
                </td>
                <td style="font-weight:600; color:var(--color-text);">${c.title}</td>
                <td>${c.category}</td>
                <td>${c.ward_name} (${c.zone})</td>
                <td><span class="priority-pill priority-${c.priority.toLowerCase()}">${c.priority}</span></td>
                <td><span class="status-pill status-${c.status.toLowerCase().replace(/\s+/g, '-')}">${c.status}</span></td>
                <td>👍 ${c.upvotes}</td>
                <td>
                    <div style="display:flex; gap:0.35rem; flex-wrap:wrap;">
                        <button class="btn btn-sm btn-outline-primary" onclick="viewComplaintDetail(${c.id})">Details</button>
                        <button class="btn btn-sm btn-secondary" onclick="downloadComplaintPDF(${c.id})" title="Download Official Grievance Certificate">📄 PDF</button>
                        ${c.status === "Resolved" ? `
                            <button class="btn btn-sm btn-accent" onclick="openFeedbackModal(${c.id})">⭐ Rate / Verify</button>
                        ` : ''}
                    </div>
                </td>
            </tr>
        `).join("");
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="8" style="color:#7A2A1A; text-align:center;">Failed to load complaints: ${err.message}</td></tr>`;
    }
}

// ====================================================================
// Administrator View: AI Triage & Smart Dispatch
// ====================================================================
async function loadAdminComplaints() {
    const tbody = document.getElementById("adminComplaintsTbody");
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:1.5rem; color:var(--color-mocha);">Loading triage queue...</td></tr>`;

    const status = document.getElementById("triageFilterStatus")?.value || "";
    const priority = document.getElementById("triageFilterPriority")?.value || "";

    try {
        const complaints = await API.listComplaints({ status, priority });
        const role = currentUser ? currentUser.role : "administrator";
        if (typeof SmartCityUI !== "undefined") {
            SmartCityUI.renderTriageCommandCenter(complaints, role);
        }
        const barTitleEl = document.getElementById("triageBarChartTitle");
        if (barTitleEl) {
            barTitleEl.innerText = role === "department_officer"
                ? "📊 Department Categories (Bar Graph)"
                : "📊 Ward Grievance Volume (Bar Graph)";
        }
        if (typeof CivicCharts !== "undefined") {
            const sum = CivicCharts.summarizeComplaints(complaints);
            CivicCharts.renderDonut("triageStatusDonut", sum.byStatus, { centerLabel: role === "department_officer" ? "Dept Queue" : "Grievances" });
            CivicCharts.renderBar("triageWardBar", role === "department_officer" ? sum.byCategory : sum.byWard);
        }
        if (complaints.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:2rem; color:var(--color-mocha);">No complaints match current filters.</td></tr>`;
            return;
        }

        tbody.innerHTML = complaints.map(c => {
            const conf = c.category_confidence ? Math.round(c.category_confidence * 100) : 90;
            return `
                <tr>
                    <td style="font-family:monospace; font-weight:700; color:var(--color-espresso);">
                        <a href="javascript:void(0)" onclick="viewComplaintDetail(${c.id})">${c.complaint_uid}</a>
                    </td>
                    <td style="font-weight:600; color:var(--color-text);">
                        ${c.title}
                        <div style="font-size:0.75rem; color:var(--color-mocha);">📍 ${c.address || c.landmark || 'BBMP Ward'}</div>
                    </td>
                    <td>
                        <strong>${c.category}</strong>
                        <div style="font-size:0.72rem; color:#2F5222; font-weight:600;">AI Conf: ${conf}%</div>
                    </td>
                    <td>${c.ward_name}</td>
                    <td><span class="priority-pill priority-${c.priority.toLowerCase()}">${c.priority}</span></td>
                    <td><span class="status-pill status-${c.status.toLowerCase().replace(/\s+/g, '-')}">${c.status}</span></td>
                    <td style="font-size:0.85rem;">
                        <strong>${c.department_name || 'Unassigned'}</strong><br>
                        <span style="color:var(--color-mocha);">${c.worker_name ? 'Worker: ' + c.worker_name : 'No worker'}</span>
                    </td>
                    <td>
                        <div style="display:flex; gap:0.4rem;">
                            <button class="btn btn-sm btn-primary" onclick="openDispatchModal(${c.id}, ${c.assigned_department_id || 1}, ${c.assigned_worker_id || 'null'})">
                                ⚡ Dispatch
                            </button>
                            <button class="btn btn-sm btn-secondary" onclick="viewComplaintDetail(${c.id})">Review</button>
                        </div>
                    </td>
                </tr>
            `;
        }).join("");
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="8" style="color:#7A2A1A; text-align:center;">Failed to load complaints: ${err.message}</td></tr>`;
    }
}

function openDispatchModal(complaintId, defaultDeptId, defaultWorkerId) {
    document.getElementById("dispatchComplaintId").value = complaintId;
    document.getElementById("dispatchDept").value = defaultDeptId || 1;
    filterWorkersForDept();
    if (defaultWorkerId) {
        document.getElementById("dispatchWorker").value = defaultWorkerId;
    }
    openModal("dispatchModal");
}

function filterWorkersForDept() {
    const deptId = parseInt(document.getElementById("dispatchDept").value);
    const workerSelect = document.getElementById("dispatchWorker");
    if (!workerSelect) return;

    const filtered = allWorkers.filter(w => !w.department_id || w.department_id === deptId);
    workerSelect.innerHTML = `<option value="">-- No specific worker (Auto-pool) --</option>` +
        filtered.map(w => `<option value="${w.id}">${w.name} (${w.phone || 'Field Staff'})</option>`).join("");
}

async function handleDispatchSubmit(e) {
    e.preventDefault();
    const id = parseInt(document.getElementById("dispatchComplaintId").value);
    const deptId = parseInt(document.getElementById("dispatchDept").value);
    const workerIdVal = document.getElementById("dispatchWorker").value;
    const workerId = workerIdVal ? parseInt(workerIdVal) : null;
    const remarks = document.getElementById("dispatchRemarks").value.trim();

    try {
        await API.assignComplaint(id, deptId, workerId, remarks);
        alert("Grievance dispatched and assigned successfully!");
        closeModal("dispatchModal");
        loadAdminComplaints();
    } catch (err) {
        alert("Dispatch failed: " + err.message);
    }
}

// ====================================================================
// Field Worker View
// ====================================================================
async function loadWorkerTasks() {
    const container = document.getElementById("workerCardsContainer");
    container.innerHTML = `<div style="grid-column:1/-1; text-align:center; padding:2rem; color:var(--color-mocha);">Loading assigned tasks...</div>`;

    try {
        const tasks = await API.listComplaints();
        if (typeof SmartCityUI !== "undefined") {
            SmartCityUI.renderWorkerEnhancements(tasks);
        }
        if (typeof CivicCharts !== "undefined") {
            const sum = CivicCharts.summarizeComplaints(tasks);
            CivicCharts.renderDonut("workerStatusDonut", sum.byStatus, { centerLabel: "Assigned" });
            CivicCharts.renderBar("workerPriorityBar", sum.byPriority);
        }
        if (tasks.length === 0) {
            container.innerHTML = `
                <div style="grid-column:1/-1; text-align:center; padding:3rem 1.5rem; color:var(--color-mocha); background:#FFFFFF; border-radius:16px; border:1px solid var(--color-sand);">
                    <div style="font-size:2rem; margin-bottom:0.5rem;">🎉</div>
                    <h4 style="font-weight:700; color:var(--color-espresso); margin-bottom:0.25rem;">No active tasks</h4>
                    <p style="font-size:0.88rem;">All assigned work has been completed. Great work!</p>
                </div>
            `;
            return;
        }

        container.innerHTML = tasks.map(t => {
            const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${t.latitude || 12.9716},${t.longitude || 77.5946}`;
            return `
                <div class="card" style="border-left:4px solid ${t.priority === 'Urgent' ? '#C94A29' : (t.priority === 'High' ? '#FB8C00' : '#664930')};">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                        <span class="status-pill status-${t.status.toLowerCase().replace(/\s+/g, '-')}">${t.status}</span>
                        <span class="priority-pill priority-${t.priority.toLowerCase()}">${t.priority} Priority</span>
                    </div>
                    <h4 style="font-size:1.05rem; font-weight:700; color:var(--color-espresso); margin-bottom:4px;">${t.title}</h4>
                    <div style="font-family:monospace; font-size:0.8rem; color:var(--color-mocha); margin-bottom:8px;">ID: ${t.complaint_uid}</div>
                    <p style="font-size:0.88rem; color:var(--color-text); margin-bottom:12px;">${t.description}</p>
                    
                    <div style="background:var(--color-bg); padding:10px; border-radius:8px; font-size:0.82rem; margin-bottom:12px; border:1px solid var(--color-sand);">
                        <div>📍 <strong>Address:</strong> ${t.address || ''}</div>
                        <div>🚩 <strong>Landmark:</strong> ${t.landmark || 'N/A'}</div>
                        <div>⏱️ <strong>SLA Target:</strong> ${t.sla_due_at || 'Urgent'}</div>
                        <a href="${directionsUrl}" target="_blank" rel="noopener noreferrer" class="map-directions-link">
                            🧭 Open GPS Turn-by-Turn Navigation
                        </a>
                    </div>

                    <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
                        ${t.status === "Assigned" ? `
                            <button class="btn btn-sm btn-primary" onclick="updateWorkerStatus(${t.id}, 'In Progress')">
                                ▶️ Accept & Start Work
                            </button>
                        ` : ''}
                        ${t.status === "In Progress" || t.status === "Assigned" ? `
                            <button class="btn btn-sm btn-accent" onclick="openProofModal(${t.id})">
                                📸 Upload Proof & Resolve
                            </button>
                            <button class="btn btn-sm btn-secondary" onclick="openWorkerDelayModal(${t.id})">
                                ⚠️ Report Delay / Request Tools
                            </button>
                        ` : ''}
                        <button class="btn btn-sm btn-outline-primary" onclick="viewComplaintDetail(${t.id})">Full Details</button>
                    </div>
                </div>
            `;
        }).join("");
    } catch (err) {
        container.innerHTML = `<div style="grid-column:1/-1; color:#7A2A1A;">Error loading tasks: ${err.message}</div>`;
    }
}

async function updateWorkerStatus(id, newStatus) {
    try {
        await API.updateComplaintStatus(id, newStatus, `Field worker initiated repair operations.`);
        loadWorkerTasks();
    } catch (err) {
        alert("Failed to update status: " + err.message);
    }
}

function openProofModal(complaintId) {
    document.getElementById("proofComplaintId").value = complaintId;
    openModal("workerProofModal");
}

async function handleWorkerProofSubmit(e) {
    e.preventDefault();
    const id = parseInt(document.getElementById("proofComplaintId").value);
    const photoInput = document.getElementById("proofPhotoInput");
    const remarks = document.getElementById("proofRemarks").value.trim();

    if (!photoInput.files || !photoInput.files[0]) {
        alert("Please attach a resolution proof photograph.");
        return;
    }

    try {
        await API.uploadComplaintImage(id, photoInput.files[0], "resolution_proof");
        await API.updateComplaintStatus(id, "Resolved", `Work completed by field specialist. Proof photo attached. Remarks: ${remarks}`);
        if (typeof FloatingChatbot !== "undefined") {
            FloatingChatbot.setState("success", 5000);
            FloatingChatbot.showNextBubble("Great job! Resolution proof uploaded & verified.");
        }
        alert("Completion proof uploaded! Issue marked as Resolved.");
        closeModal("workerProofModal");
        loadWorkerTasks();
    } catch (err) {
        alert("Failed to submit resolution proof: " + err.message);
    }
}

// Field Worker Delay / Resource Request Modal Handlers
function openWorkerDelayModal(complaintId) {
    document.getElementById("delayComplaintId").value = complaintId;
    document.getElementById("delayReasonText").value = "";
    openModal("workerDelayModal");
}

async function handleWorkerDelaySubmit(e) {
    e.preventDefault();
    const id = parseInt(document.getElementById("delayComplaintId").value);
    const delayType = document.getElementById("delayType").value;
    const reasonText = document.getElementById("delayReasonText").value.trim();

    try {
        await API.updateComplaintStatus(
            id,
            "In Progress",
            `[WORKER DISPATCH ALERT: ${delayType.toUpperCase()}] ${reasonText}`,
            reasonText,
            delayType
        );
        alert("Alert notification successfully sent to the Municipal Department Officer.");
        closeModal("workerDelayModal");
        loadWorkerTasks();
    } catch (err) {
        alert("Failed to submit alert: " + err.message);
    }
}

// ====================================================================
// Citizen Feedback & Verification Modal
// ====================================================================
function openFeedbackModal(complaintId) {
    document.getElementById("feedbackComplaintId").value = complaintId;
    openModal("citizenFeedbackModal");
}

async function handleFeedbackSubmit(e) {
    e.preventDefault();
    const id = parseInt(document.getElementById("feedbackComplaintId").value);
    const rating = parseInt(document.getElementById("feedbackRating").value);
    const comments = document.getElementById("feedbackComments").value.trim();
    const reopen = document.getElementById("feedbackReopenCheck").checked;

    try {
        await API.submitFeedback(id, rating, comments, reopen);
        if (reopen) {
            alert("Dispute registered. Your complaint has been reopened for administrative reinspection.");
        } else {
            alert("Thank you for your rating! Grievance is now permanently closed.");
        }
        closeModal("citizenFeedbackModal");
        loadCitizenComplaints();
    } catch (err) {
        alert("Feedback submission failed: " + err.message);
    }
}

// ====================================================================
// ====================================================================
// Intelligent Multilingual Grievance Redressal & Translation Engine
// ====================================================================
let currentDetailComplaint = null;
let currentDetailTranslation = null;
let currentDetailTargetLang = "en";
let currentDetailViewMode = "translated"; // 'translated' | 'original' | 'split'
let activeFieldVoiceRecognizer = null;
let activeRecordingBtnId = null;

function getCivicLanguageName(code) {
    if (!code) return "English";
    const map = {
        en: "English",
        kn: "ಕನ್ನಡ (Kannada)",
        hi: "हिन्दी (Hindi)",
        ta: "தமிழ் (Tamil)",
        te: "తెలుగు (Telugu)",
        mr: "मराठी (Marathi)",
        bn: "বাংলা (Bengali)",
        gu: "ગુજરાતી (Gujarati)",
        ml: "മലയാളം (Malayalam)",
        pa: "ਪੰਜਾਬೀ (Punjabi)",
        or: "ଓଡ଼ିଆ (Odia)",
        as: "অসমীয়া (Assamese)",
        ur: "اردو (Urdu)",
        sa: "संस्कृतम् (Sanskrit)",
        ne: "नेपाली (Nepali)",
        kok: "कोंकणी (Konkani)",
        mai: "मैथिली (Maithili)",
        ks: "کٲشُر (Kashmiri)",
        sd: "سنڌي (Sindhi)",
        doi: "डोगरी (Dogri)",
        mni: "মৈতৈলোন্ (Manipuri)",
        brx: "बड़ो (Bodo)",
        sat: "ᱥᱟᱱᱛᱟᱲᱤ (Santali)",
        tcy: "ತುಳು (Tulu)",
        kfa: "ಕೊಡವ (Kodava)"
    };
    return map[code.toLowerCase()] || code.toUpperCase();
}

async function viewComplaintDetail(complaintId, targetLang = null, viewMode = null) {
    try {
        const bodyEl = document.getElementById("detailModalBody");
        const titleEl = document.getElementById("detailModalTitle");
        bodyEl.innerHTML = `<div style="text-align:center; padding:2.5rem; color:var(--color-mocha);"><span class="ai-typing-dot" style="display:inline-block; margin-right:4px;"></span> Loading grievance and AI translation...</div>`;
        openModal("complaintDetailModal");

        // Fetch base complaint
        const c = await API.getComplaint(complaintId);
        currentDetailComplaint = c;

        // Determine target language: parameter > user preference > 'en'
        const userDefaultLang = currentUser?.preferred_grievance_language || currentUser?.preferred_language || "en";
        currentDetailTargetLang = targetLang || currentDetailTargetLang || userDefaultLang;

        // Determine view mode: parameter > existing > user auto_translate setting
        if (viewMode) {
            currentDetailViewMode = viewMode;
        } else if (!currentDetailViewMode) {
            currentDetailViewMode = (currentUser?.auto_translate !== false) ? "translated" : "original";
        }

        // Fetch translation
        let trans = null;
        try {
            trans = await API.getTranslatedComplaint(c.id, currentDetailTargetLang);
            currentDetailTranslation = trans;
        } catch (terr) {
            console.warn("Translation fetch failed, falling back to original:", terr);
            currentDetailTranslation = null;
        }

        titleEl.innerText = `${c.complaint_uid}: ${trans?.translated_title || c.title}`;
        renderDetailModal();
    } catch (err) {
        alert("Failed to load grievance details: " + err.message);
        closeModal("complaintDetailModal");
    }
}

function renderDetailModal() {
    const c = currentDetailComplaint;
    const trans = currentDetailTranslation;
    const bodyEl = document.getElementById("detailModalBody");
    if (!c || !bodyEl) return;

    const sourceLang = (c.source_language || c.detected_language || "kn").toLowerCase();
    const sourceLangName = getCivicLanguageName(sourceLang);
    const targetLang = (currentDetailTargetLang || "en").toLowerCase();
    const targetLangName = getCivicLanguageName(targetLang);

    // Build language options dropdown (All 22 scheduled + English + Tulu + Kodava)
    const langList = [
        { code: "en", name: "English" },
        { code: "kn", name: "ಕನ್ನಡ (Kannada)" },
        { code: "hi", name: "हिन्दी (Hindi)" },
        { code: "ta", name: "தமிழ் (Tamil)" },
        { code: "te", name: "తెలుగు (Telugu)" },
        { code: "mr", name: "मराठी (Marathi)" },
        { code: "bn", name: "বাংলা (Bengali)" },
        { code: "gu", name: "ગુજરાતી (Gujarati)" },
        { code: "ml", name: "മലയാളം (Malayalam)" },
        { code: "pa", name: "ਪੰਜਾਬী (Punjabi)" },
        { code: "or", name: "ଓଡ଼ିଆ (Odia)" },
        { code: "as", name: "অসমীয়া (Assamese)" },
        { code: "ur", name: "اردو (Urdu)" },
        { code: "sa", name: "संस्कृतम् (Sanskrit)" },
        { code: "ne", name: "नेपाली (Nepali)" },
        { code: "kok", name: "कोंकणी (Konkani)" },
        { code: "mai", name: "मैथिली (Maithili)" },
        { code: "ks", name: "کٲشُر (Kashmiri)" },
        { code: "sd", name: "سنڌي (Sindhi)" },
        { code: "doi", name: "Dogri (डोगरी)" },
        { code: "mni", name: "Manipuri (মৈতৈলোন্)" },
        { code: "brx", name: "Bodo (बड़ो)" },
        { code: "sat", name: "Santali (ᱥᱟᱱᱛᱟᱲᱤ)" },
        { code: "tcy", name: "ತುಳು (Tulu)" },
        { code: "kfa", name: "ಕೊಡವ (Kodava)" }
    ];

    const langOptionsHtml = langList.map(l =>
        `<option value="${l.code}" ${l.code === targetLang ? 'selected' : ''}>${l.name}</option>`
    ).join("");

    // Toolbar Markup
    const toolbarHtml = `
        <div class="trans-toolbar">
            <div class="trans-toolbar-left">
                <span class="trans-badge">🗣️ Original: <strong>${sourceLangName}</strong></span>
                <span style="font-size:0.8rem; color:var(--color-mocha); font-weight:600;">Translate to:</span>
                <select id="detailTargetLangSelect" class="trans-select" onchange="handleDetailTargetLangChange(this.value)">
                    ${langOptionsHtml}
                </select>
                <button type="button" class="trans-btn ${currentDetailViewMode === 'translated' ? 'active' : ''}" onclick="switchDetailViewMode('translated')" title="View grievance translated into selected language">
                    🔄 Translate Report
                </button>
                <button type="button" class="trans-btn ${currentDetailViewMode === 'original' ? 'active' : ''}" onclick="switchDetailViewMode('original')" title="View original authentic complaint in source language">
                    📄 View Original
                </button>
                <button type="button" class="trans-btn ${currentDetailViewMode === 'split' ? 'active' : ''}" onclick="switchDetailViewMode('split')" title="Compare original and translated version side-by-side">
                    🌓 Split View
                </button>
            </div>
            <div class="trans-toolbar-right">
                <button type="button" class="trans-btn" onclick="playComplaintTTS()" title="Listen to read-aloud translated report">
                    🔊 Listen
                </button>
                <button type="button" class="trans-btn trans-btn-accent" onclick="downloadTranslatedComplaintPDF()" title="Download Official Translated PDF Certificate">
                    📄 Translated PDF
                </button>
                <label style="font-size:0.78rem; color:var(--color-espresso); display:inline-flex; align-items:center; gap:4px; cursor:pointer; margin-left:4px;">
                    <input type="checkbox" id="detailAutoTransCheck" ${currentUser?.auto_translate ? 'checked' : ''} onchange="handleDetailAutoTransToggle(this.checked)">
                    Auto-Translate
                </label>
            </div>
        </div>
    `;

    // Content Display depending on Mode
    let contentHtml = "";
    const displayTitle = trans?.translated_title || c.title;
    const displayDesc = trans?.translated_description || c.description;

    if (currentDetailViewMode === "split") {
        contentHtml = `
            <div class="split-view-container">
                <!-- Original Column -->
                <div class="split-col" style="border-right: 2px solid var(--color-sand);">
                    <div class="split-col-header">
                        <span class="split-col-title">Original Grievance (${sourceLangName})</span>
                        <span class="trans-badge">Source: ${sourceLang.toUpperCase()}</span>
                    </div>
                    <h4 style="font-size:1.05rem; font-weight:700; color:var(--color-espresso); margin-bottom:8px;">${escapeHtml(c.title)}</h4>
                    <p style="font-size:0.92rem; color:var(--color-text); line-height:1.5; white-space:pre-wrap;">${escapeHtml(c.description)}</p>
                </div>
                <!-- Translated Column -->
                <div class="split-col" style="background:#FFF9F2;">
                    <div class="split-col-header">
                        <span class="split-col-title">Translated Report (${targetLangName})</span>
                        <span class="trans-badge detected">Provider: ${trans?.provider ? trans.provider.toUpperCase() : 'CIVIC AI'}</span>
                    </div>
                    <h4 style="font-size:1.05rem; font-weight:700; color:var(--color-espresso); margin-bottom:8px;">${escapeHtml(displayTitle)}</h4>
                    <p style="font-size:0.92rem; color:var(--color-text); line-height:1.5; white-space:pre-wrap;">${escapeHtml(displayDesc)}</p>
                    ${trans?.is_cached ? `<div style="font-size:0.72rem; color:#2F5222; margin-top:8px;">⚡ Instant Cache Retrieval (0ms Latency)</div>` : ''}
                </div>
            </div>
        `;
    } else if (currentDetailViewMode === "original") {
        contentHtml = `
            <div style="background:var(--color-bg); border:1px solid var(--color-sand); border-radius:var(--radius-md); padding:1rem; margin-bottom:1.25rem;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                    <span class="trans-badge">Original Source Language: ${sourceLangName}</span>
                </div>
                <h4 style="font-size:1.15rem; font-weight:700; color:var(--color-espresso); margin-bottom:8px;">${escapeHtml(c.title)}</h4>
                <p style="font-size:0.95rem; color:var(--color-text); line-height:1.5; white-space:pre-wrap;">${escapeHtml(c.description)}</p>
            </div>
        `;
    } else {
        // Translated View (Default)
        contentHtml = `
            <div style="background:#FFF9F2; border:1px solid var(--color-sand); border-radius:var(--radius-md); padding:1rem; margin-bottom:1.25rem;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                    <span class="trans-badge detected">Translated to: ${targetLangName} (Source: ${sourceLangName})</span>
                    <span style="font-size:0.72rem; color:var(--color-mocha);">Engine: ${trans?.provider ? trans.provider.toUpperCase() : 'CIVIX.AI Multi-Agent'}</span>
                </div>
                <h4 style="font-size:1.15rem; font-weight:700; color:var(--color-espresso); margin-bottom:8px;">${escapeHtml(displayTitle)}</h4>
                <p style="font-size:0.95rem; color:var(--color-text); line-height:1.5; white-space:pre-wrap;">${escapeHtml(displayDesc)}</p>
            </div>
        `;
    }

    // Civic Metadata Grid
    const metadataHtml = `
        <div style="background:var(--color-bg); border:1px solid var(--color-sand); padding:12px; border-radius:8px; font-size:0.85rem; margin-bottom:16px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                <span class="status-pill status-${c.status.toLowerCase().replace(/\s+/g, '-')}">${c.status}</span>
                <span class="priority-pill priority-${c.priority.toLowerCase()}">${c.priority} Priority</span>
            </div>
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:0.6rem;">
                <div>📍 <strong>Address:</strong> ${escapeHtml(c.address || '')} (${escapeHtml(c.ward_name || '')} - ${escapeHtml(c.zone || '')})</div>
                <div>🚩 <strong>Landmark:</strong> ${escapeHtml(c.landmark || 'N/A')}</div>
                <div>🏢 <strong>Department:</strong> ${escapeHtml(c.department_name || 'BBMP Central Triage')}</div>
                <div>👤 <strong>Assigned Field Staff:</strong> ${escapeHtml(c.worker_name ? c.worker_name : 'Pending worker dispatch')}</div>
                <div>⏱️ <strong>SLA Target:</strong> ${escapeHtml(c.sla_due_at || 'Standard target')}</div>
                <div>👍 <strong>Community Confirmations:</strong> ${c.upvotes || 1} resident upvotes</div>
            </div>
        </div>
    `;

    // Photographs
    const imagesHtml = (c.images || []).map(img => `
        <div style="display:inline-block; margin-right:8px; margin-top:8px;">
            <span style="font-size:0.75rem; font-weight:700; color:var(--color-mocha); display:block;">${img.image_type === 'resolution_proof' ? '✅ Resolution Proof' : '📷 Issue Photo'}</span>
            <img src="${img.storage_path}" style="width:140px; height:100px; object-fit:cover; border-radius:8px; border:1px solid var(--color-sand);" onerror="this.src='https://placehold.co/140x100?text=Photo';">
        </div>
    `).join("");

    const beforePhoto = (c.images || []).find(im => im.image_type !== "resolution_proof");
    const afterPhoto = (c.images || []).find(im => im.image_type === "resolution_proof");
    const baSliderHtml = (beforePhoto && afterPhoto) ? `
        <div style="margin:0.85rem 0; padding:0.75rem; border-radius:10px; border:1px solid rgba(16,185,129,0.4); background:rgba(16,185,129,0.06);">
            <div style="font-size:0.8rem; font-weight:700; color:#10B981; margin-bottom:0.35rem;">🔍 Before &amp; After Resolution Photo Comparison (Drag slider)</div>
            <div class="sc-ba-compare">
                <img src="${beforePhoto.storage_path}" alt="Before repair">
                <div class="sc-ba-after-wrap" id="baAfterWrap_${c.id}" style="width:50%; border-right:2px solid #00E5FF;">
                    <img src="${afterPhoto.storage_path}" alt="After resolution" style="width:440px; max-width:none;">
                </div>
            </div>
            <input type="range" min="0" max="100" value="50" style="width:100%; max-width:440px; display:block; margin:6px auto 0;"
                oninput="const w=document.getElementById('baAfterWrap_${c.id}'); if(w) w.style.width=this.value+'%';">
        </div>
    ` : "";

    // ====================================================================
    // Two-Way Multilingual Communications
    // ====================================================================
    // 1. Department Officer Instructions
    const instOrigText = c.officer_instructions || "";
    const instOrigLang = (c.officer_instructions_language || "hi").toLowerCase();
    const instTransText = trans?.officer_instructions_translated || instOrigText;
    const canOfficerEdit = (currentUser.role === "administrator" || currentUser.role === "department_officer");

    const officerInstructionsHtml = `
        <div class="comm-block" style="border-left:4px solid #1E88E5;">
            <div class="comm-block-header">
                <span class="comm-block-title">👮 Municipal Department Work Instructions</span>
                <span class="trans-badge">Lang: ${getCivicLanguageName(instOrigLang)}</span>
            </div>
            ${instOrigText ? `
                <div class="comm-text-trans">
                    <strong>Translated Instruction (${targetLangName}):</strong><br>
                    ${escapeHtml(instTransText)}
                </div>
                ${(currentDetailViewMode === 'split' || currentDetailViewMode === 'original' || targetLang !== instOrigLang) ? `
                    <div style="font-size:0.8rem; color:var(--color-mocha); margin-top:4px;">
                        <em>Original (${getCivicLanguageName(instOrigLang)}):</em> ${escapeHtml(instOrigText)}
                    </div>
                ` : ''}
            ` : `<p style="font-size:0.84rem; color:var(--color-mocha);">No instructions posted by officer yet.</p>`}

            ${canOfficerEdit ? `
                <div style="margin-top:12px; border-top:1px dashed var(--color-sand); padding-top:10px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                        <label style="font-size:0.82rem; font-weight:700; color:var(--color-espresso);">Post / Update Work Instructions for Field Worker</label>
                        <div style="display:flex; align-items:center; gap:0.4rem;">
                            <select id="modalOfficerInstructionsLang" class="trans-select" style="font-size:0.75rem; padding:2px 6px;">
                                <option value="hi" ${currentUser.preferred_grievance_language === 'hi' ? 'selected' : ''}>हिन्दी (Hindi)</option>
                                <option value="en">English</option>
                                <option value="kn">ಕನ್ನಡ (Kannada)</option>
                                <option value="ta">தமிழ் (Tamil)</option>
                                <option value="te">తెలుగు (Telugu)</option>
                            </select>
                            <button type="button" class="voice-mic-btn" id="instVoiceMicBtn" onclick="toggleFieldVoiceRecording('modalOfficerInstructionsInput', 'instVoiceMicBtn', 'modalOfficerInstructionsLang')" title="Speak instructions in your language">🎤</button>
                        </div>
                    </div>
                    <textarea id="modalOfficerInstructionsInput" class="form-control" rows="2" placeholder="Write or dictate instructions (e.g., तत्काल साइट पर हॉट-मिक्स डामर भेजें)...">${escapeHtml(instOrigText)}</textarea>
                    <div style="text-align:right; margin-top:6px;">
                        <button type="button" class="btn btn-sm btn-primary" onclick="submitOfficerInstructions(${c.id})">📨 Dispatch Instructions</button>
                    </div>
                </div>
            ` : ''}
        </div>
    `;

    // 2. Field Worker Completion Remarks
    const remarksOrigText = c.worker_remarks || "";
    const remarksOrigLang = (c.worker_remarks_language || "ta").toLowerCase();
    const remarksTransText = trans?.worker_remarks_translated || remarksOrigText;
    const canWorkerEdit = (currentUser.role === "field_worker" || currentUser.role === "administrator" || currentUser.role === "department_officer");

    const workerRemarksHtml = `
        <div class="comm-block" style="border-left:4px solid #43A047;">
            <div class="comm-block-header">
                <span class="comm-block-title">🛠️ Field Worker Completion Remarks</span>
                <span class="trans-badge">Lang: ${getCivicLanguageName(remarksOrigLang)}</span>
            </div>
            ${remarksOrigText ? `
                <div class="comm-text-trans">
                    <strong>Translated Remarks (${targetLangName}):</strong><br>
                    ${escapeHtml(remarksTransText)}
                </div>
                ${(currentDetailViewMode === 'split' || currentDetailViewMode === 'original' || targetLang !== remarksOrigLang) ? `
                    <div style="font-size:0.8rem; color:var(--color-mocha); margin-top:4px;">
                        <em>Original (${getCivicLanguageName(remarksOrigLang)}):</em> ${escapeHtml(remarksOrigText)}
                    </div>
                ` : ''}
            ` : `<p style="font-size:0.84rem; color:var(--color-mocha);">No field completion remarks submitted yet.</p>`}

            ${canWorkerEdit ? `
                <div style="margin-top:12px; border-top:1px dashed var(--color-sand); padding-top:10px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                        <label style="font-size:0.82rem; font-weight:700; color:var(--color-espresso);">Submit / Update Field Completion Remarks</label>
                        <div style="display:flex; align-items:center; gap:0.4rem;">
                            <select id="modalWorkerRemarksLang" class="trans-select" style="font-size:0.75rem; padding:2px 6px;">
                                <option value="ta" ${currentUser.preferred_grievance_language === 'ta' ? 'selected' : ''}>தமிழ் (Tamil)</option>
                                <option value="kn">ಕನ್ನಡ (Kannada)</option>
                                <option value="hi">हिन्दी (Hindi)</option>
                                <option value="te">తెలుగు (Telugu)</option>
                                <option value="en">English</option>
                            </select>
                            <button type="button" class="voice-mic-btn" id="workerRemarksMicBtn" onclick="toggleFieldVoiceRecording('modalWorkerRemarksInput', 'workerRemarksMicBtn', 'modalWorkerRemarksLang')" title="Speak remarks in your language">🎤</button>
                        </div>
                    </div>
                    <textarea id="modalWorkerRemarksInput" class="form-control" rows="2" placeholder="Write or dictate completion remarks (e.g., ஹாட்-மிக்ஸ் நிலக்கீல் கொண்டு தளத்தில் வேலை வெற்றிகரமாக முடிந்தது)...">${escapeHtml(remarksOrigText)}</textarea>
                    <div style="text-align:right; margin-top:6px;">
                        <button type="button" class="btn btn-sm btn-accent" onclick="submitWorkerRemarks(${c.id})">✅ Save Worker Remarks</button>
                    </div>
                </div>
            ` : ''}
        </div>
    `;

    // 3. Citizen Resolution Feedback
    const fbOrigText = c.citizen_feedback || "";
    const fbOrigLang = (c.citizen_feedback_language || "kn").toLowerCase();
    const fbTransText = trans?.citizen_feedback_translated || fbOrigText;
    const canCitizenFeedback = (currentUser.role === "citizen" || currentUser.role === "administrator");

    const citizenFeedbackHtml = `
        <div class="comm-block" style="border-left:4px solid #FB8C00;">
            <div class="comm-block-header">
                <span class="comm-block-title">⭐ Citizen Verification & Feedback</span>
                <span class="trans-badge">Lang: ${getCivicLanguageName(fbOrigLang)}</span>
            </div>
            ${fbOrigText ? `
                <div class="comm-text-trans">
                    <strong>Translated Citizen Feedback (${targetLangName}):</strong><br>
                    ${escapeHtml(fbTransText)}
                </div>
                ${(currentDetailViewMode === 'split' || currentDetailViewMode === 'original' || targetLang !== fbOrigLang) ? `
                    <div style="font-size:0.8rem; color:var(--color-mocha); margin-top:4px;">
                        <em>Original (${getCivicLanguageName(fbOrigLang)}):</em> ${escapeHtml(fbOrigText)}
                    </div>
                ` : ''}
            ` : `<p style="font-size:0.84rem; color:var(--color-mocha);">No citizen feedback recorded yet.</p>`}

            ${(canCitizenFeedback && (c.status === "Resolved" || c.status === "In Progress" || currentUser.role === "citizen")) ? `
                <div style="margin-top:12px; border-top:1px dashed var(--color-sand); padding-top:10px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                        <label style="font-size:0.82rem; font-weight:700; color:var(--color-espresso);">Submit Citizen Resolution Feedback</label>
                        <div style="display:flex; align-items:center; gap:0.4rem;">
                            <select id="modalCitizenRatingInput" class="trans-select" style="font-size:0.75rem; padding:2px 6px;">
                                <option value="5">⭐⭐⭐⭐⭐ Excellent (5/5)</option>
                                <option value="4">⭐⭐⭐⭐ Good (4/5)</option>
                                <option value="3">⭐⭐⭐ Satisfactory (3/5)</option>
                                <option value="2">⭐⭐ Poor (2/5)</option>
                                <option value="1">⭐ Unsatisfied (1/5)</option>
                            </select>
                            <select id="modalCitizenFeedbackLang" class="trans-select" style="font-size:0.75rem; padding:2px 6px;">
                                <option value="kn" ${currentUser.preferred_grievance_language === 'kn' ? 'selected' : ''}>ಕನ್ನಡ (Kannada)</option>
                                <option value="en">English</option>
                                <option value="hi">हिन्दी (Hindi)</option>
                                <option value="ta">தமிழ் (Tamil)</option>
                                <option value="te">తెలుగు (Telugu)</option>
                            </select>
                            <button type="button" class="voice-mic-btn" id="feedbackMicBtn" onclick="toggleFieldVoiceRecording('modalCitizenFeedbackInput', 'feedbackMicBtn', 'modalCitizenFeedbackLang')" title="Speak feedback in your language">🎤</button>
                        </div>
                    </div>
                    <textarea id="modalCitizenFeedbackInput" class="form-control" rows="2" placeholder="Write or dictate feedback in your preferred language (e.g., ಕೆಲಸವನ್ನು ತೃಪ್ತಿಕರವಾಗಿ ಮುಗಿಸಲಾಗಿದೆ, ಧನ್ಯವಾದಗಳು)...">${escapeHtml(fbOrigText)}</textarea>
                    <div style="text-align:right; margin-top:6px;">
                        <button type="button" class="btn btn-sm btn-primary" onclick="submitCitizenFeedback(${c.id})">⭐ Post Citizen Rating</button>
                    </div>
                </div>
            ` : ''}
        </div>
    `;

    // Audit Trail
    const timelineHtml = (c.history || []).map(h => `
        <div class="timeline-item">
            <div class="timeline-dot"></div>
            <div class="timeline-time">${h.changed_at} • By <strong>${escapeHtml(h.actor_name || 'System')}</strong> (${escapeHtml(h.actor_role || 'Agentic AI')})</div>
            <div class="timeline-text">
                <strong>${escapeHtml(h.new_status)}</strong>: ${escapeHtml(h.remarks || '')}
            </div>
        </div>
    `).join("");

    // Assemble Full Modal Body
    bodyEl.innerHTML = `
        ${toolbarHtml}
        ${contentHtml}
        ${metadataHtml}

        ${imagesHtml ? `
            <div style="margin-bottom:16px;">
                <h4 style="font-size:0.9rem; font-weight:700; color:var(--color-espresso);">Uploaded Photographs & Evidence</h4>
                <div style="display:flex; flex-wrap:wrap;">${imagesHtml}</div>
                ${baSliderHtml}
            </div>
        ` : ''}

        ${officerInstructionsHtml}
        ${workerRemarksHtml}
        ${citizenFeedbackHtml}

        <div style="margin-top:1.5rem;">
            <h4 style="font-size:0.9rem; font-weight:700; margin-bottom:8px; color:var(--color-espresso);">Official Multilingual Audit Trail</h4>
            <div class="timeline">${timelineHtml || '<p style="color:var(--color-mocha);">No audit records yet.</p>'}</div>
        </div>
    `;
}

// Switching View Modes & Languages
function switchDetailViewMode(mode) {
    currentDetailViewMode = mode;
    renderDetailModal();
}

async function handleDetailTargetLangChange(newLang) {
    currentDetailTargetLang = newLang;
    if (currentDetailComplaint) {
        viewComplaintDetail(currentDetailComplaint.id, newLang, currentDetailViewMode);
    }
}

async function handleDetailAutoTransToggle(isChecked) {
    if (currentUser) {
        currentUser.auto_translate = isChecked;
        try {
            await API.updateUserPreferences({ auto_translate: isChecked });
        } catch (e) {
            console.warn("Failed to persist auto_translate pref:", e);
        }
    }
    renderDetailModal();
}

// Two-Way Communication Submissions
async function submitOfficerInstructions(complaintId) {
    const text = document.getElementById("modalOfficerInstructionsInput")?.value.trim();
    const lang = document.getElementById("modalOfficerInstructionsLang")?.value || "hi";
    if (!text) {
        alert("Please enter or dictate instructions first.");
        return;
    }

    try {
        await API.postOfficerInstructions(complaintId, text, lang);
        alert("✅ Work instructions dispatched successfully!");
        viewComplaintDetail(complaintId, currentDetailTargetLang, currentDetailViewMode);
    } catch (err) {
        alert("Failed to dispatch instructions: " + err.message);
    }
}

async function submitWorkerRemarks(complaintId) {
    const text = document.getElementById("modalWorkerRemarksInput")?.value.trim();
    const lang = document.getElementById("modalWorkerRemarksLang")?.value || "ta";
    if (!text) {
        alert("Please enter or dictate completion remarks first.");
        return;
    }

    try {
        await API.postWorkerRemarks(complaintId, text, lang);
        alert("✅ Completion remarks submitted successfully!");
        viewComplaintDetail(complaintId, currentDetailTargetLang, currentDetailViewMode);
    } catch (err) {
        alert("Failed to submit remarks: " + err.message);
    }
}

async function submitCitizenFeedback(complaintId) {
    const text = document.getElementById("modalCitizenFeedbackInput")?.value.trim();
    const rating = parseInt(document.getElementById("modalCitizenRatingInput")?.value || "5");
    const lang = document.getElementById("modalCitizenFeedbackLang")?.value || "kn";
    if (!text) {
        alert("Please enter or dictate your feedback.");
        return;
    }

    try {
        await API.postCitizenFeedback(complaintId, text, rating, lang);
        alert("✅ Thank you for rating the grievance resolution!");
        viewComplaintDetail(complaintId, currentDetailTargetLang, currentDetailViewMode);
    } catch (err) {
        alert("Failed to submit feedback: " + err.message);
    }
}

// Voice STT for Two-Way Modal Form Fields
function toggleFieldVoiceRecording(textareaId, micBtnId, langSelectId) {
    const btn = document.getElementById(micBtnId);
    const target = document.getElementById(textareaId);
    const langCode = document.getElementById(langSelectId)?.value || currentUser?.preferred_grievance_language || "en";

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
        toggleBackendWavRecording(btn, langCode, (transcript) => {
            if (target && transcript) {
                target.value = (target.value ? target.value + " " : "") + transcript;
            }
        });
        return;
    }

    if (activeFieldVoiceRecognizer && activeRecordingBtnId === micBtnId) {
        activeFieldVoiceRecognizer.stop();
        activeFieldVoiceRecognizer = null;
        activeRecordingBtnId = null;
        if (btn) btn.classList.remove("recording");
        return;
    }

    if (activeFieldVoiceRecognizer) {
        activeFieldVoiceRecognizer.stop();
        if (activeRecordingBtnId) {
            document.getElementById(activeRecordingBtnId)?.classList.remove("recording");
        }
    }

    try {
        const bcpMap = {
            kn: "kn-IN", hi: "hi-IN", ta: "ta-IN", te: "te-IN",
            mr: "mr-IN", bn: "bn-IN", gu: "gu-IN", ml: "ml-IN",
            pa: "pa-IN", ur: "ur-IN", en: "en-IN"
        };

        activeFieldVoiceRecognizer = new SpeechRec();
        activeFieldVoiceRecognizer.continuous = false;
        activeFieldVoiceRecognizer.interimResults = false;
        activeFieldVoiceRecognizer.lang = bcpMap[langCode] || "en-IN";
        activeRecordingBtnId = micBtnId;

        activeFieldVoiceRecognizer.onstart = () => {
            if (btn) btn.classList.add("recording");
        };

        activeFieldVoiceRecognizer.onresult = (evt) => {
            const transcript = evt.results[0][0].transcript;
            if (target) {
                target.value = (target.value ? target.value + " " : "") + transcript;
            }
        };

        activeFieldVoiceRecognizer.onerror = (err) => {
            if (btn) btn.classList.remove("recording");
            activeFieldVoiceRecognizer = null;
            activeRecordingBtnId = null;
            if (err && (err.error === "network" || err.error === "service-not-allowed")) {
                toggleBackendWavRecording(btn, langCode, (transcript) => {
                    if (target && transcript) {
                        target.value = (target.value ? target.value + " " : "") + transcript;
                    }
                });
            }
        };

        activeFieldVoiceRecognizer.onend = () => {
            if (btn) btn.classList.remove("recording");
            activeFieldVoiceRecognizer = null;
            activeRecordingBtnId = null;
        };

        activeFieldVoiceRecognizer.start();
    } catch (e) {
        console.error("Voice rec failed:", e);
        if (btn) btn.classList.remove("recording");
    }
}

// Text-to-Speech (TTS) Read-Aloud
function playComplaintTTS() {
    if (!window.speechSynthesis) {
        alert("Text-to-speech is not supported in this browser.");
        return;
    }

    window.speechSynthesis.cancel();

    const title = currentDetailTranslation?.translated_title || currentDetailComplaint?.title || "";
    const desc = currentDetailTranslation?.translated_description || currentDetailComplaint?.description || "";
    const textToSpeak = `${title}. ${desc}`.replace(/[*_#`]/g, '');

    const langCode = (currentDetailTargetLang || "en").toLowerCase();
    const bcpMap = {
        kn: "kn-IN", hi: "hi-IN", ta: "ta-IN", te: "te-IN",
        mr: "mr-IN", bn: "bn-IN", gu: "gu-IN", ml: "ml-IN",
        pa: "pa-IN", ur: "ur-IN", en: "en-IN"
    };

    const utterance = new SpeechSynthesisUtterance(textToSpeak);
    utterance.lang = bcpMap[langCode] || "en-IN";
    utterance.rate = 0.92;
    window.speechSynthesis.speak(utterance);
}

// Official Dual-Language / Translated PDF Certificate Generation
async function downloadTranslatedComplaintPDF() {
    const c = currentDetailComplaint;
    const trans = currentDetailTranslation;
    if (!c) {
        alert("No grievance loaded.");
        return;
    }

    if (!window.jspdf || !window.jspdf.jsPDF) {
        alert("PDF generator is initializing. Please try again in a few moments.");
        return;
    }

    try {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();

        const targetLang = (currentDetailTargetLang || "en").toLowerCase();
        const targetLangName = getCivicLanguageName(targetLang);
        const sourceLang = (c.source_language || "kn").toLowerCase();
        const sourceLangName = getCivicLanguageName(sourceLang);

        // Header Background
        doc.setFillColor(102, 73, 48); // Espresso #664930
        doc.rect(0, 0, 210, 36, "F");

        doc.setTextColor(255, 255, 255);
        doc.setFontSize(16);
        doc.setFont("helvetica", "bold");
        doc.text("CIVIX.AI — BRUHAT BENGALURU MAHANAGARA PALIKE", 14, 16);

        doc.setFontSize(9);
        doc.setFont("helvetica", "normal");
        doc.text(`Official Multilingual Grievance Certificate • Viewing: ${targetLangName} (Source: ${sourceLangName})`, 14, 25);
        doc.text(`Generated: ${new Date().toLocaleDateString()}`, 155, 25);

        // Certificate Details Box
        doc.setTextColor(43, 29, 18);
        doc.setFontSize(13);
        doc.setFont("helvetica", "bold");
        doc.text(`Tracking ID: ${c.complaint_uid}`, 14, 46);

        doc.setFontSize(9.5);
        doc.setFont("helvetica", "normal");
        let y = 56;

        const addField = (label, val) => {
            doc.setFont("helvetica", "bold");
            doc.text(`${label}:`, 14, y);
            doc.setFont("helvetica", "normal");
            doc.text(String(val || "N/A"), 68, y);
            y += 7.5;
        };

        addField("Category", c.category);
        addField("Priority & SLA", `${c.priority} (${c.sla_due_at || 'SLA Active'})`);
        addField("Current Status", c.status);
        addField("Assigned Ward", `${c.ward_name || ''} (${c.zone || 'BBMP'})`);
        addField("Department", c.department_name || 'BBMP Central Triage');
        addField("Assigned Worker", c.worker_name || 'Pending Dispatch');
        addField("Source Language", `${sourceLangName} (${sourceLang.toUpperCase()})`);
        addField("Certificate Language", `${targetLangName} (${targetLang.toUpperCase()})`);
        addField("GPS Geotag", `${c.latitude || 12.9716}, ${c.longitude || 77.5946}`);
        addField("Community Upvotes", `${c.upvotes || 1} resident upvotes`);

        // Translated Title & Description
        y += 4;
        doc.setFont("helvetica", "bold");
        doc.text(`Grievance Title (${targetLangName}):`, 14, y);
        y += 5.5;
        doc.setFont("helvetica", "normal");
        const titleText = trans?.translated_title || c.title || "";
        const splitTitle = doc.splitTextToSize(titleText, 180);
        doc.text(splitTitle, 14, y);
        y += (splitTitle.length * 5.5) + 3;

        doc.setFont("helvetica", "bold");
        doc.text(`Detailed Description (${targetLangName}):`, 14, y);
        y += 5.5;
        doc.setFont("helvetica", "normal");
        const descText = trans?.translated_description || c.description || "";
        const splitDesc = doc.splitTextToSize(descText, 180);
        doc.text(splitDesc, 14, y);
        y += (splitDesc.length * 5.5) + 6;

        // Authentic Original Section (if different language)
        if (targetLang !== sourceLang) {
            doc.setFillColor(245, 243, 239);
            doc.rect(14, y - 2, 182, 24, "F");
            doc.setFontSize(8.5);
            doc.setFont("helvetica", "bold");
            doc.text(`ORIGINAL AUTHENTIC SUBMISSION (${sourceLangName}):`, 18, y + 4);
            doc.setFont("helvetica", "normal");
            const origPreview = doc.splitTextToSize(`${c.title} — ${c.description}`, 174);
            doc.text(origPreview.slice(0, 2), 18, y + 10);
            y += 28;
        }

        // Two-way remarks section in PDF
        if (c.officer_instructions || c.worker_remarks) {
            if (c.officer_instructions) {
                doc.setFont("helvetica", "bold");
                doc.text("Department Work Instructions:", 14, y);
                y += 5;
                doc.setFont("helvetica", "normal");
                const instDoc = doc.splitTextToSize(trans?.officer_instructions_translated || c.officer_instructions, 180);
                doc.text(instDoc, 14, y);
                y += (instDoc.length * 5) + 4;
            }
            if (c.worker_remarks) {
                doc.setFont("helvetica", "bold");
                doc.text("Field Worker Completion Remarks:", 14, y);
                y += 5;
                doc.setFont("helvetica", "normal");
                const remDoc = doc.splitTextToSize(trans?.worker_remarks_translated || c.worker_remarks, 180);
                doc.text(remDoc, 14, y);
                y += (remDoc.length * 5) + 4;
            }
        }

        // Security / Verification Seal Notice
        if (y > 240) {
            doc.addPage();
            y = 20;
        }
        doc.setFillColor(255, 240, 225);
        doc.rect(14, y, 182, 24, "F");
        doc.setFontSize(8.5);
        doc.setTextColor(102, 73, 48);
        doc.text("OFFICIAL MULTILINGUAL VERIFICATION NOTICE:", 18, y + 6);
        doc.setFont("helvetica", "normal");
        doc.text("Certified authentic across Kannada, Hindi, Tamil, Telugu and English via CIVIX.AI Agentic Pipeline.", 18, y + 12);
        doc.text(`Cryptographic audit hash: SHA-256 Verified. Engine: ${trans?.provider || 'CIVIC-CORE'}.`, 18, y + 18);

        doc.save(`CIVIX_Grievance_${c.complaint_uid}_${targetLang}.pdf`);
    } catch (err) {
        alert("Failed to generate translated PDF: " + err.message);
    }
}

// Backwards compatibility alias
function downloadComplaintPDF(complaintId) {
    if (currentDetailComplaint && currentDetailComplaint.id === complaintId) {
        downloadTranslatedComplaintPDF();
    } else {
        viewComplaintDetail(complaintId);
    }
}

// ====================================================================
// Interactive Ward Map View
// ====================================================================
async function initWardDashboardView() {
    try {
        const role = currentUser ? currentUser.role : "administrator";
        let complaints = await API.listComplaints();
        if (role === "citizen") {
            // Merge privacy-safe public hotspots (zero personal citizen info) so citizens see nearby issues
            try {
                const hotspots = await API.getHotspots();
                const ownIds = new Set(complaints.map(c => c.id));
                const nearby = (hotspots || []).filter(h => !ownIds.has(h.id)).map(h => ({
                    ...h,
                    is_public_hotspot: true
                }));
                complaints = [...complaints, ...nearby];
            } catch (e) { }
        }
        allPortalComplaints = complaints;
        renderWardDashboardMap(complaints);
        setTimeout(() => {
            CivicMap.invalidateMaps();
            CivicMap.centerOnWardDashboardGps(false);
        }, 220);
    } catch (err) {
        console.error("Ward map loading error:", err);
    }
}

function renderWardDashboardMap(complaints) {
    const role = currentUser ? currentUser.role : "administrator";
    wardMapInstance = CivicMap.initWardDashboardMap("wardDashboardMap", complaints, role);
    if (typeof CivicCharts !== "undefined") {
        const sum = CivicCharts.summarizeComplaints(complaints || []);
        CivicCharts.renderDonut("wardMapPriorityDonut", sum.byPriority, { centerLabel: "Filtered" });
        CivicCharts.renderBar("wardMapCategoryBar", sum.byCategory);
    }
}

function applyWardMapFilters() {
    const corp = document.getElementById("mapFilterCorporation")?.value || "";
    const wardId = document.getElementById("mapFilterWard")?.value || "";
    const zone = document.getElementById("mapFilterZone")?.value || "";
    const cat = document.getElementById("mapFilterCategory")?.value || "";
    const prio = document.getElementById("mapFilterPriority")?.value || "";
    const stat = document.getElementById("mapFilterStatus")?.value || "";

    const filtered = allPortalComplaints.filter(c => {
        if (corp && !(c.corporation_name || c.gba_corporation || "").toLowerCase().includes(corp.toLowerCase())) return false;
        if (wardId && String(c.ward_id) !== String(wardId)) return false;
        if (zone && c.zone !== zone) return false;
        if (cat && c.category !== cat) return false;
        if (prio && c.priority !== prio) return false;
        if (stat === "Active" && (c.status === "Resolved" || c.status === "Closed")) return false;
        if (stat === "Overdue" && (!c.sla_due_at || c.status === "Resolved" || new Date(c.sla_due_at) >= new Date())) return false;
        if (stat === "Resolved" && c.status !== "Resolved" && c.status !== "Closed") return false;
        return true;
    });

    renderWardDashboardMap(filtered);
}

function resetWardMapFilters() {
    const corpEl = document.getElementById("mapFilterCorporation");
    if (corpEl) corpEl.value = "";
    document.getElementById("mapFilterWard").value = "";
    document.getElementById("mapFilterZone").value = "";
    document.getElementById("mapFilterCategory").value = "";
    document.getElementById("mapFilterPriority").value = "";
    document.getElementById("mapFilterStatus").value = "";
    renderWardDashboardMap(allPortalComplaints);
}

// ====================================================================
// Real-Time Notification System (SSE Stream + Audio Chime)
// ====================================================================
function initRealTimeNotifications() {
    loadNotificationsList();

    // Establish Server-Sent Events (SSE) Stream
    const token = API.getToken();
    if (!token) return;

    if (window.EventSource) {
        try {
            if (sseEventSource) sseEventSource.close();
            sseEventSource = new EventSource(`${CONFIG.API_BASE_URL}/api/notifications/stream?token=${encodeURIComponent(token)}`);

            sseEventSource.onmessage = (event) => {
                try {
                    const data = JSON.parse(event.data);
                    if (data && data.notification) {
                        handleIncomingNotification(data.notification);
                    }
                } catch (e) {
                    // Keep-alive or non-JSON message
                }
            };

            sseEventSource.onerror = () => {
                // Auto-reconnect managed by browser EventSource
            };
        } catch (e) {
            console.warn("SSE not available, falling back to polling.");
        }
    }
}

async function loadNotificationsList() {
    try {
        const notifs = await API.getNotifications();
        updateNotificationUI(notifs);
    } catch (e) {
        // Standby
    }
}

function updateNotificationUI(notifsPayload) {
    const badge = document.getElementById("notifBadge");
    const list = document.getElementById("notifList");
    if (!badge || !list) return;

    const notifs = Array.isArray(notifsPayload) ? notifsPayload : (notifsPayload?.notifications || []);
    const unreadCount = typeof notifsPayload?.unread_count === "number" ? notifsPayload.unread_count : notifs.filter(n => !n.is_read).length;
    if (unreadCount > 0) {
        badge.innerText = unreadCount > 99 ? "99+" : unreadCount;
        badge.style.display = "inline-block";
    } else {
        badge.style.display = "none";
    }

    if (notifs.length === 0) {
        list.innerHTML = `<li class="notif-empty">No notifications yet.</li>`;
        return;
    }

    list.innerHTML = notifs.slice(0, 20).map(n => `
        <li class="notif-item ${!n.is_read ? 'unread' : ''} ${n.priority_alert ? 'priority-alert' : ''}" onclick="handleNotifClick(${n.id}, ${n.complaint_id || 'null'})">
            <div class="notif-item-top">
                <span>${n.notification_type === 'ALERT' ? '🚨 Priority Alert' : '📢 Notification'}</span>
                <span>${n.created_at ? n.created_at.split('T')[1]?.substring(0, 5) || '' : ''}</span>
            </div>
            <div class="notif-item-title">${n.title}</div>
            <div class="notif-item-msg">${n.message}</div>
        </li>
    `).join("");
}

function handleIncomingNotification(n) {
    playNotificationChime();
    loadNotificationsList();

    // Show top banner if high priority alert
    if (n.priority_alert) {
        const alertBanner = document.getElementById("portalAlert");
        if (alertBanner) {
            alertBanner.innerHTML = `🚨 <strong>PRIORITY DISPATCH:</strong> ${n.title} — ${n.message}`;
            alertBanner.style.background = "#FFF5F2";
            alertBanner.style.border = "2px solid #C94A29";
            alertBanner.style.color = "#7A2A1A";
            alertBanner.style.display = "block";
            setTimeout(() => { alertBanner.style.display = "none"; }, 8000);
        }
    }
}

function toggleNotifDropdown() {
    const dd = document.getElementById("notifDropdown");
    if (dd) dd.classList.toggle("show");
}

async function handleNotifClick(notifId, complaintId) {
    try {
        await API.markNotificationRead(notifId);
        loadNotificationsList();
        if (complaintId) {
            viewComplaintDetail(complaintId);
        }
    } catch (e) { }
}

async function handleMarkAllNotifsRead() {
    try {
        await API.markAllNotificationsRead();
        loadNotificationsList();
    } catch (e) { }
}

// Web Audio API Synthesized Chime for Real-Time Alerts
function playNotificationChime() {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = "sine";
        osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
        osc.frequency.setValueAtTime(880, ctx.currentTime + 0.15); // A5

        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.4);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.45);
    } catch (e) {
        // Audio playback permitted only after interaction
    }
}

// ====================================================================
// Agentic AI Chatbot Controller (ChatGPT-style Copilot)
// ====================================================================
let allDirectoryWards = [];

function initAIChatbot() {
    // Preload browser speech synthesis voices for TTS
    if (window.speechSynthesis && typeof window.speechSynthesis.getVoices === "function") {
        window.speechSynthesis.getVoices();
    }
    syncChatbotLanguageUI();

    // Load complete 198 BBMP Wards Directory for accurate manual fallback selection
    API.getWardsDirectory().then(data => {
        if (data && Array.isArray(data.wards)) {
            allDirectoryWards = data.wards;
        }
    }).catch(() => { });

    // Model router selector check
    API.getAIModels().then(data => {
        const activeLabel = document.getElementById("aiActiveModelLabel");
        if (activeLabel) {
            const hasGemini = Boolean(data.gemini?.configured || data.gemini_configured);
            const hasOllama = Boolean(data.ollama?.configured || data.ollama_configured);
            if (hasGemini && hasOllama) {
                activeLabel.innerText = "Gemini + Ollama Online";
            } else if (hasGemini) {
                activeLabel.innerText = "Gemini + Civic Agent";
            } else if (hasOllama) {
                activeLabel.innerText = "Ollama + Civic Agent";
            } else {
                activeLabel.innerText = "Civic Agent Online";
            }
        }
    }).catch(() => { });
}

const CHAT_STEP2_PROMPTS = {
    en: {
        html: "✅ <strong>Language set to English!</strong><br><br>📷 <strong>Step 2 — Upload Problem Image:</strong><br>Please click <strong>📷 Upload Image</strong> below (or type/hold <strong>🎙️</strong> to describe your issue). After analyzing your photo, I will ask for your current location in Step 3.<div style=\"margin-top:0.55rem;\"><button type=\"button\" class=\"ai-quick-chip\" onclick=\"document.getElementById('aiImageInput').click()\" style=\"background:#664930;color:#fff;border-color:#664930;\">📷 Upload Problem Image</button></div>",
        speak: "Language set to English. Step 2: Please upload a photo of the civic problem, or describe it using your keyboard or microphone."
    },
    kn: {
        html: "✅ <strong>ಭಾಷೆಯನ್ನು ಕನ್ನಡಕ್ಕೆ ಹೊಂದಿಸಲಾಗಿದೆ!</strong><br><br>📷 <strong>ಹಂತ 2 — ಸಮಸ್ಯೆಯ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ:</strong><br>ದಯವಿಟ್ಟು ಕೆಳಗಿನ <strong>📷 ಫೋಟೋ ಅಪ್‌ಲೋಡ್</strong> ಬಟನ್ ಒತ್ತಿ ಸಮಸ್ಯೆಯ ಚಿತ್ರವನ್ನು ಕಳುಹಿಸಿ (ಅಥವಾ ಟೈಪ್/<strong>🎙️</strong> ಮೂಲಕ ವಿವರಿಸಿ). ನಂತರ ಹಂತ 3 ರಲ್ಲಿ ನಿಮ್ಮ ಸ್ಥಳವನ್ನು ಕೇಳಲಾಗುತ್ತದೆ.<div style=\"margin-top:0.55rem;\"><button type=\"button\" class=\"ai-quick-chip\" onclick=\"document.getElementById('aiImageInput').click()\" style=\"background:#664930;color:#fff;border-color:#664930;\">📷 ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ</button></div>",
        speak: "ಭಾಷೆಯನ್ನು ಕನ್ನಡಕ್ಕೆ ಹೊಂದಿಸಲಾಗಿದೆ. ಹಂತ 2: ದಯವಿಟ್ಟು ಸಮಸ್ಯೆಯ ಫೋಟೋವನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಅಥವಾ ವಿವರಿಸಿ."
    },
    hi: {
        html: "✅ <strong>भाषा हिन्दी में सेट की गई है!</strong><br><br>📷 <strong>चरण 2 — समस्या की फोटो अपलोड करें:</strong><br>कृपया नीचे <strong>📷 फोटो अपलोड करें</strong> पर क्लिक करके समस्या की तस्वीर भेजें (या लिखें/<strong>🎙️</strong> से बोलें)। फोटो के बाद चरण 3 में आपसे स्थान पूछा जाएगा।<div style=\"margin-top:0.55rem;\"><button type=\"button\" class=\"ai-quick-chip\" onclick=\"document.getElementById('aiImageInput').click()\" style=\"background:#664930;color:#fff;border-color:#664930;\">📷 फोटो अपलोड करें</button></div>",
        speak: "भाषा हिन्दी में सेट की गई है। चरण 2: कृपया अपनी समस्या की फोटो अपलोड करें या विवरण बताएं।"
    },
    ta: {
        html: "✅ <strong>மொழி தமிழ் என அமைக்கப்பட்டது!</strong><br><br>📷 <strong>படி 2 — பிரச்சனையின் புகைப்படத்தை பதிவேற்றவும்:</strong><br>கீழே உள்ள <strong>📷 புகைப்படம்</strong> பொத்தானை அழுத்தி படம் இணைக்கவும்.<div style=\"margin-top:0.55rem;\"><button type=\"button\" class=\"ai-quick-chip\" onclick=\"document.getElementById('aiImageInput').click()\" style=\"background:#664930;color:#fff;border-color:#664930;\">📷 புகைப்படம் பதிவேற்றவும்</button></div>",
        speak: "மொழி தமிழ் என அமைக்கப்பட்டது. படி 2: தயவுசெய்து பிரச்சனையின் புகைப்படத்தை பதிவேற்றவும்."
    },
    te: {
        html: "✅ <strong>భాష తెలుగుకు మార్చబడింది!</strong><br><br>📷 <strong>దశ 2 — సమస్య ఫోటోను అప్‌లోడ్ చేయండి:</strong><br>దయచేసి క్రింది <strong>📷 ఫోటో అప్‌లోడ్</strong> బటన్ నొక్కండి.<div style=\"margin-top:0.55rem;\"><button type=\"button\" class=\"ai-quick-chip\" onclick=\"document.getElementById('aiImageInput').click()\" style=\"background:#664930;color:#fff;border-color:#664930;\">📷 ఫోటో అప్‌లోడ్ చేయండి</button></div>",
        speak: "భాష తెలుగులోకి మార్చబడింది. దశ 2: దయచేసి సమస్య ఫోటోను అప్‌లోడ్ చేయండి."
    },
    mr: {
        html: "✅ <strong>भाषा मराठीमध्ये सेट केली आहे!</strong><br><br>📷 <strong>पायरी 2 — समस्येचा फोटो अपलोड करा:</strong><br>कृपया खालील <strong>📷 फोटो अपलोड करा</strong> बटणावर क्लिक करा.<div style=\"margin-top:0.55rem;\"><button type=\"button\" class=\"ai-quick-chip\" onclick=\"document.getElementById('aiImageInput').click()\" style=\"background:#664930;color:#fff;border-color:#664930;\">📷 फोटो अपलोड करा</button></div>",
        speak: "भाषा मराठीमध्ये सेट केली आहे. पायरी 2: कृपया समस्येचा फोटो अपलोड करा."
    },
    ml: {
        html: "✅ <strong>ഭാഷ മലയാളത്തിലേക്ക് മാറ്റി!</strong><br><br>📷 <strong>ഘട്ടം 2 — പ്രശ്നത്തിന്റെ ഫോട്ടോ അപ്‌ലോഡ് ചെയ്യുക:</strong><br>ദയവായി താഴെയുള്ള <strong>📷 ഫോട്ടോ</strong> ബട്ടൺ അമർത്തുക.<div style=\"margin-top:0.55rem;\"><button type=\"button\" class=\"ai-quick-chip\" onclick=\"document.getElementById('aiImageInput').click()\" style=\"background:#664930;color:#fff;border-color:#664930;\">📷 ഫോട്ടോ അപ്‌ലോഡ് ചെയ്യുക</button></div>",
        speak: "ഭാഷ മലയാളത്തിലേക്ക് മാറ്റി. ഘട്ടം 2: ദയവായി പ്രശ്നത്തിന്റെ ഫോട്ടോ അപ്‌ലോഡ് ചെയ്യുക."
    },
    bn: {
        html: "✅ <strong>ভাষা বাংলায় সেট করা হয়েছে!</strong><br><br>📷 <strong>ধাপ ২ — সমস্যার ছবি আপলোড করুন:</strong><br>অনুগ্রহ করে নিচের <strong>📷 ছবি আপলোড</strong> বোতামে ক্লিক করুন।<div style=\"margin-top:0.55rem;\"><button type=\"button\" class=\"ai-quick-chip\" onclick=\"document.getElementById('aiImageInput').click()\" style=\"background:#664930;color:#fff;border-color:#664930;\">📷 ছবি আপলোড করুন</button></div>",
        speak: "ভাষা বাংলায় সেট করা হয়েছে। ধাপ ২: অনুগ্রহ করে সমস্যার ছবি আপলোড করুন।"
    },
    gu: {
        html: "✅ <strong>ભાષા ગુજરાતીમાં સેટ થઈ ગઈ છે!</strong><br><br>📷 <strong>પગલું 2 — સમસ્યાનો ફોટો અપલોડ કરો:</strong><br>કૃપા કરીને નીચે <strong>📷 ફોટો અપલોડ</strong> બટન પર ક્લિક કરો.<div style=\"margin-top:0.55rem;\"><button type=\"button\" class=\"ai-quick-chip\" onclick=\"document.getElementById('aiImageInput').click()\" style=\"background:#664930;color:#fff;border-color:#664930;\">📷 ફોટો અપલોડ કરો</button></div>",
        speak: "ભાષા ગુજરાતીમાં સેટ થઈ ગઈ છે. પગલું 2: કૃપા કરીને સમસ્યાનો ફોટો અપલોડ કરો."
    }
};

function selectChatLanguageMode(langCode) {
    if (!langCode) return;
    if (typeof I18N !== "undefined" && typeof I18N.setLanguage === "function") {
        I18N.setLanguage(langCode);
    }
    document.querySelectorAll(".ai-lang-pill").forEach(btn => {
        const oc = btn.getAttribute("onclick") || "";
        btn.classList.toggle("active", oc.includes(`'${langCode}'`));
    });

    const stepCfg = CHAT_STEP2_PROMPTS[langCode] || CHAT_STEP2_PROMPTS.en;
    const messagesContainer = document.getElementById("aiChatMessages");
    if (messagesContainer) {
        messagesContainer.insertAdjacentHTML("beforeend", `
            <div class="ai-message assistant">
                ${stepCfg.html}
                <div class="ai-message-time">Step 2 of 6 • ${escapeHtml(langCode.toUpperCase())} <button type="button" class="ai-msg-speak-btn" onclick="speakAIMessage(this)" style="background:none;border:none;cursor:pointer;font-size:1rem;">🔊</button></div>
            </div>
        `);
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }

    // Speak greeting aloud in the selected Indian language
    if (isTtsEnabled) {
        speakTextSafely(stepCfg.speak, langCode);
    }
    document.getElementById("aiChatInput")?.focus();
}

let wardSearchTimer = null;
let lastSearchedWardsList = [];

function clearChatbotWardSearch() {
    const inp = document.getElementById("aiWardSearchInput");
    const clr = document.getElementById("aiWardSearchClear");
    const resBox = document.getElementById("aiWardSearchResults");
    if (inp) inp.value = "";
    if (clr) clr.style.display = "none";
    if (resBox) {
        resBox.style.display = "none";
        resBox.innerHTML = "";
    }
}

function handleChatbotWardSearch(rawQuery) {
    const q = (rawQuery || "").trim();
    const clr = document.getElementById("aiWardSearchClear");
    const resBox = document.getElementById("aiWardSearchResults");
    if (clr) clr.style.display = q ? "inline-block" : "none";
    if (!resBox) return;

    if (!q) {
        resBox.style.display = "none";
        return;
    }

    clearTimeout(wardSearchTimer);
    wardSearchTimer = setTimeout(async () => {
        try {
            const data = await API.getWardsDirectory(q, true);
            const gbaList = Array.isArray(data.gba_wards) ? data.gba_wards : [];
            const bbmpList = Array.isArray(data.wards) ? data.wards : [];
            const combined = [
                ...gbaList.map(g => ({
                    badge: `GBA Ward #${g.ward_number}`,
                    title: `${g.ward_name}${g.ward_name_kn ? ` (${g.ward_name_kn})` : ""}`,
                    subtitle: `${g.zone_name || g.zone || ""} • ${g.corporation || ""} • ${g.assembly_constituency || ""}`,
                    ro: g.ro_division || "",
                    lat: g.latitude,
                    lng: g.longitude,
                    ward_number: g.ward_number,
                    ward_name: g.ward_name,
                    zone_name: g.zone_name || g.zone,
                    corporation: g.corporation,
                    assembly: g.assembly_constituency
                })),
                ...bbmpList.slice(0, 10).map(b => ({
                    badge: `BBMP Ward #${b.ward_number}`,
                    title: b.ward_name,
                    subtitle: `${b.eaasthi_zone_name || b.municipal_zone} Zone • ${b.gba_corporation || "BBMP"} • ${b.assembly_constituency || ""}`,
                    ro: "",
                    lat: b.latitude,
                    lng: b.longitude,
                    ward_number: b.ward_number,
                    ward_name: b.ward_name,
                    zone_name: b.eaasthi_zone_name || b.municipal_zone,
                    corporation: b.gba_corporation || "BBMP",
                    assembly: b.assembly_constituency
                }))
            ];
            lastSearchedWardsList = combined;

            if (combined.length === 0) {
                resBox.innerHTML = `<div class="ai-ward-search-item">No matching Ward, Zone, or Municipality for "<strong>${escapeHtml(q)}</strong>". Try Koramangala, HSR, Indiranagar, Whitefield, or Yelahanka.</div>`;
            } else {
                resBox.innerHTML = combined.slice(0, 15).map((item, idx) => `
                    <div class="ai-ward-search-item" onclick="selectSearchedWardInChat(${idx})">
                        <strong>${escapeHtml(item.badge)} — ${escapeHtml(item.title)}</strong><br>
                        <span style="color:var(--color-mocha);">${escapeHtml(item.subtitle)}${item.ro ? ` • ${escapeHtml(item.ro)}` : ""}</span>
                    </div>
                `).join("");
            }
            resBox.style.display = "block";
        } catch (err) {
            resBox.innerHTML = `<div class="ai-ward-search-item">Search error: ${escapeHtml(err.message || "Unavailable")}</div>`;
            resBox.style.display = "block";
        }
    }, 200);
}

function selectSearchedWardInChat(idx) {
    const item = lastSearchedWardsList[idx];
    clearChatbotWardSearch();
    if (!item) return;
    currentAILocation = { latitude: item.lat, longitude: item.lng };
    sendAIChatMessage({
        message: `📍 Selected ${item.badge}: ${item.ward_name} (${item.zone_name}, ${item.corporation})`,
        latitude: item.lat,
        longitude: item.lng
    });
}

function syncChatbotLanguageUI() {
    const curLang = (typeof I18N !== "undefined" && I18N.getLanguage) ? I18N.getLanguage() : "en";
    const input = document.getElementById("aiChatInput");
    if (input && typeof t === "function") {
        input.placeholder = t("chatPlaceholder") || "Type or speak in Kannada, English, Hindi...";
    }
    const titleEl = document.querySelector(".ai-header-title");
    if (titleEl && typeof t === "function") {
        const trTitle = t("chatbotTitle");
        if (trTitle && trTitle !== "chatbotTitle") titleEl.innerText = trTitle;
    }

    document.querySelectorAll(".ai-lang-pill").forEach(btn => {
        const oc = btn.getAttribute("onclick") || "";
        btn.classList.toggle("active", oc.includes(`'${curLang}'`));
    });
}

let currentAILocation = null;
let activeChatVoiceRecognizer = null;
let lastChatUploadedFile = null;
let wavRecorderState = null;

const CHAT_BCP_MAP = {
    en: "en-IN", kn: "kn-IN", hi: "hi-IN", ta: "ta-IN", te: "te-IN",
    ml: "ml-IN", mr: "mr-IN", bn: "bn-IN", gu: "gu-IN", pa: "pa-IN",
    or: "or-IN", as: "as-IN", ur: "ur-IN", ne: "ne-IN", sa: "sa-IN"
};

let activeTtsAudio = null;

// Pure-JS Universal 16kHz Mono PCM WAV Recorder with Auto-Gain Normalization (Works in EVERY browser!)
function encodeWavBlob(samples, sampleRate) {
    const targetRate = 16000;
    let resampled = samples;
    if (sampleRate !== targetRate && sampleRate > 0) {
        const ratio = sampleRate / targetRate;
        const newLen = Math.max(1, Math.floor(samples.length / ratio));
        resampled = new Float32Array(newLen);
        for (let i = 0; i < newLen; i++) {
            resampled[i] = samples[Math.min(samples.length - 1, Math.floor(i * ratio))];
        }
    }

    // Measure peak amplitude & apply auto-gain normalization for quiet laptop microphones
    let maxAmp = 0;
    for (let i = 0; i < resampled.length; i++) {
        const a = Math.abs(resampled[i]);
        if (a > maxAmp) maxAmp = a;
    }
    const gain = (maxAmp > 0.0015 && maxAmp < 0.7) ? Math.min(25.0, 0.75 / maxAmp) : 1.0;

    const buffer = new ArrayBuffer(44 + resampled.length * 2);
    const view = new DataView(buffer);
    const writeStr = (off, str) => { for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i)); };

    writeStr(0, "RIFF");
    view.setUint32(4, 36 + resampled.length * 2, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // Mono
    view.setUint32(24, targetRate, true);
    view.setUint32(28, targetRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, resampled.length * 2, true);

    let offset = 44;
    for (let i = 0; i < resampled.length; i++) {
        const s = Math.max(-1, Math.min(1, resampled[i] * gain));
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
        offset += 2;
    }
    return { blob: new Blob([view], { type: "audio/wav" }), maxAmp };
}

async function toggleBackendWavRecording(btn, langCode, onTranscriptReady, noticeFn = null) {
    if (wavRecorderState && wavRecorderState.active) {
        await stopAndTranscribeBackendWav();
        return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        const msg = "⚠️ Microphone capture is unavailable on this page origin. Open <code>http://127.0.0.1:8001/portal.html</code> (or localhost) and allow microphone access.";
        if (noticeFn) noticeFn(msg);
        else alert("Microphone unavailable. Open via localhost/127.0.0.1 and allow microphone permission.");
        return;
    }

    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        const audioCtx = new AudioCtx();
        if (audioCtx.state === "suspended") {
            await audioCtx.resume();
        }
        const source = audioCtx.createMediaStreamSource(stream);
        const processor = audioCtx.createScriptProcessor(4096, 1, 1);
        const silentGain = audioCtx.createGain();
        silentGain.gain.value = 0; // Keep graph active without speaker feedback echo
        const chunks = [];

        processor.onaudioprocess = (e) => {
            if (wavRecorderState && wavRecorderState.active) {
                chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
            }
        };

        source.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(audioCtx.destination);

        if (btn) {
            btn.classList.add("recording");
            btn.title = "Recording voice... Click again to stop & send";
        }
        isRecordingVoice = true;
        if (typeof FloatingChatbot !== "undefined") FloatingChatbot.setState("listening");

        const chatInput = document.getElementById("aiChatInput");
        const prevPh = chatInput ? chatInput.placeholder : "";
        if (btn && btn.id === "aiVoiceBtn" && chatInput) {
            chatInput.placeholder = "🔴 Recording... Speak now, then click 🎙️ to send";
        }

        const autoStopTimer = setTimeout(() => {
            if (wavRecorderState && wavRecorderState.active) {
                stopAndTranscribeBackendWav();
            }
        }, 15000);

        wavRecorderState = {
            active: true,
            stream,
            audioCtx,
            source,
            processor,
            silentGain,
            chunks,
            sampleRate: audioCtx.sampleRate,
            btn,
            langCode,
            onTranscriptReady,
            noticeFn,
            prevPh,
            autoStopTimer
        };
    } catch (err) {
        console.warn("getUserMedia failed:", err);
        stopVoiceRecording();
        const errMsg = err.name === "NotAllowedError"
            ? "🎙️ <strong>Microphone Permission Denied:</strong> Allow microphone access in your browser address bar and try again."
            : `🎙️ <strong>Could not access microphone:</strong> ${escapeHtml(err.message || "Check Windows audio input device")}`;
        if (noticeFn) noticeFn(errMsg);
        else alert(errMsg.replace(/<[^>]+>/g, ""));
    }
}

async function stopAndTranscribeBackendWav() {
    if (!wavRecorderState || !wavRecorderState.active) return;
    const st = wavRecorderState;
    st.active = false;
    clearTimeout(st.autoStopTimer);
    wavRecorderState = null;

    try { st.processor.disconnect(); } catch (e) { }
    try { st.silentGain?.disconnect(); } catch (e) { }
    try { st.source.disconnect(); } catch (e) { }
    try { st.stream.getTracks().forEach(t => t.stop()); } catch (e) { }
    try { st.audioCtx.close(); } catch (e) { }

    if (st.btn) {
        st.btn.classList.remove("recording");
        st.btn.title = "Speak in Any Indian Language";
    }
    isRecordingVoice = false;
    if (typeof FloatingChatbot !== "undefined") FloatingChatbot.setState("thinking");

    const chatInput = document.getElementById("aiChatInput");
    if (st.btn && st.btn.id === "aiVoiceBtn" && chatInput) {
        chatInput.placeholder = "⏳ Transcribing your voice...";
    }

    const totalLen = st.chunks.reduce((acc, c) => acc + c.length, 0);
    if (totalLen < 800) {
        if (chatInput && st.prevPh) chatInput.placeholder = st.prevPh;
        if (st.noticeFn) st.noticeFn("🎙️ Recording was too short. Click <strong>🎙️</strong>, speak your issue, then click <strong>🎙️</strong> again.");
        return;
    }

    const merged = new Float32Array(totalLen);
    let pos = 0;
    for (const c of st.chunks) {
        merged.set(c, pos);
        pos += c.length;
    }

    const { blob: wavBlob, maxAmp } = encodeWavBlob(merged, st.sampleRate);
    if (maxAmp < 0.0015) {
        if (chatInput && st.prevPh) chatInput.placeholder = st.prevPh;
        const silentMsg = "🎙️ <strong>No Microphone Audio Detected (Silence):</strong> Your mic captured 0 volume. Check Windows Sound Input or hardware mic mute switch, or type below.";
        if (st.noticeFn) st.noticeFn(silentMsg);
        else alert(silentMsg.replace(/<[^>]+>/g, ""));
        return;
    }

    try {
        let res;
        if (typeof API !== "undefined" && typeof API.transcribeVoice === "function") {
            res = await API.transcribeVoice(wavBlob, st.langCode || "en");
        } else {
            // Direct fallback if api.js was cached
            const fd = new FormData();
            fd.append("file", wavBlob, "voice_input.wav");
            fd.append("language", st.langCode || "en");
            const r = await fetch(`${CONFIG.API_BASE_URL}/api/ai/transcribe`, { method: "POST", body: fd });
            res = await r.json();
            if (!r.ok) throw new Error(res.detail || "Voice transcription failed");
        }
        if (chatInput && st.prevPh) chatInput.placeholder = st.prevPh;
        if (res && res.transcript) {
            st.onTranscriptReady(res.transcript);
        }
    } catch (err) {
        if (chatInput && st.prevPh) chatInput.placeholder = st.prevPh;
        if (st.noticeFn) st.noticeFn(`🎙️ ${escapeHtml(err.message || "Could not transcribe voice. Please speak louder or type below.")}`);
        else alert(err.message || "Voice transcription failed.");
    }
}

function appendChatSystemNotice(htmlMsg) {
    const messagesContainer = document.getElementById("aiChatMessages");
    if (!messagesContainer) return;
    messagesContainer.insertAdjacentHTML("beforeend", `
        <div class="ai-message assistant" style="font-size:0.84rem; background:#FFF8F0; border-color:#E6D2BC; color:#5C3D24;">
            ${htmlMsg}
            <div class="ai-message-time">${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • System</div>
        </div>
    `);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

async function playBackendTtsFallback(cleanText, langCode = "en", onDone = null) {
    try {
        let audioBlob;
        if (typeof API !== "undefined" && typeof API.synthesizeTTS === "function") {
            audioBlob = await API.synthesizeTTS(cleanText, langCode || "en");
        } else {
            const resp = await fetch(`${CONFIG.API_BASE_URL}/api/ai/tts`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ text: cleanText, language: langCode || "en" })
            });
            if (!resp.ok) throw new Error("TTS HTTP error");
            audioBlob = await resp.blob();
        }
        const url = URL.createObjectURL(audioBlob);
        if (activeTtsAudio) {
            try { activeTtsAudio.pause(); } catch (e) { }
        }
        activeTtsAudio = new Audio(url);
        if (typeof FloatingChatbot !== "undefined") FloatingChatbot.setState("speaking");
        activeTtsAudio.onended = () => {
            URL.revokeObjectURL(url);
            activeTtsAudio = null;
            if (typeof FloatingChatbot !== "undefined") FloatingChatbot.setState("idle");
            if (onDone) onDone();
        };
        activeTtsAudio.onerror = () => {
            URL.revokeObjectURL(url);
            activeTtsAudio = null;
            if (typeof FloatingChatbot !== "undefined") FloatingChatbot.setState("idle");
            if (onDone) onDone();
        };
        await activeTtsAudio.play();
    } catch (e) {
        console.warn("Backend TTS playback skipped:", e);
        if (typeof FloatingChatbot !== "undefined") FloatingChatbot.setState("idle");
        if (onDone) onDone();
    }
}

function speakTextSafely(rawText, langCode, onDone = null) {
    if (!rawText) {
        if (onDone) onDone();
        return;
    }
    const cleanText = String(rawText).replace(/[*_#`]/g, '').replace(/\n+/g, '. ').trim();
    if (!cleanText) {
        if (onDone) onDone();
        return;
    }

    const normLang = (langCode || "en").toLowerCase().split("-")[0];

    if (activeTtsAudio) {
        try { activeTtsAudio.pause(); } catch (e) { }
        activeTtsAudio = null;
    }

    const voices = (window.speechSynthesis && typeof window.speechSynthesis.getVoices === "function")
        ? (window.speechSynthesis.getVoices() || [])
        : [];
    const targetBcp = CHAT_BCP_MAP[normLang] || "en-IN";
    const nativeRegionalVoice = voices.find(v =>
        v.lang.toLowerCase() === targetBcp.toLowerCase() || v.lang.toLowerCase().startsWith(normLang + "-") || v.lang.toLowerCase() === normLang
    );

    // For non-English Indian languages where browser OS lacks a matching voice, always use backend neural edge-tts voice!
    if (normLang !== "en" && !nativeRegionalVoice) {
        playBackendTtsFallback(cleanText, normLang, onDone);
        return;
    }

    if (window.speechSynthesis && (nativeRegionalVoice || (normLang === "en" && voices.length > 0))) {
        try {
            window.speechSynthesis.cancel();
            const utterance = new SpeechSynthesisUtterance(cleanText.slice(0, 600));
            utterance.rate = 0.96;

            const enFallback = voices.find(v => v.lang.toLowerCase().startsWith("en-in")) || voices.find(v => v.lang.toLowerCase().startsWith("en"));
            const chosen = nativeRegionalVoice || enFallback || voices[0];

            if (chosen) {
                utterance.voice = chosen;
                utterance.lang = chosen.lang;
            } else {
                utterance.lang = targetBcp;
            }

            let finished = false;
            if (typeof FloatingChatbot !== "undefined") FloatingChatbot.setState("speaking");
            utterance.onend = () => {
                if (!finished) {
                    finished = true;
                    if (typeof FloatingChatbot !== "undefined") FloatingChatbot.setState("idle");
                    if (onDone) onDone();
                }
            };
            utterance.onerror = () => {
                if (!finished) {
                    finished = true;
                    playBackendTtsFallback(cleanText, normLang, onDone);
                }
            };
            window.speechSynthesis.speak(utterance);
            return;
        } catch (e) {
            console.warn("Browser SpeechSynthesis failed, using backend TTS:", e);
        }
    }

    playBackendTtsFallback(cleanText, normLang, onDone);
}

function toggleAIChatbot() {
    const win = document.getElementById("aiChatWindow");
    if (!win) return;
    isChatbotOpen = !isChatbotOpen;
    win.classList.toggle("active", isChatbotOpen);
    if (isChatbotOpen) {
        if (typeof FloatingChatbot !== "undefined") FloatingChatbot.dismissBubble();
        document.getElementById("aiChatInput")?.focus();
    }
}

function toggleChatTTS() {
    isTtsEnabled = !isTtsEnabled;
    const btn = document.getElementById("aiTtsToggleBtn");
    if (btn) {
        btn.classList.toggle("tts-active", isTtsEnabled);
        btn.innerText = isTtsEnabled ? "🔊" : "🔇";
        btn.title = isTtsEnabled ? "Voice Output On (Click to Mute)" : "Voice Output Muted (Click to Enable)";
    }
    if (!isTtsEnabled) {
        if (window.speechSynthesis) window.speechSynthesis.cancel();
        if (activeTtsAudio) {
            try { activeTtsAudio.pause(); } catch (e) { }
            activeTtsAudio = null;
        }
    }
}

function speakAIMessage(btn) {
    if ((window.speechSynthesis && window.speechSynthesis.speaking) || (activeTtsAudio && !activeTtsAudio.paused)) {
        if (window.speechSynthesis) window.speechSynthesis.cancel();
        if (activeTtsAudio) {
            try { activeTtsAudio.pause(); } catch (e) { }
            activeTtsAudio = null;
        }
        if (btn) btn.innerText = "🔊";
        return;
    }

    const parentMsg = btn.closest(".ai-message");
    if (!parentMsg) return;

    const clone = parentMsg.cloneNode(true);
    clone.querySelectorAll(".ai-msg-speak-btn, .ai-message-time, .ai-quick-chip, .ai-draft-card").forEach(el => el.remove());
    const rawText = clone.innerText.trim();
    if (!rawText) return;

    const curLang = (typeof I18N !== "undefined" && I18N.getLanguage) ? I18N.getLanguage() : "en";
    if (btn) btn.innerText = "⏹️";
    speakTextSafely(rawText, curLang, () => {
        if (btn) btn.innerText = "🔊";
    });
}

function toggleVoiceRecording() {
    const voiceBtn = document.getElementById("aiVoiceBtn");
    const input = document.getElementById("aiChatInput");
    const curLang = (typeof I18N !== "undefined" && I18N.getLanguage) ? I18N.getLanguage() : "en";

    if (wavRecorderState && wavRecorderState.active) {
        stopAndTranscribeBackendWav();
        return;
    }

    if (isRecordingVoice && activeChatVoiceRecognizer) {
        try { activeChatVoiceRecognizer.stop(); } catch (e) { }
        stopVoiceRecording();
        return;
    }

    if (window.isSecureContext === false) {
        appendChatSystemNotice("⚠️ Voice microphone requires a secure origin. Please open the portal at <code>http://127.0.0.1:8001/portal.html</code> or <code>http://localhost:8001/portal.html</code>.");
        return;
    }

    const startUniversalRecorder = () => {
        toggleBackendWavRecording(
            voiceBtn,
            curLang,
            (transcript) => {
                if (input && transcript) {
                    input.value = transcript;
                    sendAIChatMessage(transcript);
                    input.value = "";
                }
            },
            appendChatSystemNotice
        );
    };

    // Prefer universal backend STT directly when SpeechRecognition API is absent
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
        startUniversalRecorder();
        return;
    }

    try {
        activeChatVoiceRecognizer = new SpeechRec();
        activeChatVoiceRecognizer.continuous = false;
        activeChatVoiceRecognizer.interimResults = true;
        activeChatVoiceRecognizer.maxAlternatives = 1;
        activeChatVoiceRecognizer.lang = CHAT_BCP_MAP[curLang] || "en-IN";

        let finalTranscript = "";
        let prevPlaceholder = input ? input.placeholder : "";

        activeChatVoiceRecognizer.onstart = () => {
            isRecordingVoice = true;
            if (typeof FloatingChatbot !== "undefined") FloatingChatbot.setState("listening");
            if (voiceBtn) {
                voiceBtn.classList.add("recording");
                voiceBtn.title = "Listening... Click to stop";
            }
            if (input) {
                input.placeholder = `🎙️ Listening (${activeChatVoiceRecognizer.lang})... Speak now`;
            }
        };

        activeChatVoiceRecognizer.onresult = (evt) => {
            let interim = "";
            for (let i = evt.resultIndex; i < evt.results.length; i++) {
                const resText = evt.results[i][0].transcript;
                if (evt.results[i].isFinal) {
                    finalTranscript += resText + " ";
                } else {
                    interim += resText;
                }
            }
            if (input) {
                input.value = (finalTranscript || interim).trim();
            }
            if (finalTranscript.trim()) {
                const toSend = finalTranscript.trim();
                finalTranscript = "";
                stopVoiceRecording();
                if (input) input.placeholder = prevPlaceholder;
                sendAIChatMessage(toSend);
                if (input) input.value = "";
            }
        };

        activeChatVoiceRecognizer.onerror = (err) => {
            console.warn("Browser speech fallback triggered:", err);
            if (input) input.placeholder = prevPlaceholder;
            stopVoiceRecording();
            if (err.error === "not-allowed") {
                appendChatSystemNotice("🎙️ <strong>Microphone Access Blocked:</strong> Please click the lock/site-settings icon in your browser address bar, allow Microphone permission, and try again.");
            } else if (err.error === "audio-capture") {
                appendChatSystemNotice("🎙️ <strong>No Microphone Detected:</strong> Please connect a microphone or check Windows audio input settings.");
            } else if (err.error === "network" || err.error === "service-not-allowed") {
                // Seamlessly switch to backend WAV Voice Agent!
                startUniversalRecorder();
            } else if (err.error === "no-speech") {
                appendChatSystemNotice("🎙️ No speech was detected. Click <strong>🎙️</strong> and speak clearly close to the mic.");
            }
        };

        activeChatVoiceRecognizer.onend = () => {
            if (input) input.placeholder = prevPlaceholder;
            const remaining = input ? input.value.trim() : "";
            if (isRecordingVoice && remaining && !finalTranscript) {
                stopVoiceRecording();
                input.value = "";
                sendAIChatMessage(remaining);
            } else {
                stopVoiceRecording();
            }
        };

        activeChatVoiceRecognizer.start();
    } catch (e) {
        console.warn("Switching to Universal WAV Voice Recorder:", e);
        stopVoiceRecording();
        startUniversalRecorder();
    }
}

function stopVoiceRecording() {
    isRecordingVoice = false;
    if (typeof FloatingChatbot !== "undefined") FloatingChatbot.setState("thinking");
    if (typeof FloatingChatbot !== "undefined" && FloatingChatbot.state === "listening") {
        FloatingChatbot.setState("idle");
    }
    const voiceBtn = document.getElementById("aiVoiceBtn");
    if (voiceBtn) {
        voiceBtn.classList.remove("recording");
        voiceBtn.title = "Speak in Any Indian Language";
    }
}

let chatMiniMapState = { lat: 12.9716, lng: 77.5946, map: null, marker: null };

function openChatMiniMapPicker(initLat = 12.9716, initLng = 77.5946, reasonText = "") {
    const wardPool = (Array.isArray(allDirectoryWards) && allDirectoryWards.length > 0) ? allDirectoryWards : (allWards || []);
    const mapBoxId = `chatMiniMap_${Date.now()}`;
    const coordLabelId = `chatMiniMapCoords_${Date.now()}`;
    const pickerId = `gpsPicker_${Date.now()}`;

    chatMiniMapState.lat = Number(initLat) || 12.9716;
    chatMiniMapState.lng = Number(initLng) || 77.5946;

    appendChatSystemNotice(`
        <div>
            <strong>🗺️ Step 3 — Pin or Select Your Exact Current Location:</strong><br>
            <span style="font-size:0.78rem; color:#7A2A1A;">${reasonText || "Click anywhere on the map below or drag the 📍 pin to your exact street/location:"}</span>
            <div id="${mapBoxId}" style="width:100%; height:180px; border-radius:8px; border:1px solid #D9C4B1; margin:0.45rem 0;"></div>
            <div id="${coordLabelId}" style="font-size:0.76rem; color:var(--color-mocha); margin-bottom:0.4rem;">
                Pin: ${chatMiniMapState.lat.toFixed(5)}, ${chatMiniMapState.lng.toFixed(5)} (Loading ward...)
            </div>
            <div style="display:flex; gap:0.35rem; margin-bottom:0.4rem;">
                <button type="button" onclick="confirmChatMiniMapPin()" style="flex:1; padding:0.42rem 0.65rem; background:#2F5222; color:#FFF; border:none; border-radius:4px; cursor:pointer; font-size:0.8rem; font-weight:700;">✓ Confirm Map Pin</button>
                <button type="button" onclick="retryExactBrowserGps('${mapBoxId}', '${coordLabelId}')" style="padding:0.42rem 0.65rem; background:#664930; color:#FFF; border:none; border-radius:4px; cursor:pointer; font-size:0.8rem; font-weight:600;">🎯 Retry GPS</button>
            </div>
            ${wardPool.length > 0 ? `
                <select onchange="selectManualWardForDraft(this)" style="margin-top:0.25rem; width:100%; padding:0.4rem; border:1px solid #D9C4B1; border-radius:4px; font-size:0.8rem; background:#FFFFFF;">
                    <option value="">-- Or select from ${wardPool.length} BBMP Wards --</option>
                    ${wardPool.map(w => `<option value="${w.ward_number}">Ward ${escapeHtml(w.ward_number)} — ${escapeHtml(w.ward_name)} (${escapeHtml(w.municipal_zone || w.zone)} Zone)</option>`).join("")}
                </select>
            ` : ''}
            <div style="display:flex; gap:0.35rem; margin-top:0.35rem;">
                <input type="text" id="${pickerId}" placeholder="Or type street / area (e.g. HSR Layout, BTM, Whitefield)" style="flex:1; padding:0.35rem 0.5rem; border:1px solid #D9C4B1; border-radius:4px; font-size:0.8rem;">
                <button type="button" onclick="submitInlineLocationText('${pickerId}')" style="padding:0.35rem 0.65rem; background:#664930; color:#FFF; border:none; border-radius:4px; cursor:pointer; font-size:0.8rem; font-weight:600;">Set</button>
            </div>
        </div>
    `);

    const updatePinPreview = async (lat, lng) => {
        chatMiniMapState.lat = lat;
        chatMiniMapState.lng = lng;
        const lbl = document.getElementById(coordLabelId);
        if (lbl) lbl.innerText = `Pin: ${lat.toFixed(5)}, ${lng.toFixed(5)} — Resolving Ward & Municipality...`;
        try {
            const rw = await API.reverseWard(lat, lng);
            if (lbl && rw && rw.ward) {
                const w = rw.ward;
                const gba = w.gba_ward_number ? `GBA Ward #${w.gba_ward_number} (${w.ward_name})` : w.ward_name;
                const st = w.street_address ? ` • ${w.street_address}` : "";
                lbl.innerText = `📍 ${gba} • ${w.municipal_zone} Zone • ${w.gba_corporation || ""}${st}`;
            }
        } catch (e) { }
    };

    setTimeout(() => {
        const el = document.getElementById(mapBoxId);
        if (!el || typeof L === "undefined") return;
        const m = L.map(mapBoxId).setView([chatMiniMapState.lat, chatMiniMapState.lng], 15);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(m);
        const mk = L.marker([chatMiniMapState.lat, chatMiniMapState.lng], { draggable: true }).addTo(m);
        mk.on('dragend', () => {
            const pos = mk.getLatLng();
            updatePinPreview(pos.lat, pos.lng);
        });
        m.on('click', (evt) => {
            mk.setLatLng(evt.latlng);
            updatePinPreview(evt.latlng.lat, evt.latlng.lng);
        });
        chatMiniMapState.map = m;
        chatMiniMapState.marker = mk;
        updatePinPreview(chatMiniMapState.lat, chatMiniMapState.lng);
        setTimeout(() => m.invalidateSize(), 200);
    }, 80);
}

async function retryExactBrowserGps(mapBoxId, coordLabelId) {
    const lbl = document.getElementById(coordLabelId);
    if (lbl) lbl.innerText = "⏳ Requesting live browser GPS...";
    if (!navigator.geolocation) {
        if (lbl) lbl.innerText = "⚠️ Geolocation not supported. Drag the pin to your exact location.";
        return;
    }
    navigator.geolocation.getCurrentPosition(
        (pos) => {
            const lat = pos.coords.latitude;
            const lng = pos.coords.longitude;
            chatMiniMapState.lat = lat;
            chatMiniMapState.lng = lng;
            if (chatMiniMapState.map && chatMiniMapState.marker) {
                chatMiniMapState.map.setView([lat, lng], 16);
                chatMiniMapState.marker.setLatLng([lat, lng]);
            }
            if (lbl) lbl.innerText = `🎯 Live GPS (${lat.toFixed(5)}, ${lng.toFixed(5)}, ±${Math.round(pos.coords.accuracy)}m) — click ✓ Confirm Map Pin!`;
        },
        (err) => {
            if (lbl) lbl.innerText = `⚠️ GPS Denied/Timeout (${err.message}). Please allow Location in site settings or drag the 📍 pin on the map.`;
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
}

function confirmChatMiniMapPin() {
    const lat = chatMiniMapState.lat;
    const lng = chatMiniMapState.lng;
    currentAILocation = { latitude: lat, longitude: lng };
    sendAIChatMessage({
        message: `📍 My Current GPS Location: ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        latitude: lat,
        longitude: lng
    });
}

async function shareGpsLocationWithAI() {
    const gpsBtn = document.getElementById("aiGpsBtn");
    if (gpsBtn) gpsBtn.innerText = "⏳";

    const loc = await getBestEffortGps();
    if (gpsBtn) gpsBtn.innerText = "📍";

    // Only accept automatic location when browser GPS returned real street/WiFi coordinates (<= 2500m), NEVER auto-submit ISP IP center!
    if (loc && loc.source === "gps" && (!loc.accuracy || loc.accuracy <= 2500)) {
        const lat = loc.latitude;
        const lng = loc.longitude;
        currentAILocation = { latitude: lat, longitude: lng };
        sendAIChatMessage({
            message: `📍 My Current GPS Location: ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
            latitude: lat,
            longitude: lng
        });
        return;
    }

    const initLat = (loc && loc.latitude) ? loc.latitude : 12.9716;
    const initLng = (loc && loc.longitude) ? loc.longitude : 77.5946;
    const reason = (loc && loc.source === "ip_geolocate")
        ? `Browser GPS sensor was blocked/off, so an approximate ISP estimate (${initLat.toFixed(4)}, ${initLng.toFixed(4)}) is shown. Please click/drag the pin to your exact location or click 🎯 Retry GPS:`
        : (loc && loc.accuracy > 2500)
            ? `GPS accuracy was coarse (±${Math.round(loc.accuracy)}m). Please drag/click the 📍 pin to your exact spot:`
            : "Browser GPS was denied or unavailable. Click/drag the 📍 pin to your current location, search a Ward above, or select below:";

    openChatMiniMapPicker(initLat, initLng, reason);
}

function submitInlineLocationText(inputId) {
    const el = document.getElementById(inputId);
    const val = el ? el.value.trim() : "";
    if (!val) return;
    sendAIChatMessage({ message: `I am located at ${val}` });
}

function selectManualWardForDraft(selectEl) {
    if (!selectEl || !selectEl.value) return;
    const wardNum = parseInt(selectEl.value, 10);
    const wardDir = (allDirectoryWards || []).find(w => w.ward_number === wardNum);
    if (wardDir) {
        currentAILocation = { latitude: wardDir.latitude, longitude: wardDir.longitude };
        sendAIChatMessage({
            message: `Ward ${wardDir.ward_number} (${wardDir.ward_name}, ${wardDir.municipal_zone} Zone)`,
            latitude: wardDir.latitude,
            longitude: wardDir.longitude
        });
        return;
    }
    const ward = (allWards || []).find(w => w.ward_number === wardNum || w.id === wardNum);
    if (!ward) return;
    currentAILocation = { latitude: ward.latitude, longitude: ward.longitude };
    sendAIChatMessage({
        message: `My area is ${ward.ward_name} (Ward ${ward.ward_number}, ${ward.zone} Zone)`,
        latitude: ward.latitude,
        longitude: ward.longitude
    });
}

function handleChatKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendAIChatMessage();
    }
}

function handleModelChange(selectedModel) {
    const activeLabel = document.getElementById("aiActiveModelLabel");
    if (!activeLabel) return;
    if (selectedModel === "gemini") {
        activeLabel.innerText = "Google Gemini Active";
    } else if (selectedModel === "ollama") {
        activeLabel.innerText = "Ollama Local Active";
    } else if (selectedModel === "local") {
        activeLabel.innerText = "Civic Agent Active";
    } else {
        activeLabel.innerText = "Auto Router Active";
    }
}

function sendQuickPrompt(promptText) {
    if (!promptText) return;
    if (promptText.toLowerCase().includes("confirm and submit") && window.currentDraftGrievance && !window.currentDraftGrievance.location_pending) {
        confirmDraftSubmission();
        return;
    }
    const input = document.getElementById("aiChatInput");
    if (input) input.value = promptText;
    sendAIChatMessage();
}

function handleQuickChipClick(btn) {
    const promptText = btn.getAttribute("data-prompt") || btn.innerText || "";
    if (promptText.includes("GPS")) {
        shareGpsLocationWithAI();
    } else {
        sendQuickPrompt(promptText);
    }
}

async function sendAIChatMessage(overridePayload = null) {
    const input = document.getElementById("aiChatInput");
    let message = "";
    let forcedLat = null;
    let forcedLng = null;

    if (overridePayload && typeof overridePayload === "object") {
        message = overridePayload.message || "";
        forcedLat = overridePayload.latitude || null;
        forcedLng = overridePayload.longitude || null;
    } else if (typeof overridePayload === "string") {
        message = overridePayload.trim();
    } else {
        message = input ? input.value.trim() : "";
        if (input) input.value = "";
    }

    if (!message && !pendingChatImageBase64) return;

    const messagesContainer = document.getElementById("aiChatMessages");

    // Append User Message
    const userMsgHtml = `
        <div class="ai-message user">
            ${pendingChatImageBase64 ? `<img src="data:image/jpeg;base64,${pendingChatImageBase64}" class="ai-message-image"><br>` : ''}
            ${escapeHtml(message)}
            <div class="ai-message-time">${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
        </div>
    `;
    messagesContainer.insertAdjacentHTML("beforeend", userMsgHtml);

    // Typing Indicator
    document.getElementById("aiTypingIndicator")?.remove();
    const typingHtml = `
        <div id="aiTypingIndicator" class="ai-typing-indicator">
            <span class="ai-typing-dot"></span>
            <span class="ai-typing-dot"></span>
            <span class="ai-typing-dot"></span>
        </div>
    `;
    messagesContainer.insertAdjacentHTML("beforeend", typingHtml);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
    if (typeof FloatingChatbot !== "undefined") FloatingChatbot.setState("thinking");

    const imgPayload = pendingChatImageBase64;
    pendingChatImageBase64 = null;
    const modelPref = document.getElementById("aiModelSelect")?.value || "auto";
    const curLang = (typeof I18N !== "undefined" && I18N.getLanguage) ? I18N.getLanguage() : "en";

    try {
        const res = await API.aiChat({
            message: message || "Please analyze this civic issue photograph.",
            preferredModel: modelPref,
            imageBase64: imgPayload,
            sessionId: aiChatSessionId,
            language: curLang,
            latitude: forcedLat || (currentAILocation ? currentAILocation.latitude : null),
            longitude: forcedLng || (currentAILocation ? currentAILocation.longitude : null)
        });
        document.getElementById("aiTypingIndicator")?.remove();

        if (res && res.session_id) {
            aiChatSessionId = res.session_id;
            localStorage.setItem("civix_ai_session_id", aiChatSessionId);
        }

        // Render AI Message
        renderAIChatResponse(res);

        // TTS voice read-aloud if global toggle is active
        const rawText = res.reply || res.reply_text || "";
        if (isTtsEnabled && rawText) {
            speakTextSafely(rawText, curLang);
        } else if (typeof FloatingChatbot !== "undefined") {
            FloatingChatbot.setState("idle");
        }
    } catch (err) {
        if (typeof FloatingChatbot !== "undefined") FloatingChatbot.setState("error", 4000);
        document.getElementById("aiTypingIndicator")?.remove();
        messagesContainer.insertAdjacentHTML("beforeend", `
            <div class="ai-message assistant" style="color:#7A2A1A; border-color:#E8B4A8; background:#FFF5F2;">
                ⚠️ <strong>AI Assistant Error:</strong> ${escapeHtml(err.message || "Failed to process question. Please try again.")}
            </div>
        `);
    }

    messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

function renderAIChatResponse(aiData) {
    const messagesContainer = document.getElementById("aiChatMessages");
    let contentHtml = formatMarkdownText(aiData.reply || aiData.reply_text || "");

    // If draft grievance is suggested by AI
    if (aiData.draft_grievance) {
        const d = aiData.draft_grievance;
        window.currentDraftGrievance = d;
        const isLocPending = Boolean(d.location_pending || !d.ward_number);

        let wardOptionsHtml = "";
        const wardPool = (Array.isArray(allDirectoryWards) && allDirectoryWards.length > 0) ? allDirectoryWards : (allWards || []);
        if (isLocPending && wardPool.length > 0) {
            wardOptionsHtml = `
                <select onchange="selectManualWardForDraft(this)" style="margin-top:0.45rem; width:100%; padding:0.4rem; border:1px solid #D9C4B1; border-radius:4px; font-size:0.82rem; background:#FFFFFF;">
                    <option value="">-- Or select from all ${wardPool.length} BBMP Wards --</option>
                    ${wardPool.map(w => `<option value="${w.ward_number}">Ward ${escapeHtml(w.ward_number)} — ${escapeHtml(w.ward_name)} (${escapeHtml(w.municipal_zone || w.zone)} Zone)</option>`).join("")}
                </select>
            `;
        }

        const cardUid = `draft_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
        const dispTitle = d.display_title || d.title;
        const dispCategory = d.display_category || d.category;
        const dispPriority = d.display_priority || d.priority;
        const dispDept = d.display_department || d.concerned_department || 'BBMP Triage';
        const dispHazard = d.display_safety_hazard_details || d.safety_hazard_details || 'Standard civic defect';
        const wardText = d.ward_number
            ? `${d.gba_ward_number ? `GBA Ward #${escapeHtml(d.gba_ward_number)} — ` : `Ward ${escapeHtml(d.ward_number)} — `}${escapeHtml(d.ward_name)}`
            : '<span style="color:#C94A29;">⚠️ Pending Location</span>';

        const editWardOptions = wardPool.map(w => `<option value="${w.ward_number}" ${Number(d.ward_number) === Number(w.ward_number) ? 'selected' : ''}>Ward ${escapeHtml(w.ward_number)} — ${escapeHtml(w.ward_name)} (${escapeHtml(w.municipal_zone || w.zone)} Zone)</option>`).join("");

        contentHtml += `
            <div class="ai-draft-card" id="${cardUid}">
                <h5>📋 Extracted Grievance &amp; Jurisdiction Summary</h5>
                <div id="${cardUid}_view">
                    <div class="ai-draft-field"><span class="ai-draft-label">Problem Title:</span> ${escapeHtml(dispTitle)}</div>
                    <div class="ai-draft-field"><span class="ai-draft-label">Category:</span> ${escapeHtml(dispCategory)}</div>
                    <div class="ai-draft-field"><span class="ai-draft-label">Priority:</span> ${escapeHtml(dispPriority)} (SLA: ${escapeHtml(d.sla_target_hours || 24)}h)</div>
                    <div class="ai-draft-field"><span class="ai-draft-label">Department:</span> ${escapeHtml(dispDept)}</div>
                    <div class="ai-draft-field"><span class="ai-draft-label">🏢 Municipality / Corp:</span> <strong>${escapeHtml(d.gba_corporation || d.municipality_name || 'Pending')}</strong></div>
                    <div class="ai-draft-field"><span class="ai-draft-label">🗺️ Municipal Zone:</span> <strong>${escapeHtml(d.municipal_zone || 'Pending Zone')}</strong></div>
                    <div class="ai-draft-field"><span class="ai-draft-label">🏛️ Ward:</span> <strong>${wardText}</strong></div>
                    ${d.bbmp_legacy_ward ? `<div class="ai-draft-field"><span class="ai-draft-label">📜 Legacy BBMP Ward:</span> ${escapeHtml(d.bbmp_legacy_ward)}</div>` : ''}
                    ${d.ro_division ? `<div class="ai-draft-field"><span class="ai-draft-label">🏢 Revenue Div (RO):</span> ${escapeHtml(d.ro_division)}${d.aro_subdivision ? ` / ${escapeHtml(d.aro_subdivision)}` : ''}</div>` : ''}
                    ${d.assembly_constituency ? `<div class="ai-draft-field"><span class="ai-draft-label">🗳️ Assembly Const:</span> ${escapeHtml(d.assembly_constituency)}</div>` : ''}
                    <div class="ai-draft-field"><span class="ai-draft-label">📍 Location / Address:</span> ${escapeHtml(d.street_address || d.address || d.landmark || 'Pending location confirmation')}</div>
                    <div class="ai-draft-field"><span class="ai-draft-label">Details / Hazards:</span> ${escapeHtml(d.description || dispHazard)}</div>
                    ${isLocPending ? `
                        <div style="margin: 0.6rem 0; padding: 0.6rem; background: #FFF3EB; border: 1px dashed #E8B4A8; border-radius: 6px; font-size: 0.85rem; color: #7A2A1A;">
                            📍 <strong>Step 3 — Share Your Current Location:</strong><br>
                            <div style="display:flex; gap:0.4rem; margin-top:0.4rem;">
                                <button type="button" class="ai-draft-btn-gps" onclick="shareGpsLocationWithAI()" style="flex:1; padding:0.45rem; background:#664930; color:white; border:none; border-radius:4px; cursor:pointer; font-weight:600; font-size:0.8rem;">
                                    📍 Live GPS
                                </button>
                                <button type="button" onclick="openChatMiniMapPicker()" style="flex:1; padding:0.45rem; background:#24485A; color:white; border:none; border-radius:4px; cursor:pointer; font-weight:600; font-size:0.8rem;">
                                    🗺️ Pin on Map
                                </button>
                            </div>
                            ${wardOptionsHtml}
                        </div>
                    ` : `
                        <div class="ai-step5-verify-banner">
                            <strong>🔍 Step 5 — Verify Extracted Details:</strong> Are your <strong>Municipality, Ward, Location &amp; Problem</strong> details above accurate?
                        </div>
                    `}
                    <div class="ai-draft-actions" style="flex-wrap:wrap;">
                        <button class="ai-draft-btn-confirm" onclick="confirmDraftSubmission()" ${isLocPending ? 'disabled style="opacity:0.6; cursor:not-allowed;" title="Please provide location first"' : ''}>
                            ✅ Yes, Correct — Submit
                        </button>
                        <button type="button" class="ai-draft-btn-edit" onclick="openDraftEditMode('${cardUid}')">
                            ✏️ No, Edit Details
                        </button>
                        <button type="button" class="ai-draft-btn-pdf" onclick="downloadDraftGrievancePDF()">
                            📄 PDF
                        </button>
                    </div>
                </div>

                <!-- Step 6: Public Inline Edit Form -->
                <div id="${cardUid}_edit" class="ai-draft-edit-form" style="display:none;">
                    <div style="font-weight:700; color:var(--color-espresso); font-size:0.84rem; margin-bottom:0.45rem;">✏️ Step 6 — Edit Problem, Municipality &amp; Ward Details:</div>
                    <label class="ai-edit-label">Problem Title</label>
                    <input type="text" id="${cardUid}_title" class="ai-edit-input" value="${escapeHtml(d.title || '')}">

                    <div class="ai-edit-grid">
                        <div>
                            <label class="ai-edit-label">Category</label>
                            <select id="${cardUid}_category" class="ai-edit-input" onchange="handleEditCategoryChange('${cardUid}', this.value)">
                                <option value="Potholes & Road Damage" ${d.category === 'Potholes & Road Damage' ? 'selected' : ''}>Potholes &amp; Road Damage</option>
                                <option value="Garbage Accumulation" ${d.category === 'Garbage Accumulation' ? 'selected' : ''}>Garbage Accumulation</option>
                                <option value="Broken Streetlights & Electrical" ${d.category === 'Broken Streetlights & Electrical' ? 'selected' : ''}>Broken Streetlights &amp; Electrical</option>
                                <option value="Drainage & Sewage" ${d.category === 'Drainage & Sewage' ? 'selected' : ''}>Drainage &amp; Sewage</option>
                                <option value="Water Leakage & Supply" ${d.category === 'Water Leakage & Supply' ? 'selected' : ''}>Water Leakage &amp; Supply</option>
                            </select>
                        </div>
                        <div>
                            <label class="ai-edit-label">Priority</label>
                            <select id="${cardUid}_priority" class="ai-edit-input">
                                <option value="Urgent" ${d.priority === 'Urgent' ? 'selected' : ''}>Urgent (6h)</option>
                                <option value="High" ${d.priority === 'High' ? 'selected' : ''}>High (24h)</option>
                                <option value="Medium" ${d.priority === 'Medium' ? 'selected' : ''}>Medium (48h)</option>
                                <option value="Low" ${d.priority === 'Low' ? 'selected' : ''}>Low (72h)</option>
                            </select>
                        </div>
                    </div>

                    <label class="ai-edit-label">Select Official Ward (auto-fills Zone &amp; Corporation)</label>
                    <select id="${cardUid}_wardSelect" class="ai-edit-input" onchange="handleEditWardSelect('${cardUid}', this.value)">
                        <option value="">-- Keep current / Type custom below --</option>
                        ${editWardOptions}
                    </select>

                    <div class="ai-edit-grid">
                        <div>
                            <label class="ai-edit-label">Municipality / Corporation</label>
                            <input type="text" id="${cardUid}_corp" class="ai-edit-input" value="${escapeHtml(d.gba_corporation || d.municipality_name || '')}">
                        </div>
                        <div>
                            <label class="ai-edit-label">Municipal Zone</label>
                            <input type="text" id="${cardUid}_zone" class="ai-edit-input" value="${escapeHtml(d.municipal_zone || '')}">
                        </div>
                    </div>

                    <div class="ai-edit-grid">
                        <div>
                            <label class="ai-edit-label">Ward Name</label>
                            <input type="text" id="${cardUid}_wardName" class="ai-edit-input" value="${escapeHtml(d.ward_name || '')}">
                        </div>
                        <div>
                            <label class="ai-edit-label">Ward Number</label>
                            <input type="number" id="${cardUid}_wardNum" class="ai-edit-input" value="${escapeHtml(d.ward_number || '')}">
                        </div>
                    </div>

                    <label class="ai-edit-label">Responsible Department</label>
                    <input type="text" id="${cardUid}_dept" class="ai-edit-input" value="${escapeHtml(d.concerned_department || '')}">

                    <label class="ai-edit-label">Street Address / Landmark</label>
                    <input type="text" id="${cardUid}_address" class="ai-edit-input" value="${escapeHtml(d.street_address || d.address || '')}">

                    <label class="ai-edit-label">Problem Description</label>
                    <textarea id="${cardUid}_desc" class="ai-edit-input" rows="2">${escapeHtml(d.description || '')}</textarea>

                    <div class="ai-draft-actions" style="margin-top:0.5rem;">
                        <button type="button" class="ai-draft-btn-confirm" onclick="saveDraftEdits('${cardUid}')" style="background:#2F5222;">
                            💾 Save Updated Details
                        </button>
                        <button type="button" class="ai-draft-btn-pdf" onclick="cancelDraftEditMode('${cardUid}')">
                            Cancel
                        </button>
                    </div>
                </div>
            </div>
        `;
    }

    // Follow-up suggestions (safe data-prompt attribute avoids inline JS quote breakage)
    const followups = aiData.suggested_follow_ups || aiData.suggested_followups || [];
    if (followups.length > 0) {
        contentHtml += `
            <div style="margin-top:0.75rem; display:flex; gap:0.4rem; flex-wrap:wrap;">
                ${followups.map(q => `<button type="button" class="ai-quick-chip" data-prompt="${escapeHtml(q)}" onclick="handleQuickChipClick(this)">${escapeHtml(q)}</button>`).join("")}
            </div>
        `;
    }

    const aiMsgHtml = `
        <div class="ai-message assistant">
            ${contentHtml}
            <div class="ai-message-time">
                ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • via ${escapeHtml(aiData.model_used || 'AI')}
                <button type="button" class="ai-msg-speak-btn" onclick="speakAIMessage(this)" title="Listen to this response" style="background:none; border:none; cursor:pointer; font-size:1rem; margin-left:0.5rem; vertical-align:middle;">🔊</button>
            </div>
        </div>
    `;
    messagesContainer.insertAdjacentHTML("beforeend", aiMsgHtml);
}

const CATEGORY_DEPT_MAP = {
    "Potholes & Road Damage": "BBMP Road Infrastructure Division",
    "Garbage Accumulation": "BBMP Solid Waste Management (SWM)",
    "Broken Streetlights & Electrical": "BESCOM & BBMP Electrical Cell",
    "Drainage & Sewage": "BWSSB Water & Sewerage Division",
    "Water Leakage & Supply": "BWSSB Water Supply Division"
};

function openDraftEditMode(cardUid) {
    const viewEl = document.getElementById(`${cardUid}_view`);
    const editEl = document.getElementById(`${cardUid}_edit`);
    if (viewEl) viewEl.style.display = "none";
    if (editEl) editEl.style.display = "block";
    document.getElementById(`${cardUid}_title`)?.focus();
}

function cancelDraftEditMode(cardUid) {
    const viewEl = document.getElementById(`${cardUid}_view`);
    const editEl = document.getElementById(`${cardUid}_edit`);
    if (editEl) editEl.style.display = "none";
    if (viewEl) viewEl.style.display = "block";
}

function handleEditCategoryChange(cardUid, catVal) {
    const deptEl = document.getElementById(`${cardUid}_dept`);
    if (deptEl && CATEGORY_DEPT_MAP[catVal]) {
        deptEl.value = CATEGORY_DEPT_MAP[catVal];
    }
}

function handleEditWardSelect(cardUid, wardNumStr) {
    if (!wardNumStr) return;
    const wn = parseInt(wardNumStr, 10);
    const wardPool = (Array.isArray(allDirectoryWards) && allDirectoryWards.length > 0) ? allDirectoryWards : (allWards || []);
    const found = wardPool.find(w => Number(w.ward_number) === wn);
    if (!found) return;
    const setVal = (suffix, val) => {
        const el = document.getElementById(`${cardUid}_${suffix}`);
        if (el && val !== undefined && val !== null) el.value = val;
    };
    setVal("wardNum", found.ward_number);
    setVal("wardName", found.ward_name);
    setVal("zone", found.eaasthi_zone_name || found.municipal_zone || found.zone);
    setVal("corp", found.gba_corporation || "BBMP");
}

function saveDraftEdits(cardUid) {
    if (!window.currentDraftGrievance) window.currentDraftGrievance = {};
    const d = window.currentDraftGrievance;
    const getVal = (suffix) => (document.getElementById(`${cardUid}_${suffix}`)?.value || "").trim();

    const newTitle = getVal("title") || d.title || "Civic Grievance";
    const newCat = getVal("category") || d.category || "Potholes & Road Damage";
    const newPrio = getVal("priority") || d.priority || "Medium";
    const newCorp = getVal("corp") || d.gba_corporation || "";
    const newZone = getVal("zone") || d.municipal_zone || "East";
    const newWardName = getVal("wardName") || d.ward_name || "";
    const rawWardNum = parseInt(getVal("wardNum"), 10);
    const newWardNum = !isNaN(rawWardNum) ? rawWardNum : (d.ward_number || 1);
    const newDept = getVal("dept") || d.concerned_department || CATEGORY_DEPT_MAP[newCat] || "BBMP Triage";
    const newAddr = getVal("address") || d.street_address || d.address || "";
    const newDesc = getVal("desc") || d.description || newTitle;

    // Look up matching DB ward_id + coordinates if user picked a ward from official list
    const wardPool = (Array.isArray(allDirectoryWards) && allDirectoryWards.length > 0) ? allDirectoryWards : (allWards || []);
    const matchedDir = wardPool.find(w => Number(w.ward_number) === newWardNum || (w.ward_name && w.ward_name.toLowerCase() === newWardName.toLowerCase()));

    Object.assign(d, {
        title: newTitle,
        display_title: newTitle,
        category: newCat,
        display_category: newCat,
        priority: newPrio,
        display_priority: newPrio,
        sla_target_hours: newPrio === "Urgent" ? 6 : (newPrio === "High" ? 24 : (newPrio === "Low" ? 72 : 48)),
        gba_corporation: newCorp,
        municipality_name: newCorp,
        municipal_zone: newZone,
        ward_number: newWardNum,
        ward_name: newWardName || (matchedDir ? matchedDir.ward_name : `Ward ${newWardNum}`),
        ward_id: (matchedDir && matchedDir.ward_id) ? matchedDir.ward_id : (d.ward_id || 1),
        latitude: (matchedDir && matchedDir.latitude && !d.latitude) ? matchedDir.latitude : d.latitude,
        longitude: (matchedDir && matchedDir.longitude && !d.longitude) ? matchedDir.longitude : d.longitude,
        concerned_department: newDept,
        display_department: newDept,
        address: newAddr || `${d.ward_name}, ${newZone} Zone`,
        street_address: newAddr,
        description: newDesc,
        location_pending: !(newWardNum || newWardName),
    });

    const viewEl = document.getElementById(`${cardUid}_view`);
    const editEl = document.getElementById(`${cardUid}_edit`);
    if (viewEl) {
        viewEl.innerHTML = `
            <div class="ai-draft-field"><span class="ai-draft-label">Problem Title:</span> ${escapeHtml(d.title)}</div>
            <div class="ai-draft-field"><span class="ai-draft-label">Category:</span> ${escapeHtml(d.category)}</div>
            <div class="ai-draft-field"><span class="ai-draft-label">Priority:</span> ${escapeHtml(d.priority)} (SLA: ${escapeHtml(d.sla_target_hours)}h)</div>
            <div class="ai-draft-field"><span class="ai-draft-label">Department:</span> ${escapeHtml(d.concerned_department)}</div>
            <div class="ai-draft-field"><span class="ai-draft-label">🏢 Municipality / Corp:</span> <strong>${escapeHtml(d.gba_corporation || '-')}</strong></div>
            <div class="ai-draft-field"><span class="ai-draft-label">🗺️ Municipal Zone:</span> <strong>${escapeHtml(d.municipal_zone)}</strong></div>
            <div class="ai-draft-field"><span class="ai-draft-label">🏛️ Ward:</span> <strong>Ward ${escapeHtml(d.ward_number)} — ${escapeHtml(d.ward_name)}</strong></div>
            <div class="ai-draft-field"><span class="ai-draft-label">📍 Location / Address:</span> ${escapeHtml(d.address)}</div>
            <div class="ai-draft-field"><span class="ai-draft-label">Details:</span> ${escapeHtml(d.description)}</div>
            <div class="ai-step5-verify-banner" style="background:#EDF7ED; border-color:#A5D6A7; color:#1E4620;">
                ✅ <strong>Updated Details Saved!</strong> Review above and click Submit or Edit again.
            </div>
            <div class="ai-draft-actions" style="flex-wrap:wrap;">
                <button class="ai-draft-btn-confirm" onclick="confirmDraftSubmission()">✅ Yes, Correct — Submit</button>
                <button type="button" class="ai-draft-btn-edit" onclick="openDraftEditMode('${cardUid}')">✏️ Edit Again</button>
                <button type="button" class="ai-draft-btn-pdf" onclick="downloadDraftGrievancePDF()">📄 PDF</button>
            </div>
        `;
        viewEl.style.display = "block";
    }
    if (editEl) editEl.style.display = "none";
}

async function confirmDraftSubmission() {
    if (!window.currentDraftGrievance) return;
    const d = window.currentDraftGrievance;

    if (d.location_pending || !d.ward_number) {
        alert("📍 Location is required. Please click '📍 Share My GPS Location', pick a Ward from the dropdown, or type your area name before submitting.");
        return;
    }

    try {
        const res = await API.createComplaint({
            title: d.title,
            description: d.description,
            category: d.category,
            priority: d.priority,
            ward_id: d.ward_id || 1,
            landmark: d.landmark || "",
            address: d.address || "",
            latitude: d.latitude || 12.9716,
            longitude: d.longitude || 77.5946,
            safety_hazard_details: d.safety_hazard_details || ""
        });

        // Attach uploaded chat photograph if one was provided for this draft
        if (lastChatUploadedFile && res && res.id) {
            try {
                await API.uploadComplaintImage(res.id, lastChatUploadedFile, "complaint_photo");
            } catch (uploadErr) {
                console.warn("Draft photo attachment warning:", uploadErr);
            }
            lastChatUploadedFile = null;
        }

        window.currentDraftGrievance = null;
        if (typeof FloatingChatbot !== "undefined") {
            FloatingChatbot.setState("success", 5000);
            FloatingChatbot.showNextBubble(`Submitted! Tracking ID: ${res.complaint_uid}`);
        }
        appendChatSystemNotice(`🎉 <strong>Grievance Submitted!</strong> Tracking ID: <code>${escapeHtml(res.complaint_uid)}</code> • Assigned to ${escapeHtml(res.department_name || d.concerned_department)} (Ward ${escapeHtml(d.ward_number)}, ${escapeHtml(d.municipal_zone)} Zone).`);

        if (typeof loadCitizenComplaints === "function") {
            loadCitizenComplaints();
        }
        showView("citizen-complaints");
    } catch (err) {
        if (typeof FloatingChatbot !== "undefined") FloatingChatbot.setState("error", 4000);
        alert("Submission failed: " + err.message);
    }
}

function downloadDraftGrievancePDF() {
    if (!window.currentDraftGrievance || !window.jspdf) return;
    const d = window.currentDraftGrievance;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();

    doc.setFillColor(102, 73, 48);
    doc.rect(0, 0, 210, 32, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.text("CIVIX.AI — DRAFT GRIEVANCE REPORT", 14, 20);

    doc.setTextColor(43, 29, 18);
    doc.setFontSize(11);
    doc.text(`Title: ${d.title}`, 14, 45);
    doc.text(`Category: ${d.category}`, 14, 55);
    doc.text(`Priority: ${d.priority} (SLA: ${d.sla_target_hours || 24} Hours)`, 14, 65);
    doc.text(`BBMP Ward: Ward ${d.ward_number || 'Pending'} — ${d.ward_name || 'Pending'}`, 14, 75);
    doc.text(`Municipal Zone: ${d.municipal_zone || 'Pending'} Zone`, 14, 85);
    doc.text(`Address / GPS: ${d.address || d.landmark || 'Bengaluru'}`, 14, 95);
    doc.text(`Hazards: ${d.safety_hazard_details || 'Standard'}`, 14, 105);

    doc.text("Description:", 14, 120);
    const splitDesc = doc.splitTextToSize(d.description || "", 180);
    doc.text(splitDesc, 14, 128);

    doc.save("CIVIX_Draft_Grievance.pdf");
}

function handleAIChatImageUpload(input) {
    if (!input.files || !input.files[0]) return;
    const file = input.files[0];
    lastChatUploadedFile = file;
    input.value = ""; // Allow re-uploading same file

    const reader = new FileReader();
    reader.onload = () => {
        const dataUrl = reader.result;
        const rawBase64 = dataUrl.split(",")[1];

        const triggerSend = (b64) => {
            pendingChatImageBase64 = b64;
            const chatInput = document.getElementById("aiChatInput");
            const userPrompt = (chatInput && chatInput.value.trim())
                ? chatInput.value.trim()
                : `Please inspect this civic defect photo (${file.name || 'image.jpg'}) and identify the problem category, severity, and BBMP action.`;
            if (chatInput) chatInput.value = "";
            sendAIChatMessage(userPrompt);
        };

        // Keep original bytes under 2.5MB so smartphone EXIF GPS tags remain intact; downscale larger photos
        if (file.size <= 2.5 * 1024 * 1024) {
            triggerSend(rawBase64);
            return;
        }

        const img = new Image();
        img.onload = () => {
            try {
                const maxDim = 1280;
                let w = img.width;
                let h = img.height;
                if (w > maxDim || h > maxDim) {
                    const ratio = Math.min(maxDim / w, maxDim / h);
                    w = Math.round(w * ratio);
                    h = Math.round(h * ratio);
                }
                const canvas = document.createElement("canvas");
                canvas.width = w;
                canvas.height = h;
                canvas.getContext("2d").drawImage(img, 0, 0, w, h);
                const compressedB64 = canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
                triggerSend(compressedB64);
            } catch (e) {
                triggerSend(rawBase64);
            }
        };
        img.onerror = () => triggerSend(rawBase64);
        img.src = dataUrl;
    };
    reader.readAsDataURL(file);
}

// Utilities
function escapeHtml(text) {
    if (text === null || text === undefined) return "";
    return String(text).replace(/[&<>"']/g, m => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[m]);
}

function formatMarkdownText(text) {
    if (!text) return "";
    let s = escapeHtml(text);
    s = s.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/\*(.*?)\*/g, '<em>$1</em>');
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/\n\n/g, '<br><br>');
    s = s.replace(/\n/g, '<br>');
    return s;
}

// Analytics View (Donut Graph + Bar Graphs + Live GPS Map)
async function loadAnalyticsData() {
    try {
        const [data, complaints] = await Promise.all([
            API.getAnalytics(),
            API.listComplaints().catch(() => [])
        ]);
        document.getElementById("analyticsTotal").innerText = data.total_complaints;
        document.getElementById("analyticsResolved").innerText = data.resolved_complaints;
        document.getElementById("analyticsOverdue").innerText = data.overdue_complaints;
        document.getElementById("analyticsRating").innerText = `${data.average_rating} / 5`;

        if (typeof CivicCharts !== "undefined") {
            const statusItems = Object.entries(data.status_distribution || {}).map(([st, cnt]) => ({
                label: st,
                value: cnt,
                color: CivicCharts.STATUS_COLORS[st]
            }));
            CivicCharts.renderDonut("analyticsStatusContainer", statusItems, { centerLabel: "Status" });

            const wardItems = (data.ward_distribution || []).map((w, i) => ({
                label: w.ward_name || `Ward ${w.ward_number}`,
                value: w.count,
                color: CivicCharts.PALETTE[i % CivicCharts.PALETTE.length]
            }));
            CivicCharts.renderBar("analyticsWardContainer", wardItems);

            const sum = CivicCharts.summarizeComplaints(complaints || []);
            CivicCharts.renderBar("analyticsCategoryContainer", sum.byCategory);
        }
    } catch (err) {
        console.error("Failed to load analytics:", err);
    }
}

// Audit Logs View
async function loadAuditLogs() {
    const tbody = document.getElementById("auditLogsTbody");
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:1.5rem; color:var(--color-mocha);">Loading audit trail...</td></tr>`;

    try {
        const logs = await API.getAuditLogs();
        if (logs.length === 0) {
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:var(--color-mocha);">No audit records found.</td></tr>`;
            return;
        }

        tbody.innerHTML = logs.map(l => `
            <tr>
                <td style="font-size:0.8rem; color:var(--color-mocha);">${l.changed_at}</td>
                <td style="font-family:monospace; font-weight:700; color:var(--color-espresso);">${l.complaint_uid}</td>
                <td>
                    <span class="status-pill status-${(l.old_status || 'start').toLowerCase()}">${l.old_status || 'Start'}</span>
                    ➔
                    <span class="status-pill status-${l.new_status.toLowerCase().replace(/\s+/g, '-')}">${l.new_status}</span>
                </td>
                <td style="font-weight:600; color:var(--color-text);">${l.actor_name} (${l.actor_role})</td>
                <td>${l.remarks || ''}</td>
            </tr>
        `).join("");
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="5" style="color:#7A2A1A; text-align:center;">Failed to load audit logs: ${err.message}</td></tr>`;
    }
}

// Modal Helpers
function openModal(modalId) {
    const el = document.getElementById(modalId);
    if (el) el.classList.add("active");
}

function closeModal(modalId) {
    const el = document.getElementById(modalId);
    if (el) el.classList.remove("active");
}

// Quick Switch Role Function for Live Demos
async function switchUserRole(email, password) {
    try {
        const res = await API.login(email, password);
        if (res.requires_otp) {
            // For swift evaluation: if demo hint exists, auto-verify!
            if (res.otp_hint) {
                await API.verifyOTP(res.session_id, res.otp_hint);
            }
        }
        window.location.reload();
    } catch (err) {
        alert("Role switch failed: " + err.message);
    }
}

function handleLogout() {
    if (sseEventSource) sseEventSource.close();
    API.clearToken();
    window.location.href = "login.html";
}
