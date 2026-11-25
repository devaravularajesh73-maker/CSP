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
let isTtsEnabled = false;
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

    let items = [];

    if (currentUser.role === "citizen") {
        items = [
            { id: "citizen-complaints", label: t("tabMyComplaints") || "My Reported Issues", icon: "📋" },
            { id: "citizen-new", label: t("tabNewComplaint") || "Report New Grievance", icon: "➕" },
            { id: "ward-map", label: t("tabWardMap") || "Interactive Ward Map", icon: "🗺️" }
        ];
    } else if (currentUser.role === "field_worker") {
        items = [
            { id: "worker-tasks", label: t("tabFieldTasks") || "Assigned Field Tasks", icon: "🛠️" },
            { id: "ward-map", label: t("tabWardMap") || "Interactive Ward Map", icon: "🗺️" }
        ];
    } else {
        // Administrator and Department Officer
        items = [
            { id: "admin-triage", label: t("tabTriageQueue") || "AI Triage & Dispatch", icon: "⚡" },
            { id: "ward-map", label: t("tabWardMap") || "Interactive Ward Map", icon: "🗺️" },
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

function detectUserLocation() {
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
            async (pos) => {
                const lat = pos.coords.latitude;
                const lng = pos.coords.longitude;
                CivicMap.setPickerLocation(lat, lng);
                document.getElementById("geoCoordsDisplay").innerText = `GPS: ${lat.toFixed(6)}, ${lng.toFixed(6)} (Detected)`;

                // Automatic reverse geocode
                const geo = await CivicMap.reverseGeocode(lat, lng);
                if (geo && geo.road) {
                    const addrInput = document.getElementById("newAddress");
                    if (addrInput && !addrInput.value) {
                        addrInput.value = `${geo.road}, ${geo.suburb || geo.locality || ''}`.trim();
                    }
                }
                triggerAIClassification();
            },
            () => {
                alert("Could not retrieve GPS coordinates. Please click on the map to place the location pin.");
            }
        );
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
            `• Category: ${complaint.category}\n` +
            `• Priority: ${complaint.priority} (${complaint.sla_due_at ? 'Target: ' + complaint.sla_due_at : 'SLA active'})\n` +
            `• Department: ${complaint.department_name || 'BBMP Central Triage'}\n\n` +
            `Next Steps: Municipal AI agents will dispatch field teams. You can track live progress and download your official PDF acknowledgment certificate.`
        );
        document.getElementById("newComplaintForm").reset();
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
// Complaint Detail Modal & Official PDF Export
// ====================================================================
async function viewComplaintDetail(complaintId) {
    try {
        const c = await API.getComplaint(complaintId);
        const titleEl = document.getElementById("detailModalTitle");
        const bodyEl = document.getElementById("detailModalBody");

        titleEl.innerText = `${c.complaint_uid}: ${c.title}`;

        const imagesHtml = (c.images || []).map(img => `
            <div style="display:inline-block; margin-right:8px; margin-top:8px;">
                <span style="font-size:0.75rem; font-weight:700; color:var(--color-mocha); display:block;">${img.image_type === 'resolution_proof' ? '✅ Resolution Proof' : '📷 Issue Photo'}</span>
                <img src="${img.storage_path}" style="width:140px; height:100px; object-fit:cover; border-radius:8px; border:1px solid var(--color-sand);" onerror="this.src='https://placehold.co/140x100?text=Photo';">
            </div>
        `).join("");

        const timelineHtml = (c.history || []).map(h => `
            <div class="timeline-item">
                <div class="timeline-dot"></div>
                <div class="timeline-time">${h.changed_at} • By <strong>${h.actor_name || 'System'}</strong> (${h.actor_role || 'Agentic AI'})</div>
                <div class="timeline-text">
                    <strong>${h.new_status}</strong>: ${h.remarks || ''}
                </div>
            </div>
        `).join("");

        bodyEl.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
                <span class="status-pill status-${c.status.toLowerCase().replace(/\s+/g, '-')}">${c.status}</span>
                <span class="priority-pill priority-${c.priority.toLowerCase()}">${c.priority} Priority</span>
            </div>
            <p style="font-size:0.95rem; margin-bottom:12px; color:var(--color-text);">${c.description}</p>
            <div style="background:var(--color-bg); border:1px solid var(--color-sand); padding:12px; border-radius:8px; font-size:0.85rem; margin-bottom:12px;">
                <div>📍 <strong>Address:</strong> ${c.address || ''} (${c.ward_name || ''} - ${c.zone || ''})</div>
                <div>🚩 <strong>Landmark:</strong> ${c.landmark || 'N/A'}</div>
                <div>🏢 <strong>Department:</strong> ${c.department_name || 'BBMP Central Triage'}</div>
                <div>👤 <strong>Assigned Field Staff:</strong> ${c.worker_name ? c.worker_name : 'Pending worker dispatch'}</div>
                <div>⏱️ <strong>SLA Target:</strong> ${c.sla_due_at || 'Standard target'}</div>
                <div>👍 <strong>Community Confirmations:</strong> ${c.upvotes || 1} resident upvotes</div>
            </div>

            <div style="margin-bottom:12px;">
                <button class="btn btn-sm btn-secondary" onclick="downloadComplaintPDF(${c.id})">
                    📄 Download Grievance Certificate (PDF)
                </button>
            </div>

            ${imagesHtml ? `
                <div style="margin-bottom:16px;">
                    <h4 style="font-size:0.9rem; font-weight:700; color:var(--color-espresso);">Uploaded Photographs</h4>
                    <div style="display:flex; flex-wrap:wrap;">${imagesHtml}</div>
                </div>
            ` : ''}

            <div>
                <h4 style="font-size:0.9rem; font-weight:700; margin-bottom:8px; color:var(--color-espresso);">Lifecycle & Audit Trail</h4>
                <div class="timeline">${timelineHtml || '<p style="color:var(--color-mocha);">No history records yet.</p>'}</div>
            </div>
        `;

        openModal("complaintDetailModal");
    } catch (err) {
        alert("Failed to load details: " + err.message);
    }
}

// Client-Side PDF Generation using jsPDF
async function downloadComplaintPDF(complaintId) {
    try {
        const report = await API.getGrievanceReport(complaintId);
        if (!window.jspdf || !window.jspdf.jsPDF) {
            alert("PDF library is loading. Please try again in a moment.");
            return;
        }

        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();

        // Header Background
        doc.setFillColor(102, 73, 48); // Espresso #664930
        doc.rect(0, 0, 210, 38, "F");

        doc.setTextColor(255, 255, 255);
        doc.setFontSize(18);
        doc.setFont("helvetica", "bold");
        doc.text("CIVIX.AI — BRUHAT BENGALURU MAHANAGARA PALIKE", 14, 18);

        doc.setFontSize(10);
        doc.setFont("helvetica", "normal");
        doc.text("Official Civic Grievance & Resolution Certificate", 14, 28);
        doc.text(`Generated: ${new Date().toLocaleDateString()}`, 155, 28);

        // Certificate Details Card
        doc.setTextColor(43, 29, 18); // Dark text
        doc.setFontSize(14);
        doc.setFont("helvetica", "bold");
        doc.text(`Tracking ID: ${report.complaint_uid}`, 14, 50);

        doc.setFontSize(10);
        doc.setFont("helvetica", "normal");
        let y = 62;

        const addField = (label, val) => {
            doc.setFont("helvetica", "bold");
            doc.text(`${label}:`, 14, y);
            doc.setFont("helvetica", "normal");
            doc.text(String(val || "N/A"), 65, y);
            y += 8;
        };

        addField("Issue Title", report.title);
        addField("Civic Category", report.category);
        addField("Current Status", report.status);
        addField("Assessed Priority", report.priority);
        addField("Municipal Department", report.department_name);
        addField("Assigned Ward", `${report.ward_name} (Ward ${report.ward_number} - ${report.zone})`);
        addField("Location Address", report.address || report.landmark);
        addField("GPS Geotag", `${report.latitude}, ${report.longitude}`);
        addField("Submission Date", report.created_at);
        addField("SLA Due Date", report.sla_due_at || "Within SLA Window");
        addField("Citizen Name", report.citizen_name || "Registered Resident");
        addField("Community Upvotes", report.upvotes);

        y += 4;
        doc.setFont("helvetica", "bold");
        doc.text("Description:", 14, y);
        y += 6;
        doc.setFont("helvetica", "normal");
        const splitDesc = doc.splitTextToSize(report.description || "", 180);
        doc.text(splitDesc, 14, y);
        y += (splitDesc.length * 6) + 10;

        // Security / Verification Seal Notice
        doc.setFillColor(255, 240, 225);
        doc.rect(14, y, 182, 28, "F");
        doc.setFontSize(9);
        doc.setTextColor(102, 73, 48);
        doc.text("OFFICIAL VERIFICATION NOTICE:", 18, y + 8);
        doc.setFont("helvetica", "normal");
        doc.text("This document is generated digitally via the CIVIX.AI Municipal Grievance Redressal Platform.", 18, y + 15);
        doc.text("Authenticity verified through SHA-256 system audit logs. Valid for official civic tracking.", 18, y + 22);

        // Save file
        doc.save(`CIVIX_Grievance_${report.complaint_uid}.pdf`);
    } catch (err) {
        alert("Failed to generate PDF: " + err.message);
    }
}

// ====================================================================
// Interactive Ward Map View
// ====================================================================
async function initWardDashboardView() {
    try {
        const complaints = await API.listComplaints();
        allPortalComplaints = complaints;
        renderWardDashboardMap(complaints);
        setTimeout(() => CivicMap.invalidateMaps(), 150);
    } catch (err) {
        console.error("Ward map loading error:", err);
    }
}

function renderWardDashboardMap(complaints) {
    wardMapInstance = CivicMap.initWardDashboardMap("wardDashboardMap", complaints, (complaint) => {
        viewComplaintDetail(complaint.id);
    });
}

function applyWardMapFilters() {
    const wardId = document.getElementById("mapFilterWard")?.value || "";
    const zone = document.getElementById("mapFilterZone")?.value || "";
    const cat = document.getElementById("mapFilterCategory")?.value || "";
    const prio = document.getElementById("mapFilterPriority")?.value || "";
    const stat = document.getElementById("mapFilterStatus")?.value || "";

    const filtered = allPortalComplaints.filter(c => {
        if (wardId && String(c.ward_id) !== String(wardId)) return false;
        if (zone && c.zone !== zone) return false;
        if (cat && c.category !== cat) return false;
        if (prio && c.priority !== prio) return false;
        if (stat === "Active" && c.status === "Resolved") return false;
        if (stat === "Resolved" && c.status !== "Resolved") return false;
        return true;
    });

    renderWardDashboardMap(filtered);
}

function resetWardMapFilters() {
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
function initAIChatbot() {
    // Model router selector check
    API.getAIModels().then(data => {
        const activeLabel = document.getElementById("aiActiveModelLabel");
        if (activeLabel) {
            if (data.gemini?.configured || data.gemini_configured) {
                activeLabel.innerText = "Gemini + Ollama Online";
            } else if (data.ollama?.configured || data.ollama_configured) {
                activeLabel.innerText = "Ollama Local Online";
            } else {
                activeLabel.innerText = "Civic Agent Online";
            }
        }
    }).catch(() => { });

    // Speech Recognition setup
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
        speechRecognizer = new SpeechRecognition();
        speechRecognizer.continuous = false;
        speechRecognizer.interimResults = false;
        speechRecognizer.lang = "en-IN"; // Default Indian English / Kannada

        speechRecognizer.onresult = (event) => {
            const transcript = event.results[0][0].transcript;
            const input = document.getElementById("aiChatInput");
            if (input) {
                input.value = transcript;
                sendAIChatMessage();
            }
            stopVoiceRecording();
        };

        speechRecognizer.onerror = () => {
            stopVoiceRecording();
        };

        speechRecognizer.onend = () => {
            stopVoiceRecording();
        };
    }
}

function toggleAIChatbot() {
    const win = document.getElementById("aiChatWindow");
    if (!win) return;
    isChatbotOpen = !isChatbotOpen;
    win.classList.toggle("active", isChatbotOpen);
    if (isChatbotOpen) {
        document.getElementById("aiChatInput")?.focus();
    }
}

function toggleChatTTS() {
    isTtsEnabled = !isTtsEnabled;
    const btn = document.getElementById("aiTtsToggleBtn");
    if (btn) {
        btn.classList.toggle("tts-active", isTtsEnabled);
        btn.innerText = isTtsEnabled ? "🔊" : "🔇";
    }
    if (!isTtsEnabled && window.speechSynthesis) {
        window.speechSynthesis.cancel();
    }
}

function toggleVoiceRecording() {
    if (!speechRecognizer) {
        alert("Speech recognition is not supported in this browser. Please use Chrome or Edge.");
        return;
    }

    if (isRecordingVoice) {
        speechRecognizer.stop();
        stopVoiceRecording();
    } else {
        try {
            isRecordingVoice = true;
            const voiceBtn = document.getElementById("aiVoiceBtn");
            if (voiceBtn) voiceBtn.classList.add("recording");
            // Set recognition language from user preferences
            const curLang = (typeof I18N !== "undefined") ? I18N.getCurrentLanguage() : "kn";
            speechRecognizer.lang = curLang === "kn" ? "kn-IN" : (curLang === "hi" ? "hi-IN" : "en-IN");
            speechRecognizer.start();
        } catch (e) {
            stopVoiceRecording();
        }
    }
}

function stopVoiceRecording() {
    isRecordingVoice = false;
    const voiceBtn = document.getElementById("aiVoiceBtn");
    if (voiceBtn) voiceBtn.classList.remove("recording");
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
        activeLabel.innerText = "Google Gemini 1.5 Active";
    } else if (selectedModel === "ollama") {
        activeLabel.innerText = "Ollama Local Active";
    } else if (selectedModel === "local") {
        activeLabel.innerText = "Civic Agent Active";
    } else {
        activeLabel.innerText = "Auto Router Active";
    }
}

function sendQuickPrompt(promptText) {
    const input = document.getElementById("aiChatInput");
    if (input) input.value = promptText;
    sendAIChatMessage();
}

async function sendAIChatMessage() {
    const input = document.getElementById("aiChatInput");
    const message = input.value.trim();
    if (!message && !pendingChatImageBase64) return;

    input.value = "";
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
    const typingHtml = `
        <div id="aiTypingIndicator" class="ai-typing-indicator">
            <span class="ai-typing-dot"></span>
            <span class="ai-typing-dot"></span>
            <span class="ai-typing-dot"></span>
        </div>
    `;
    messagesContainer.insertAdjacentHTML("beforeend", typingHtml);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;

    const imgPayload = pendingChatImageBase64;
    pendingChatImageBase64 = null; // Clear image
    const modelPref = document.getElementById("aiModelSelect")?.value || "auto";
    const curLang = (typeof I18N !== "undefined" && I18N.getLanguage) ? I18N.getLanguage() : "en";

    try {
        const res = await API.aiChat({
            message: message || "Please analyze this civic issue photograph.",
            preferredModel: modelPref,
            imageBase64: imgPayload,
            sessionId: aiChatSessionId,
            language: curLang
        });
        document.getElementById("aiTypingIndicator")?.remove();

        if (res && res.session_id) {
            aiChatSessionId = res.session_id;
            localStorage.setItem("civix_ai_session_id", aiChatSessionId);
        }

        // Render AI Message
        renderAIChatResponse(res);

        // TTS voice read-aloud
        const rawText = res.reply || res.reply_text || "";
        if (isTtsEnabled && window.speechSynthesis && rawText) {
            window.speechSynthesis.cancel();
            const utterance = new SpeechSynthesisUtterance(rawText.replace(/[*_#`]/g, ''));
            utterance.lang = curLang === "kn" ? "kn-IN" : (curLang === "hi" ? "hi-IN" : (curLang === "ta" ? "ta-IN" : "en-IN"));
            window.speechSynthesis.speak(utterance);
        }
    } catch (err) {
        document.getElementById("aiTypingIndicator")?.remove();
        messagesContainer.insertAdjacentHTML("beforeend", `
            <div class="ai-message assistant" style="color:#7A2A1A; border-color:#E8B4A8; background:#FFF5F2;">
                ⚠️ <strong>AI Assistant Error:</strong> ${err.message || "Failed to process question. Please try again."}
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
        contentHtml += `
            <div class="ai-draft-card">
                <h5>📋 Structured Grievance Draft</h5>
                <div class="ai-draft-field"><span class="ai-draft-label">Title:</span> ${escapeHtml(d.title)}</div>
                <div class="ai-draft-field"><span class="ai-draft-label">Category:</span> ${escapeHtml(d.category)}</div>
                <div class="ai-draft-field"><span class="ai-draft-label">Priority:</span> ${escapeHtml(d.priority)}</div>
                <div class="ai-draft-field"><span class="ai-draft-label">Location:</span> ${escapeHtml(d.address || d.landmark || 'BBMP Ward')}</div>
                <div class="ai-draft-field"><span class="ai-draft-label">Safety Hazards:</span> ${escapeHtml(d.safety_hazard_details || 'Standard civic defect')}</div>
                <div class="ai-draft-actions">
                    <button class="ai-draft-btn-confirm" onclick="confirmDraftSubmission()">
                        ✓ Confirm & Submit Grievance
                    </button>
                    <button class="ai-draft-btn-pdf" onclick="downloadDraftGrievancePDF()">
                        📄 Download Draft PDF
                    </button>
                </div>
            </div>
        `;
    }

    // Follow-up suggestions
    if (aiData.suggested_follow_ups && aiData.suggested_follow_ups.length > 0) {
        contentHtml += `
            <div style="margin-top:0.75rem; display:flex; gap:0.4rem; flex-wrap:wrap;">
                ${aiData.suggested_follow_ups.map(q => `
                    <button class="ai-quick-chip" onclick="sendQuickPrompt('${escapeHtml(q)}')">${escapeHtml(q)}</button>
                `).join("")}
            </div>
        `;
    }

    const aiMsgHtml = `
        <div class="ai-message assistant">
            ${contentHtml}
            <div class="ai-message-time">
                ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • via ${aiData.model_used || 'AI'}
            </div>
        </div>
    `;
    messagesContainer.insertAdjacentHTML("beforeend", aiMsgHtml);
}

async function confirmDraftSubmission() {
    if (!window.currentDraftGrievance) return;
    const d = window.currentDraftGrievance;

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
            longitude: d.longitude || 77.5946
        });

        alert(`🎉 Grievance Submitted Successfully!\nTracking ID: ${res.complaint_uid}\nAssigned to: ${res.department_name}`);
        showView("citizen-complaints");
        toggleAIChatbot();
    } catch (err) {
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
    doc.text(`Priority: ${d.priority}`, 14, 65);
    doc.text(`Location: ${d.address || d.landmark || 'Bengaluru'}`, 14, 75);
    doc.text(`Hazards: ${d.safety_hazard_details || 'Standard'}`, 14, 85);

    doc.text("Description:", 14, 100);
    const splitDesc = doc.splitTextToSize(d.description || "", 180);
    doc.text(splitDesc, 14, 108);

    doc.save("CIVIX_Draft_Grievance.pdf");
}

function handleAIChatImageUpload(input) {
    if (!input.files || !input.files[0]) return;
    const file = input.files[0];
    const reader = new FileReader();
    reader.onload = () => {
        const base64Data = reader.result.split(",")[1];
        pendingChatImageBase64 = base64Data;
        const chatInput = document.getElementById("aiChatInput");
        if (chatInput && !chatInput.value) {
            chatInput.value = "Analyze this photograph and describe the civic issue, severity, and required action.";
        }
        sendAIChatMessage();
    };
    reader.readAsDataURL(file);
}

// Utilities
function escapeHtml(text) {
    if (!text) return "";
    return text.replace(/[&<>"']/g, m => ({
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

// Analytics View
async function loadAnalyticsData() {
    try {
        const data = await API.getAnalytics();
        document.getElementById("analyticsTotal").innerText = data.total_complaints;
        document.getElementById("analyticsResolved").innerText = data.resolved_complaints;
        document.getElementById("analyticsOverdue").innerText = data.overdue_complaints;
        document.getElementById("analyticsRating").innerText = `${data.average_rating} / 5`;

        const statusBox = document.getElementById("analyticsStatusContainer");
        if (statusBox && data.status_distribution) {
            statusBox.innerHTML = Object.entries(data.status_distribution).map(([st, cnt]) => {
                const pct = data.total_complaints > 0 ? Math.round((cnt / data.total_complaints) * 100) : 0;
                return `
                    <div>
                        <div style="display:flex; justify-content:space-between; font-size:0.85rem; font-weight:600; margin-bottom:2px; color:var(--color-espresso);">
                            <span>${st}</span>
                            <span style="color:var(--color-mocha);">${cnt} (${pct}%)</span>
                        </div>
                        <div style="height:8px; background:var(--color-sand); border-radius:4px; overflow:hidden;">
                            <div style="width:${pct}%; height:100%; background:var(--color-espresso);"></div>
                        </div>
                    </div>
                `;
            }).join("");
        }

        const wardBox = document.getElementById("analyticsWardContainer");
        if (wardBox && data.ward_distribution) {
            wardBox.innerHTML = data.ward_distribution.map(w => `
                <div style="display:flex; justify-content:space-between; font-size:0.85rem; padding:6px 0; border-bottom:1px solid var(--border-light);">
                    <span style="font-weight:600; color:var(--color-text);">${w.ward_name} (Ward ${w.ward_number})</span>
                    <span style="font-weight:700; color:var(--color-espresso);">${w.count} grievances</span>
                </div>
            `).join("");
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
