/**
 * Public Landing Page Logic.
 * Loads real departments, status definitions, and live summary counts only.
 * Renders detailed civic category guidance and the signature Civic Case File
 * lookup view with zero invented statistics or private citizen data.
 */
const CATEGORY_GUIDANCE = {
    "Potholes & Road Damage": {
        description: "Covers structural defects and surface damage on public roads, junctions, and pedestrian pathways that affect safe movement.",
        examples: "Potholes, sunken road patches, cracked asphalt, damaged speed breakers, broken footpaths, or road cave-ins.",
        supporting: "Exact street name or cross road, nearby landmark, approximate size/hazard description, and a clear daylight photograph."
    },
    "Garbage Accumulation": {
        description: "Covers solid waste collection gaps and improper dumping in public areas, streets, and community collection points.",
        examples: "Uncollected household waste piles, overflowing public bins, construction debris dumped roadside, or irregular pickup.",
        supporting: "Location of the waste pile or bin, how long it has remained uncollected, and a photo showing the affected area."
    },
    "Broken Streetlights & Electrical": {
        description: "Covers non-functional public street lighting and visible electrical hazards connected to civic lighting infrastructure.",
        examples: "Dark street segments, flickering or broken streetlight lamps, damaged pole wiring, or hanging cables posing risk.",
        supporting: "Road/cross-road location, approximate pole number if visible, time observed, and emergency flag if live wires are exposed."
    },
    "Blocked Drainage & Sewage": {
        description: "Covers stormwater drains, underground sewers, and street-level water channels experiencing blockage, overflow, or damage.",
        examples: "Overflowing sewage lines, clogged roadside drains, waterlogging after rain, or missing/damaged manhole covers.",
        supporting: "Precise spot and nearest landmark, whether sewage is overflowing onto the road, and emergency flag for open manholes."
    },
    "Water Leakage & Supply": {
        description: "Covers public drinking water supply interruptions, pipeline bursts, and visible leakage from municipal water lines.",
        examples: "Burst water mains, continuous pipe leakage, low or irregular water supply, or damaged public taps and valves.",
        supporting: "Street and ward details, whether clean water is actively wasting, and a clear photograph if the leak is visible."
    },
    "Public Health & Sanitation": {
        description: "Covers hygiene, cleanliness, and vector-control concerns in shared public spaces that may affect community health.",
        examples: "Stagnant water breeding sites, unclean public areas or toilets, dead animal disposal needs, or foul odour sources.",
        supporting: "Specific public spot or locality, duration of the sanitation issue, and any immediate health concern for nearby residents."
    }
};

document.addEventListener("DOMContentLoaded", () => {
    syncAuthNav();
    loadPublicSummary();
    loadDepartmentsDirectory();
    loadSystemFooter();
    renderStatusLegend();

    const params = new URLSearchParams(window.location.search);
    const ref = params.get("track");
    if (ref) {
        const input = document.getElementById("trackInput");
        if (input) input.value = ref;
        lookupCase(ref);
    }
});

function syncAuthNav() {
    const user = API.getUser();
    if (user && API.getToken()) {
        const reg = document.getElementById("navRegisterLink");
        const sign = document.getElementById("navSignInBtn");
        if (reg) reg.style.display = "none";
        if (sign) {
            sign.textContent = "Open workspace";
            sign.href = "portal.html";
        }
    }
}

function renderStatusLegend() {
    const host = document.getElementById("landingStatusLegend");
    if (host) host.innerHTML = UI.statusLegendHtml();
}

async function loadPublicSummary() {
    const el = document.getElementById("liveSummaryStrip");
    if (!el) return;
    try {
        const s = await API.getPublicSummary();
        el.textContent = `Live portal record counts: ${s.total_complaints} recorded · ${s.pending_complaints} pending · ${s.in_progress_complaints} in progress · ${s.resolved_complaints} resolved`;
    } catch {
        el.textContent = "";
    }
}

async function loadSystemFooter() {
    const el = document.getElementById("footerSystemInfo");
    if (!el) return;
    try {
        const h = await API.getHealth();
        el.textContent = `Database: ${h.database.db_backend} · Triage: ${h.ai.gemini_configured ? "Gemini + Local ML" : "Local ML"}`;
    } catch {
        el.textContent = "";
    }
}

async function loadDepartmentsDirectory() {
    const container = document.getElementById("publicDeptList");
    if (!container) return;
    try {
        const depts = await API.getDepartments();
        if (!depts.length) {
            container.innerHTML = `<p class="text-muted mt-3">No departments have been configured yet.</p>`;
            return;
        }
        container.innerHTML = depts.map(d => {
            const g = CATEGORY_GUIDANCE[d.category_name] || {
                description: "Civic issues handled under this department's designated service scope.",
                examples: "Report verifiable public-service problems relevant to this category.",
                supporting: "Accurate location, ward, description, and optional photo evidence."
            };
            const ic = UI.categoryIconName(d.category_name);
            const cc = UI.categoryColorClass(d.category_name);
            return `
                <article class="category-card ${cc}">
                    <div class="category-card-head">
                        <span class="category-icon-box" aria-hidden="true">${UI.icon(ic, "icon-lg")}</span>
                        <div>
                            <h3 style="font-size:15px; line-height:20px;">${UI.escape(d.category_name)}</h3>
                            <div class="text-sm text-muted">Responsible department: ${UI.escape(d.name)}</div>
                        </div>
                    </div>
                    <p>${UI.escape(g.description)}</p>
                    <div class="category-meta">
                        <div><strong>Examples of reportable issues:</strong> ${UI.escape(g.examples)}</div>
                        <div><strong>Helpful supporting details:</strong> ${UI.escape(g.supporting)}</div>
                    </div>
                </article>`;
        }).join("");
    } catch (err) {
        container.innerHTML = `
            <div class="banner banner-error mt-3" style="grid-column:1/-1;">
                ${UI.icon("alert")}
                <div>
                    <p>${UI.escape(err.message)}</p>
                    <button type="button" class="btn btn-sm btn-secondary mt-2" onclick="loadDepartmentsDirectory()">Retry</button>
                </div>
            </div>`;
    }
}

function handleTrackSubmit(e) {
    e.preventDefault();
    const uid = (document.getElementById("trackInput")?.value || "").trim().toUpperCase();
    const errBox = document.getElementById("trackError");
    if (!uid) {
        errBox.style.display = "block";
        errBox.innerHTML = `<div class="field-error">${UI.icon("alert")}<span>Enter a complaint reference ID to search.</span></div>`;
        return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set("track", uid);
    window.history.replaceState({}, "", url);
    lookupCase(uid);
}

async function lookupCase(uid) {
    const btn = document.getElementById("trackBtn");
    const errBox = document.getElementById("trackError");
    const out = document.getElementById("trackResult");

    errBox.style.display = "none";
    out.style.display = "block";
    out.innerHTML = UI.skeletonCase();
    UI.setButtonLoading(btn, true, "Looking up...");

    try {
        const c = await API.trackComplaint(uid);
        const statusInfo = (UI.STATUS_MEANINGS || []).find(s => s.status === c.status);
        out.innerHTML = `
            <div class="panel panel-pad">
                ${UI.caseHeader(c)}
                ${statusInfo ? `
                    <div class="context-note mb-4">
                        <strong>Current status (${UI.escape(c.status)}):</strong> ${UI.escape(statusInfo.text)}
                    </div>` : ""}
                <div class="mb-4">
                    <h3 class="mb-2">Complaint Description</h3>
                    <p>${UI.escape(c.description)}</p>
                </div>
                <dl class="dl-grid mb-6">
                    <div class="dl-item"><dt>Reference Number</dt><dd class="mono">${UI.escape(c.complaint_uid)}</dd></div>
                    <div class="dl-item"><dt>Submission Date</dt><dd class="mono">${UI.formatDate(c.created_at)}</dd></div>
                    <div class="dl-item"><dt>Category</dt><dd>${UI.escape(c.category)}</dd></div>
                    <div class="dl-item"><dt>Assigned Department</dt><dd>${UI.escape(c.department_name || "Awaiting assignment")}</dd></div>
                    <div class="dl-item"><dt>Ward / Area</dt><dd>${UI.escape(c.ward_name || "—")}</dd></div>
                    <div class="dl-item"><dt>Address</dt><dd>${UI.escape(c.address || "—")}</dd></div>
                </dl>
                ${c.resolution_notes ? `
                    <div class="banner banner-success mb-6">
                        ${UI.icon("checkCircle")}
                        <div>
                            <div class="fw-600 text-sm mb-1">Public Resolution Note</div>
                            <div>${UI.escape(c.resolution_notes)}</div>
                        </div>
                    </div>` : ""}
                <div>
                    <h3 class="mb-2">Status History &amp; Department Remarks</h3>
                    <p class="text-sm text-muted mb-3">Chronological log of every recorded status update and public remark for this reference number.</p>
                    ${UI.timeline(c.timeline || [])}
                </div>
            </div>`;
    } catch (err) {
        out.style.display = "none";
        errBox.style.display = "block";
        errBox.innerHTML = `
            <div class="banner banner-error">
                ${UI.icon("alert")}
                <div>
                    <p>${UI.escape(err.message)}</p>
                    <button type="button" class="btn btn-sm btn-secondary mt-2" onclick="lookupCase('${UI.escape(uid)}')">Retry</button>
                </div>
            </div>`;
    } finally {
        UI.setButtonLoading(btn, false);
    }
}
