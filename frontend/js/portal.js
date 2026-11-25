/**
 * CIVIX.AI — Civic Portal Master Controller
 * Manages role views, AI live triaging, interactive maps, dispatching, and resolution workflows.
 * Neutral Elegance Theme per UI/UX Specification v1.0
 */

let currentUser = null;
let allWards = [];
let allDepartments = [];
let allWorkers = [];
let activeDuplicate = null;
let aiDebounceTimer = null;

document.addEventListener("DOMContentLoaded", async () => {
    currentUser = API.getUser();
    if (!currentUser) {
        window.location.href = "login.html";
        return;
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
            { id: "citizen-complaints", label: t("tabMyComplaints"), icon: "📋" },
            { id: "citizen-new", label: t("tabNewComplaint"), icon: "➕" },
            { id: "public-map", label: t("tabWardMap"), icon: "🗺️", isAction: () => window.location.href = "index.html#hotspots-section" }
        ];
    } else if (currentUser.role === "field_worker") {
        items = [
            { id: "worker-tasks", label: t("tabFieldTasks"), icon: "🛠️" },
            { id: "public-map", label: t("tabWardMap"), icon: "🗺️", isAction: () => window.location.href = "index.html#hotspots-section" }
        ];
    } else {
        // Administrator and Department Officer
        items = [
            { id: "admin-triage", label: t("tabTriageQueue"), icon: "⚡" },
            { id: "analytics", label: t("tabAnalytics"), icon: "📊" },
            { id: "audit-logs", label: t("tabAuditLogs"), icon: "📜" },
            { id: "public-map", label: t("tabWardMap"), icon: "🗺️", isAction: () => window.location.href = "index.html#hotspots-section" }
        ];
    }

    if (navItems) {
        navItems.innerHTML = items.map(it => `
            <div id="nav-btn-${it.id}" class="sidebar-nav-item" onclick="${it.isAction ? 'navigateToExternal(' + it.isAction.toString() + ')' : "showView('" + it.id + "')"}">
                <span>${it.icon}</span>
                <span>${it.label}</span>
            </div>
        `).join("");
    }
}

function navigateToExternal(fn) {
    if (typeof fn === "function") fn();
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
        }, 100);
    } else if (viewId === "admin-triage") {
        loadAdminComplaints();
    } else if (viewId === "worker-tasks") {
        loadWorkerTasks();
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
            (pos) => {
                const lat = pos.coords.latitude;
                const lng = pos.coords.longitude;
                CivicMap.setPickerLocation(lat, lng);
                document.getElementById("geoCoordsDisplay").innerText = `GPS: ${lat.toFixed(6)}, ${lng.toFixed(6)} (Detected)`;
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
        if (statusEl) statusEl.innerText = t("aiAnalyzing");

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

            // Duplicate Detection Alert (Section 19.5 Step 5)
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

// Photo Upload & Heuristic CV Analysis
async function handlePhotoUploadPreview(input) {
    if (!input.files || !input.files[0]) return;
    const file = input.files[0];
    const previewEl = document.getElementById("photoAnalysisPreview");

    previewEl.innerHTML = `<em>Analyzing image with computer vision heuristics...</em>`;
    try {
        const analysis = await API.analyzeImage(file);
        previewEl.innerHTML = `
            <span style="color:var(--color-espresso); font-weight:700;">🔍 CV Detection:</span> 
            Suggested: <strong>${analysis.visual_classification}</strong> • 
            Tags: [${(analysis.visual_tags || []).join(', ')}] • 
            Severity: <strong>${analysis.visual_severity_assessment}</strong> (${analysis.file_size_kb} KB)
        `;
    } catch {
        previewEl.innerHTML = `Photo attached: ${file.name} (${Math.round(file.size / 1024)} KB)`;
    }
}

// Citizen New Complaint Submission (Success Screen per Section 19.11)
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

        // Success messaging per Section 19.11: complaint ID, category, location, and next steps
        alert(
            `✅ Grievance Registered Successfully!\n\n` +
            `• Tracking ID: ${complaint.complaint_uid}\n` +
            `• Category: ${complaint.category}\n` +
            `• Priority: ${complaint.priority} (${complaint.sla_due_at ? 'Target: ' + complaint.sla_due_at : 'SLA active'})\n` +
            `• Department: ${complaint.department_name || 'BBMP Central Triage'}\n\n` +
            `Next Steps: Municipal AI agents will dispatch field teams. You can track live progress from your dashboard.`
        );
        document.getElementById("newComplaintForm").reset();
        showView("citizen-complaints");
    } catch (err) {
        alert("Submission failed: " + err.message);
    } finally {
        btn.disabled = false;
        btn.innerText = t("btnSubmitComplaint");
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
                    <div style="display:flex; gap:0.4rem;">
                        <button class="btn btn-sm btn-outline-primary" onclick="viewComplaintDetail(${c.id})">Details</button>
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
// Field Worker View (Section 19.6 & 19.11)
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

        container.innerHTML = tasks.map(t => `
            <div class="card" style="border-left:4px solid ${t.priority === 'Urgent' ? '#7A2A1A' : '#664930'};">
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
                </div>
                <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
                    ${t.status === "Assigned" ? `
                        <button class="btn btn-sm btn-primary" onclick="updateWorkerStatus(${t.id}, 'In Progress')">
                            ▶️ Start Work (In Progress)
                        </button>
                    ` : ''}
                    ${t.status === "In Progress" || t.status === "Assigned" ? `
                        <button class="btn btn-sm btn-accent" onclick="openProofModal(${t.id})">
                            📸 Upload Proof & Resolve
                        </button>
                    ` : ''}
                    <button class="btn btn-sm btn-secondary" onclick="viewComplaintDetail(${t.id})">Full Details</button>
                </div>
            </div>
        `).join("");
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
        // Upload photo
        await API.uploadComplaintImage(id, photoInput.files[0], "resolution_proof");
        // Transition status to Resolved
        await API.updateComplaintStatus(id, "Resolved", `Work completed by field specialist. Proof photo attached. Remarks: ${remarks}`);
        alert("Completion proof uploaded! Issue marked as Resolved.");
        closeModal("workerProofModal");
        loadWorkerTasks();
    } catch (err) {
        alert("Failed to submit resolution proof: " + err.message);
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
// Complaint Detail Modal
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
                <div>👤 <strong>Assigned Field Staff:</strong> ${c.worker_name ? c.worker_name + ' (' + (c.worker_phone || '') + ')' : 'Pending worker dispatch'}</div>
                <div>⏱️ <strong>SLA Target:</strong> ${c.sla_due_at || 'Standard target'}</div>
                <div>👍 <strong>Community Confirmations:</strong> ${c.upvotes || 1} resident upvotes</div>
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

// ====================================================================
// Analytics View
// ====================================================================
async function loadAnalyticsData() {
    try {
        const data = await API.getAnalytics();
        document.getElementById("analyticsTotal").innerText = data.total_complaints;
        document.getElementById("analyticsResolved").innerText = data.resolved_complaints;
        document.getElementById("analyticsOverdue").innerText = data.overdue_complaints;
        document.getElementById("analyticsRating").innerText = `${data.average_rating} / 5`;

        // Render Status Progress Bars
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

        // Render Ward Distribution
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

// ====================================================================
// Audit Logs View
// ====================================================================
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
        await API.login(email, password);
        window.location.reload();
    } catch (err) {
        alert("Role switch failed: " + err.message);
    }
}

function handleLogout() {
    API.clearToken();
    window.location.href = "login.html";
}
