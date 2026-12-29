/**
 * CivicCase Role-Based Portal Application.
 * - Citizen: top nav, spacious dashboard, guided submission (What/Where/Evidence/Review), case file.
 * - Staff: 240px sidebar (drawer on mobile), Mine vs Department queue, two-column sticky action case file.
 * - Admin: 240px sidebar, unassigned/ageing oversight, sortable workload bars + table alternative, CRUD drawers.
 * Preserves all existing FastAPI REST contracts and URL-synced filters.
 */
const state = {
    user: null,
    view: "",
    caseId: null,
    wards: [],
    departments: [],
    workers: [],
    users: [],
    complaints: [],
    aiResult: null,
    aiStatus: null,
    photoFile: null,
    photoDataUrl: "",
    imageAnalysis: null,
    statusDrafts: {}, // preserves unsaved resolution notes if save fails
    barSort: "open", // "open" | "total" | "name"
    showBarTable: false,
    page: 1,
    pageSize: 12,
    confirmCallback: null
};

const ROLE_NAMES = {
    citizen: "Citizen",
    department_officer: "Department Officer",
    field_worker: "Field Staff",
    administrator: "Administrator"
};

const STATUS_OPTIONS = ["Submitted", "Pending", "Under Review", "Assigned", "In Progress", "Resolved", "Rejected"];
const CATEGORY_OPTIONS = [
    "Garbage Accumulation",
    "Potholes & Road Damage",
    "Broken Streetlights & Electrical",
    "Blocked Drainage & Sewage",
    "Water Leakage & Supply",
    "Public Health & Sanitation"
];

let aiTimer = null;

// ---------------- Boot & Routing ----------------
document.addEventListener("DOMContentLoaded", async () => {
    if (!API.getToken()) {
        const next = encodeURIComponent(window.location.pathname.split("/").pop() + window.location.search);
        window.location.href = `login.html?next=${next}`;
        return;
    }

    try {
        state.user = await API.getMe();
        API.setUser(state.user);
    } catch (err) {
        if (err.offline) {
            renderOfflineError("Could not verify your session because the server is unreachable.");
            return;
        }
        API.clearToken();
        const next = encodeURIComponent(window.location.pathname.split("/").pop() + window.location.search);
        window.location.href = `login.html?expired=1&next=${next}`;
        return;
    }

    await loadReferenceData();
    mountShell();

    const params = new URLSearchParams(window.location.search);
    const reqView = params.get("view");
    const reqCase = params.get("id");

    if (reqCase) {
        openCaseView(Number(reqCase), false);
    } else if (reqView) {
        navigate(reqView, {}, false);
    } else {
        navigate(defaultViewForRole(), {}, false);
    }

    window.addEventListener("popstate", () => {
        const p = new URLSearchParams(window.location.search);
        if (p.get("id")) openCaseView(Number(p.get("id")), false);
        else navigate(p.get("view") || defaultViewForRole(), {}, false);
    });
});

function defaultViewForRole() {
    if (state.user.role === "citizen") return "dashboard";
    if (state.user.role === "administrator") return "admin-overview";
    return "staff-dashboard";
}

function isStaff() {
    return state.user.role === "department_officer" || state.user.role === "field_worker";
}

function isAdmin() {
    return state.user.role === "administrator";
}

async function loadReferenceData() {
    try {
        const [wards, depts] = await Promise.all([API.getWards(), API.getDepartments()]);
        state.wards = wards;
        state.departments = depts;
        if (isAdmin() || state.user.role === "department_officer") {
            state.workers = await API.getWorkers();
        }
    } catch (err) {
        UI.toast(err.message, "error");
    }
}

function getQueryParam(key, fallback = "") {
    return new URLSearchParams(window.location.search).get(key) ?? fallback;
}

function updateUrl(params = {}, replace = false) {
    const url = new URL(window.location.href);
    url.search = "";
    Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
    });
    if (replace) window.history.replaceState({}, "", url);
    else window.history.pushState({}, "", url);
}

function logout() {
    API.clearToken();
    window.location.href = "login.html";
}

// ---------------- Shells ----------------
function brandMarkup() {
    return `
        <a href="index.html" class="brand">
            <span class="brand-mark" aria-hidden="true">
                <svg class="icon icon-lg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M3 21h18"/>
                    <path d="M5 21V9l7-4 7 4v12"/>
                    <line x1="9" y1="21" x2="9" y2="13"/>
                    <line x1="15" y1="21" x2="15" y2="13"/>
                    <line x1="9" y1="13" x2="15" y2="13"/>
                </svg>
            </span>
            <span>
                CivicCase
                <span class="brand-sub">${UI.escape(ROLE_NAMES[state.user.role] || state.user.role)}</span>
            </span>
        </a>`;
}

function navItemsForRole() {
    if (state.user.role === "citizen") {
        return [
            { view: "dashboard", label: "Dashboard", icon: "home" },
            { view: "complaints", label: "My complaints", icon: "list" },
            { view: "new", label: "Report an issue", icon: "plus" }
        ];
    }
    if (isAdmin()) {
        return [
            { group: "Oversight", items: [
                { view: "admin-overview", label: "Overview", icon: "chart" },
                { view: "admin-complaints", label: "All complaints", icon: "list" },
                { view: "admin-emergency", label: "Emergency queue", icon: "alert", attention: true }
            ]},
            { group: "Directory", items: [
                { view: "admin-users", label: "Users", icon: "users" },
                { view: "admin-departments", label: "Departments", icon: "building" }
            ]}
        ];
    }
    return [
        { group: "Work queue", items: [
            { view: "staff-dashboard", label: "Dashboard", icon: "home" },
            { view: "staff-queue", label: "Queue", icon: "inbox" },
            { view: "staff-emergency", label: "Emergency", icon: "alert", attention: true }
        ]}
    ];
}

function mountShell() {
    const root = document.getElementById("portalRoot");
    if (state.user.role === "citizen") {
        const items = navItemsForRole();
        root.innerHTML = `
            <header class="topbar">
                ${UI.tricolourBar()}
                <div class="wrap-public topbar-inner">
                    ${brandMarkup()}
                    <nav class="topnav" aria-label="Citizen navigation">
                        ${items.map(it => `<button type="button" class="nav-item" data-nav="${it.view}" onclick="navigate('${it.view}')">${UI.icon(it.icon)}<span>${it.label}</span></button>`).join("")}
                        <span class="nav-sep" aria-hidden="true"></span>
                        <span class="text-sm fw-500" style="padding:0 6px;">${UI.escape(state.user.name)}</span>
                        <button type="button" class="btn btn-sm btn-secondary" onclick="logout()">${UI.icon("logout")}Sign out</button>
                    </nav>
                </div>
            </header>
            <main id="workspaceMain" class="citizen-main"></main>`;
    } else {
        const groups = navItemsForRole();
        const linksHtml = groups.map(g => `
            <div>
                <div class="sidebar-group-title">${g.group}</div>
                ${g.items.map(it => `
                    <button type="button" class="sidebar-link ${it.attention ? "is-attention" : ""}" data-nav="${it.view}" onclick="navigate('${it.view}'); UI.closeOverlay('mobileNavDrawer');">
                        ${UI.icon(it.icon)}<span>${it.label}</span>
                    </button>`).join("")}
            </div>
        `).join("");

        root.innerHTML = `
            <div class="app-shell">
                <aside class="sidebar" aria-label="Sidebar navigation">
                    ${brandMarkup()}
                    ${linksHtml}
                    <div class="sidebar-footer">
                        <div class="fw-600">${UI.escape(state.user.name)}</div>
                        <div class="text-muted">${UI.escape(state.user.department_name || ROLE_NAMES[state.user.role])}</div>
                        <button type="button" class="btn btn-sm btn-secondary mt-3" style="width:100%;" onclick="logout()">${UI.icon("logout")}Sign out</button>
                    </div>
                </aside>
                <div class="shell-content">
                    ${UI.tricolourBar()}
                    <header class="shell-topbar">
                        <div class="row-gap">
                            <button type="button" class="btn btn-sm btn-secondary mobile-menu-btn" onclick="UI.openOverlay('mobileNavDrawer')" aria-label="Open menu">${UI.icon("menu")}Menu</button>
                            <span class="text-sm text-muted" id="shellTopLabel">${UI.escape(state.user.department_name || "Administration")}</span>
                        </div>
                        <a href="index.html" class="btn btn-sm btn-tertiary">Public portal</a>
                    </header>
                    <main id="workspaceMain" class="shell-main"></main>
                </div>
            </div>`;
        document.getElementById("mobileNavLinks").innerHTML = linksHtml + `
            <div class="mt-6" style="border-top:1px solid var(--border); padding-top:12px;">
                <button type="button" class="btn btn-secondary" style="width:100%;" onclick="logout()">${UI.icon("logout")}Sign out</button>
            </div>`;
    }
}

function highlightNav(view) {
    document.querySelectorAll("[data-nav]").forEach(el => {
        el.classList.toggle("active", el.dataset.nav === view);
    });
}

function guardRole(view) {
    const citizenViews = ["dashboard", "complaints", "new"];
    const staffViews = ["staff-dashboard", "staff-queue", "staff-emergency"];
    const adminViews = ["admin-overview", "admin-complaints", "admin-emergency", "admin-users", "admin-departments"];
    if (citizenViews.includes(view) && state.user.role !== "citizen") return false;
    if (staffViews.includes(view) && !isStaff()) return false;
    if (adminViews.includes(view) && !isAdmin()) return false;
    return true;
}

function navigate(view, extraParams = {}, pushHistory = true) {
    state.view = view;
    state.caseId = null;
    state.page = 1;

    if (pushHistory) {
        updateUrl({ view, ...extraParams });
    }
    highlightNav(view);

    if (!guardRole(view)) {
        renderErrorPage(403, "Access denied", "Your account role does not have permission to view this section.");
        return;
    }

    switch (view) {
        case "dashboard": return renderCitizenDashboard();
        case "complaints": return renderCitizenComplaints();
        case "new": return renderSubmitComplaint();
        case "staff-dashboard": return renderStaffDashboard();
        case "staff-queue": return renderStaffQueue(false);
        case "staff-emergency": return renderStaffQueue(true);
        case "admin-overview": return renderAdminOverview();
        case "admin-complaints": return renderAdminComplaints(false);
        case "admin-emergency": return renderAdminComplaints(true);
        case "admin-users": return renderAdminUsers();
        case "admin-departments": return renderAdminDepartments();
        default: return renderErrorPage(404, "Page not found", "The requested workspace view does not exist.");
    }
}

function renderErrorPage(code, title, msg) {
    document.getElementById("workspaceMain").innerHTML = `
        <div class="empty-state mt-6" style="max-width:520px; margin:48px auto;">
            <span class="mono text-sm text-muted">HTTP ${code}</span>
            <h2 class="mt-2 mb-2">${UI.escape(title)}</h2>
            <p>${UI.escape(msg)}</p>
            <button type="button" class="btn btn-primary" onclick="navigate('${defaultViewForRole()}')">Return to dashboard</button>
        </div>`;
}

function renderOfflineError(msg, retryFnName = "") {
    const target = document.getElementById("workspaceMain") || document.getElementById("portalRoot");
    target.innerHTML = `
        <div class="banner banner-error mt-4">
            ${UI.icon("alert")}
            <div>
                <div class="fw-600 mb-1">Connection problem</div>
                <p>${UI.escape(msg)}</p>
                <button type="button" class="btn btn-sm btn-secondary mt-2" onclick="${retryFnName ? retryFnName + "()" : "location.reload()"}">Retry</button>
            </div>
        </div>`;
}

// ====================================================================
// CITIZEN: DASHBOARD (All Community Complaints + Personal Summary Strip)
// ====================================================================
let communityComplaintsCache = [];

async function renderCitizenDashboard() {
    const main = document.getElementById("workspaceMain");
    main.innerHTML = UI.skeletonTable(6, 5);
    try {
        const summary = await API.getComplaintSummary();
        let publicAll = [];
        let publicSummary = {
            total_complaints: summary.total,
            pending_complaints: summary.pending,
            in_progress_complaints: summary.in_progress,
            resolved_complaints: summary.resolved
        };
        let fallbackNotice = "";

        try {
            const [pa, ps] = await Promise.all([
                API.listPublicComplaints({ limit: 100 }),
                API.getPublicSummary()
            ]);
            publicAll = pa || [];
            if (ps) publicSummary = ps;
        } catch (pubErr) {
            if (pubErr.status === 404) {
                // Gracefully handle a backend server started before /api/public/complaints was added
                publicAll = await API.listComplaints().catch(() => []);
                fallbackNotice = "Your running backend needs a quick restart (Ctrl+C, then run python backend\\run_backend.py) to enable the all-community complaints endpoint. Showing your own submitted complaints for now.";
            } else {
                throw pubErr;
            }
        }

        communityComplaintsCache = publicAll;
        const firstName = (state.user.name || "Citizen").split(" ")[0];

        main.innerHTML = `
            <div class="page-header">
                <div>
                    <h1>Welcome back, ${UI.escape(firstName)}</h1>
                    <p>Community civic complaint registry and summary of your submitted grievances.</p>
                </div>
                <div class="row-gap">
                    <button type="button" class="btn btn-secondary btn-touch" onclick="navigate('complaints')">${UI.icon("list")}My complaints (${summary.total})</button>
                    <button type="button" class="btn btn-primary btn-touch" onclick="navigate('new')">${UI.icon("plus")}Report an issue</button>
                </div>
            </div>

            ${fallbackNotice ? `<div class="banner banner-warning">${UI.icon("alert")}<span>${UI.escape(fallbackNotice)}</span></div>` : ""}

            <div class="kpi-section-label">Your submitted complaint summary</div>
            <div class="kpi-grid" aria-label="Your submitted complaint counts">
                ${UI.kpiCard("Total submitted", summary.total, "blue", "file")}
                ${UI.kpiCard("Pending / assigned", summary.pending, "amber", "clock")}
                ${UI.kpiCard("In progress", summary.in_progress, "teal", "search")}
                ${UI.kpiCard("Resolved", summary.resolved, "green", "checkCircle")}
                ${UI.kpiCard("Emergency", summary.emergency || 0, "red", "alert")}
            </div>

            <div class="context-note">
                <strong>Dashboard view:</strong> Showing <strong>all community complaints</strong> recorded in the portal (without private citizen names, emails, or phone numbers) so residents can stay informed about local issues.
                To view, filter, or open full details for only your own submitted complaints, open <strong>My complaints</strong>.
            </div>

            <section class="mb-6">
                <div class="section-head">
                    <div>
                        <h2>All community complaints (${communityComplaintsCache.length})</h2>
                        <p class="text-sm text-muted">Portal totals: ${publicSummary.total_complaints} recorded · ${publicSummary.pending_complaints} pending · ${publicSummary.in_progress_complaints} in progress · ${publicSummary.resolved_complaints} resolved. Select any record to view its public status timeline.</p>
                    </div>
                </div>

                <div class="filter-bar">
                    <input type="search" id="pubSearch" class="input dense filter-search" placeholder="Search reference ID, title, ward, or address..." oninput="renderCommunityRows()">
                    <select id="pubStatus" class="select dense" onchange="renderCommunityRows()">
                        <option value="">All statuses</option>
                        ${STATUS_OPTIONS.map(s => `<option value="${s}">${s}</option>`).join("")}
                    </select>
                    <select id="pubCategory" class="select dense" onchange="renderCommunityRows()">
                        <option value="">All categories</option>
                        ${CATEGORY_OPTIONS.map(cat => `<option value="${cat}">${cat}</option>`).join("")}
                    </select>
                    <label class="checkbox-line text-sm" style="align-items:center;">
                        <input type="checkbox" id="pubEmergency" onchange="renderCommunityRows()"> Emergency only
                    </label>
                </div>

                <div id="communityTableHost"></div>
            </section>

            <details class="panel panel-pad mt-6">
                <summary class="fw-600" style="cursor:pointer;">Understanding complaint statuses (lifecycle reference)</summary>
                <p class="text-sm text-muted mt-2 mb-3">
                    <strong>Submitted / Pending:</strong> The complaint has been recorded and is awaiting the next processing action.
                    <strong>In Progress:</strong> The responsible department is reviewing or working on the issue.
                    <strong>Resolved:</strong> The department has recorded the issue as resolved.
                </p>
                ${UI.statusLegendHtml()}
            </details>`;

        renderCommunityRows();
    } catch (err) {
        renderOfflineError(err.message, "renderCitizenDashboard");
    }
}

function renderCommunityRows() {
    const host = document.getElementById("communityTableHost");
    if (!host) return;
    const q = (document.getElementById("pubSearch")?.value || "").trim().toLowerCase();
    const status = document.getElementById("pubStatus")?.value || "";
    const cat = document.getElementById("pubCategory")?.value || "";
    const em = Boolean(document.getElementById("pubEmergency")?.checked);

    const filtered = communityComplaintsCache.filter(c => {
        if (status && c.status !== status) return false;
        if (cat && c.category !== cat) return false;
        if (em && !c.is_emergency) return false;
        if (q && !`${c.complaint_uid} ${c.title} ${c.ward_name || ""} ${c.address || ""} ${c.category}`.toLowerCase().includes(q)) return false;
        return true;
    });

    if (!communityComplaintsCache.length) {
        host.innerHTML = UI.emptyState("No community complaints recorded yet", "Report a civic issue such as road damage, garbage, drainage, or streetlights to start tracking it.", "Report an issue", "onclick=\"navigate('new')\"");
        return;
    }
    if (!filtered.length) {
        host.innerHTML = UI.emptyState("No complaints match your filters", "Clear the search or filter dropdowns to see all community complaints.");
        return;
    }

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / state.pageSize));
    if (state.page > totalPages) state.page = totalPages;
    const start = (state.page - 1) * state.pageSize;
    const pageRows = filtered.slice(start, start + state.pageSize);

    host.innerHTML = `
        <div class="table-wrap">
            <table class="table">
                <thead>
                    <tr>
                        <th>ID</th>
                        <th>Title</th>
                        <th>Category</th>
                        <th>Ward</th>
                        <th>Department</th>
                        <th>Priority</th>
                        <th>Status</th>
                        <th>Updated</th>
                        <th class="col-actions">Action</th>
                    </tr>
                </thead>
                <tbody>
                    ${pageRows.map(c => `
                        <tr>
                            <td data-label="ID" class="cell-id"><span class="mono">${UI.escape(c.complaint_uid)}</span></td>
                            <td data-label="Title" class="cell-title">
                                <div class="title-row">
                                    <a class="table-title-link" href="index.html?track=${encodeURIComponent(c.complaint_uid)}">${UI.escape(c.title)}</a>
                                    ${c.is_emergency ? `<span class="emergency-indicator">${UI.icon("alert")}Emergency</span>` : ""}
                                </div>
                            </td>
                            <td data-label="Category">${UI.escape(c.category)}</td>
                            <td data-label="Ward">${UI.escape(c.ward_name || "—")}</td>
                            <td data-label="Department">${UI.escape(c.department_name || "Unassigned")}</td>
                            <td data-label="Priority" class="cell-prio">${UI.priorityBadge(c.priority, false)}</td>
                            <td data-label="Status" class="cell-status">${UI.statusBadge(c.status)}</td>
                            <td data-label="Updated" class="cell-date"><span class="mono text-sm text-muted">${UI.formatDate(c.updated_at || c.created_at, false)}</span></td>
                            <td data-label="Track" class="col-actions">
                                <a class="btn btn-sm btn-secondary" href="index.html?track=${encodeURIComponent(c.complaint_uid)}">Track</a>
                            </td>
                        </tr>`).join("")}
                </tbody>
            </table>
        </div>
        ${totalPages > 1 ? `
            <div class="pagination">
                <span>Showing ${start + 1}–${Math.min(start + state.pageSize, total)} of ${total}</span>
                <div class="row-gap">
                    <button type="button" class="btn btn-sm btn-secondary" ${state.page <= 1 ? "disabled" : ""} onclick="state.page--; renderCommunityRows();">Previous</button>
                    <span class="mono">Page ${state.page} / ${totalPages}</span>
                    <button type="button" class="btn btn-sm btn-secondary" ${state.page >= totalPages ? "disabled" : ""} onclick="state.page++; renderCommunityRows();">Next</button>
                </div>
            </div>` : ""}`;
}

// ====================================================================
// CITIZEN: TRACKING & HISTORY LIST
// ====================================================================
async function renderCitizenComplaints() {
    const main = document.getElementById("workspaceMain");
    const status = getQueryParam("status");
    const q = getQueryParam("q");
    const emergency = getQueryParam("emergency") === "1";

    main.innerHTML = `
        <div class="page-header">
            <div>
                <h1>My complaints</h1>
                <p>Only the civic complaints posted from your citizen account appear here.</p>
            </div>
            <button type="button" class="btn btn-primary btn-touch" onclick="navigate('new')">${UI.icon("plus")}Report an issue</button>
        </div>
        <div class="context-note">
            <strong>Tracking your submissions:</strong> Open any complaint to inspect its unique reference ID,
            assigned department, uploaded photo evidence, location pin, chronological status history, and public
            resolution remarks recorded by staff.
        </div>
        <div class="filter-bar">
            <input type="search" id="citSearch" class="input dense filter-search" placeholder="Search ID, title, or address..." value="${UI.escape(q)}" oninput="applyCitizenFilters()">
            <select id="citStatus" class="select dense" onchange="applyCitizenFilters()">
                <option value="">All statuses</option>
                ${STATUS_OPTIONS.map(s => `<option value="${s}" ${status === s ? "selected" : ""}>${s}</option>`).join("")}
            </select>
            <label class="checkbox-line text-sm" style="align-items:center;">
                <input type="checkbox" id="citEmergency" ${emergency ? "checked" : ""} onchange="applyCitizenFilters()"> Emergency only
            </label>
        </div>
        <div id="citTableHost">${UI.skeletonTable(6, 5)}</div>`;

    await loadCitizenListData();
}

function applyCitizenFilters() {
    const q = document.getElementById("citSearch")?.value.trim() || "";
    const status = document.getElementById("citStatus")?.value || "";
    const emergency = document.getElementById("citEmergency")?.checked ? "1" : "";
    updateUrl({ view: "complaints", status, q, emergency }, true);
    state.page = 1;
    renderFilteredCitizenRows();
}

async function loadCitizenListData() {
    try {
        state.complaints = await API.listComplaints();
        renderFilteredCitizenRows();
    } catch (err) {
        document.getElementById("citTableHost").innerHTML = `<div class="banner banner-error">${UI.icon("alert")}<span>${UI.escape(err.message)}</span></div>`;
    }
}

function renderFilteredCitizenRows() {
    const q = (document.getElementById("citSearch")?.value || "").trim().toLowerCase();
    const status = document.getElementById("citStatus")?.value || "";
    const em = Boolean(document.getElementById("citEmergency")?.checked);
    const filtered = state.complaints.filter(c => {
        if (status && c.status !== status) return false;
        if (em && !c.is_emergency) return false;
        if (q && !`${c.complaint_uid} ${c.title} ${c.address || ""} ${c.category}`.toLowerCase().includes(q)) return false;
        return true;
    });
    const host = document.getElementById("citTableHost");
    if (!state.complaints.length) {
        host.innerHTML = UI.emptyState("No complaints yet", "When you report an issue, it will appear here with its status timeline.", "Report an issue", "onclick=\"navigate('new')\"");
        return;
    }
    if (!filtered.length) {
        host.innerHTML = UI.emptyState("No complaints match your filters", "Clear the search text or status filter to see all submitted cases.", "Clear filters", "onclick=\"navigate('complaints')\"");
        return;
    }
    host.innerHTML = renderComplaintTable(filtered, "citizen", true);
}

// ====================================================================
// CITIZEN: GUIDED SINGLE-COLUMN SUBMISSION (What -> Where -> Evidence -> Review)
// ====================================================================
async function renderSubmitComplaint() {
    const main = document.getElementById("workspaceMain");
    state.aiResult = null;
    state.photoFile = null;
    state.photoDataUrl = "";
    state.imageAnalysis = null;

    main.innerHTML = `
        <div class="breadcrumbs">
            <button type="button" onclick="navigate('dashboard')">Dashboard</button>
            <span>/</span><span>Report an issue</span>
        </div>
        <div class="wrap-form">
            <h1 class="mb-2">Report a civic issue</h1>
            <p class="text-muted mb-4">Complete the sections below. You will receive a unique reference ID to track departmental action and resolution updates.</p>

            <div class="context-note mb-6">
                <strong>Before submitting:</strong> Clear titles, specific descriptions, accurate street/ward locations, and daylight photographs help the responsible department verify the issue without unnecessary delays. Do not include sensitive personal or financial information.
            </div>

            <div id="submitErrorBanner" class="banner banner-error" style="display:none;" role="alert"></div>
            <div id="submitSuccessCard" style="display:none;"></div>

            <form id="reportForm" onsubmit="handleReportSubmit(event)" novalidate>
                <!-- 1. WHAT -->
                <section class="panel panel-pad mb-4">
                    <h2 class="mb-4">1. What is the problem?</h2>
                    <div class="field">
                        <label for="fTitle">Complaint Title</label>
                        <p class="field-help">State the core issue and spot briefly (minimum 3 characters). Example: “Overflowing sewage drain near bus stand”.</p>
                        <input type="text" id="fTitle" class="input" maxlength="255" placeholder="e.g. Broken streetlight near bus stop" oninput="scheduleTriage(); updateReview();" required>
                        <div class="field-error" id="fTitleErr" style="display:none;"></div>
                    </div>
                    <div class="field">
                        <label for="fDesc">Detailed Description</label>
                        <p class="field-help">Describe what is damaged or unaddressed, how long it has persisted, and whether it affects pedestrian safety, traffic, or public hygiene (minimum 5 characters).</p>
                        <textarea id="fDesc" class="textarea" oninput="scheduleTriage(); updateReview();" required></textarea>
                        <div class="field-error" id="fDescErr" style="display:none;"></div>
                    </div>
                    <div class="field-grid-2">
                        <div class="field">
                            <label for="fCategory">Complaint Category</label>
                            <p class="field-help">Choose the closest civic service category or leave on Auto-detect.</p>
                            <select id="fCategory" class="select" onchange="updateReview()">
                                <option value="Auto-Detect">Auto-detect from triage</option>
                                ${CATEGORY_OPTIONS.map(cat => `<option value="${cat}">${cat}</option>`).join("")}
                            </select>
                        </div>
                        <div class="field">
                            <label for="fPriority">Suggested Priority</label>
                            <p class="field-help">Leave on Auto-assess unless urgency is clearly known.</p>
                            <select id="fPriority" class="select" onchange="updateReview()">
                                <option value="">Auto-assess</option>
                                <option value="Low">Low (72h target)</option>
                                <option value="Medium">Medium (48h target)</option>
                                <option value="High">High (24h target)</option>
                                <option value="Urgent">Urgent (6h target)</option>
                            </select>
                        </div>
                    </div>
                    <label class="checkbox-line emergency-flag-box">
                        <input type="checkbox" id="fEmergency" onchange="scheduleTriage(); updateReview();">
                        <span>
                            <strong class="fw-600" style="display:block;">Mark as emergency</strong>
                            <span class="text-sm text-muted">Use only for immediate safety hazards such as live wires, open manholes, or major flooding.</span>
                        </span>
                    </label>

                    <!-- Inline AI Triage Summary -->
                    <div id="triageBox" class="mt-4" style="border-top:1px solid var(--border); padding-top:12px;">
                        <div class="between mb-2">
                            <span class="text-sm fw-600">Triage analysis</span>
                            <span id="aiBadge" class="case-ref">Checking AI...</span>
                        </div>
                        <dl class="dl-grid text-sm">
                            <div class="dl-item"><dt>Suggested category</dt><dd id="aiCat">—</dd></div>
                            <div class="dl-item"><dt>Confidence</dt><dd class="mono" id="aiConf">—</dd></div>
                            <div class="dl-item"><dt>Suggested priority</dt><dd id="aiPrio">—</dd></div>
                            <div class="dl-item"><dt>Recommended department</dt><dd id="aiDept">—</dd></div>
                        </dl>
                        <p id="aiNote" class="text-sm text-muted mt-2">Enter a title and description to run automated triage.</p>
                        <div id="aiWarn" class="banner banner-warning mt-2" style="display:none;"></div>
                    </div>

                    <div id="dupBox" class="banner banner-warning mt-3" style="display:none;">
                        ${UI.icon("alert")}
                        <div style="flex:1;">
                            <div class="fw-600 mb-1">Potentially similar complaints found</div>
                            <p class="text-sm mb-2">You can still file this complaint if it describes a separate issue.</p>
                            <div id="dupList"></div>
                        </div>
                    </div>
                </section>

                <!-- 2. WHERE -->
                <section class="panel panel-pad mb-4">
                    <h2 class="mb-2">2. Where is it located?</h2>
                    <p class="text-sm text-muted mb-4">Accurate ward, street address, and map coordinates help field teams locate the exact spot quickly.</p>
                    <div class="field-grid-2">
                        <div class="field">
                            <label for="fWard">Ward / area</label>
                            <select id="fWard" class="select" onchange="onWardChange(); updateReview();" required>
                                ${state.wards.map(w => `<option value="${Number(w.id)}">Ward ${UI.escape(w.ward_number)} — ${UI.escape(w.ward_name)}</option>`).join("")}
                            </select>
                        </div>
                        <div class="field">
                            <label for="fLandmark">Landmark (optional)</label>
                            <input type="text" id="fLandmark" class="input" placeholder="School, junction, bus stop" oninput="updateReview()">
                        </div>
                    </div>
                    <div class="field">
                        <label for="fAddress">Street address</label>
                        <input type="text" id="fAddress" class="input" placeholder="Street name, cross road, locality" oninput="updateReview()" required>
                        <div class="field-error" id="fAddressErr" style="display:none;"></div>
                    </div>
                    <div class="between mb-2">
                        <span class="text-sm fw-500">Map pin &amp; GPS coordinates</span>
                        <button type="button" class="btn btn-sm btn-secondary" onclick="useBrowserGps()">${UI.icon("pin")}Use my location</button>
                    </div>
                    <div id="pickerMap" class="map-frame mb-3"></div>
                    <div class="field-grid-2">
                        <div class="field" style="margin-bottom:0;">
                            <label for="fLat">Latitude</label>
                            <input type="number" step="any" id="fLat" class="input mono" value="12.9716" oninput="updateReview()" required>
                        </div>
                        <div class="field" style="margin-bottom:0;">
                            <label for="fLng">Longitude</label>
                            <input type="number" step="any" id="fLng" class="input mono" value="77.5946" oninput="updateReview()" required>
                        </div>
                    </div>
                </section>

                <!-- 3. EVIDENCE -->
                <section class="panel panel-pad mb-4">
                    <h2 class="mb-2">3. Supporting photograph (optional)</h2>
                    <p class="text-sm text-muted mb-4">Clear photographs help the department verify the severity of the issue and plan appropriate corrective action.</p>
                    <div class="upload-box">
                        <label for="fPhoto" class="fw-500" style="display:block; margin-bottom:4px;">Attach photograph</label>
                        <p class="field-help">Accepted: JPG, PNG, WEBP. Maximum file size: 10 MB.</p>
                        <input type="file" id="fPhoto" accept="image/jpeg,image/png,image/webp" capture="environment" onchange="handleEvidencePick(this)">
                        <div id="photoErr" class="field-error" style="display:none;"></div>
                        <div id="photoPreviewHost"></div>
                    </div>
                </section>

                <!-- 4. REVIEW -->
                <section class="panel panel-pad mb-4">
                    <h2 class="mb-3">4. Review before submitting</h2>
                    <dl class="dl-grid text-sm">
                        <div class="dl-item"><dt>Title</dt><dd id="revTitle" class="text-muted">Not entered</dd></div>
                        <div class="dl-item"><dt>Category</dt><dd id="revCat">Auto-detect</dd></div>
                        <div class="dl-item"><dt>Location</dt><dd id="revLoc" class="text-muted">Not entered</dd></div>
                        <div class="dl-item"><dt>Emergency</dt><dd id="revEm">No</dd></div>
                        <div class="dl-item"><dt>Evidence photo</dt><dd id="revPhoto">None</dd></div>
                        <div class="dl-item"><dt>Priority</dt><dd id="revPrio">Auto-assess</dd></div>
                    </dl>
                </section>

                <div class="row-gap">
                    <button type="submit" id="submitReportBtn" class="btn btn-primary btn-touch">Submit complaint</button>
                    <button type="button" class="btn btn-secondary btn-touch" onclick="navigate('dashboard')">Cancel</button>
                </div>
            </form>
        </div>`;

    CivicMap.initPicker("pickerMap", 12.9716, 77.5946, (lat, lng) => {
        document.getElementById("fLat").value = lat.toFixed(6);
        document.getElementById("fLng").value = lng.toFixed(6);
        scheduleTriage();
        updateReview();
    });
    loadAiStatusLabel();
}

async function loadAiStatusLabel() {
    const el = document.getElementById("aiBadge");
    if (!el) return;
    try {
        const st = await API.getAIStatus();
        state.aiStatus = st;
        el.textContent = st.gemini_configured ? `Gemini · ${st.resolved_model || st.configured_model}` : "Local ML";
    } catch {
        el.textContent = "Local ML";
    }
}

function onWardChange() {
    const w = state.wards.find(x => Number(x.id) === Number(document.getElementById("fWard").value));
    if (w) {
        document.getElementById("fLat").value = Number(w.latitude).toFixed(6);
        document.getElementById("fLng").value = Number(w.longitude).toFixed(6);
        CivicMap.setPickerPin(Number(w.latitude), Number(w.longitude));
    }
}

function useBrowserGps() {
    if (!navigator.geolocation) {
        UI.toast("Geolocation is not supported by this browser.", "error");
        return;
    }
    navigator.geolocation.getCurrentPosition(
        pos => {
            document.getElementById("fLat").value = pos.coords.latitude.toFixed(6);
            document.getElementById("fLng").value = pos.coords.longitude.toFixed(6);
            CivicMap.setPickerPin(pos.coords.latitude, pos.coords.longitude);
            scheduleTriage();
            UI.toast("GPS coordinates captured.", "success");
        },
        () => UI.toast("Could not read GPS. Click the map or enter coordinates manually.", "info"),
        { enableHighAccuracy: true, timeout: 8000 }
    );
}

function scheduleTriage() {
    clearTimeout(aiTimer);
    aiTimer = setTimeout(runTriage, 400);
}

async function runTriage() {
    const title = (document.getElementById("fTitle")?.value || "").trim();
    const desc = (document.getElementById("fDesc")?.value || "").trim();
    if ((title + " " + desc).trim().length < 8) return;

    const note = document.getElementById("aiNote");
    if (note) note.textContent = "Analyzing...";
    try {
        const res = await API.classify({
            title, description: desc,
            ward_id: Number(document.getElementById("fWard").value) || 1,
            is_emergency: Boolean(document.getElementById("fEmergency").checked),
            latitude: Number(document.getElementById("fLat").value) || null,
            longitude: Number(document.getElementById("fLng").value) || null
        });
        state.aiResult = res;
        document.getElementById("aiCat").textContent = res.category;
        document.getElementById("aiConf").textContent = `${Math.round(res.confidence * 100)}%`;
        document.getElementById("aiPrio").textContent = `${res.suggested_priority} (${res.sla_target_hours}h SLA)`;
        document.getElementById("aiDept").textContent = res.suggested_department_name || "—";
        document.getElementById("aiBadge").textContent = res.gemini_used ? res.ai_provider : "Local ML";
        if (note) note.textContent = (res.priority_reasons || []).join(" · ") || "Triage complete.";

        const warn = document.getElementById("aiWarn");
        if (res.ai_warning) {
            warn.style.display = "flex";
            warn.innerHTML = `${UI.icon("alert")}<span>${UI.escape(res.ai_warning)}</span>`;
        } else {
            warn.style.display = "none";
        }

        const dupBox = document.getElementById("dupBox");
        const dupList = document.getElementById("dupList");
        if (res.potential_duplicates && res.potential_duplicates.length) {
            dupBox.style.display = "flex";
            dupList.innerHTML = res.potential_duplicates.map(d => `
                <div class="text-sm mb-2">
                    <span class="mono fw-500">${UI.escape(d.complaint_uid)}</span> — ${UI.escape(d.title)}
                    (${Math.round(d.similarity_score * 100)}% match${d.distance_meters != null ? `, ${d.distance_meters} m away` : ""})
                </div>`).join("");
        } else {
            dupBox.style.display = "none";
        }
        updateReview();
    } catch {
        if (note) note.textContent = "Triage is temporarily unavailable; you can still submit your complaint.";
    }
}

async function handleEvidencePick(input) {
    const file = input.files?.[0];
    const errEl = document.getElementById("photoErr");
    errEl.style.display = "none";
    if (!file) return;

    const okTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!okTypes.includes(file.type)) {
        errEl.style.display = "flex";
        errEl.innerHTML = `${UI.icon("alert")}<span>Only JPG, PNG, or WEBP images are accepted.</span>`;
        input.value = "";
        return;
    }
    if (file.size > 10 * 1024 * 1024) {
        errEl.style.display = "flex";
        errEl.innerHTML = `${UI.icon("alert")}<span>File exceeds the 10 MB limit.</span>`;
        input.value = "";
        return;
    }

    state.photoFile = file;
    const reader = new FileReader();
    reader.onload = ev => {
        state.photoDataUrl = ev.target.result;
        renderPhotoPreview("Analyzing image...");
        updateReview();
    };
    reader.readAsDataURL(file);

    await runImageAnalysis(file);
}

async function runImageAnalysis(file) {
    try {
        const res = await API.analyzeImage(file);
        state.imageAnalysis = res;
        if (res.exif_latitude && res.exif_longitude) {
            document.getElementById("fLat").value = res.exif_latitude;
            document.getElementById("fLng").value = res.exif_longitude;
            CivicMap.setPickerPin(res.exif_latitude, res.exif_longitude);
        }
        renderPhotoPreview(`${res.visual_classification} · ${res.visual_severity_assessment} (${res.ai_provider})`);
    } catch (err) {
        renderPhotoPreview(`Image analysis skipped (${err.message}).`, true);
    }
}

function renderPhotoPreview(statusText, canRetry = false) {
    const host = document.getElementById("photoPreviewHost");
    if (!state.photoFile) { host.innerHTML = ""; return; }
    host.innerHTML = `
        <div class="upload-preview-row">
            <img src="${state.photoDataUrl}" loading="lazy" decoding="async" alt="Evidence preview">
            <div style="flex:1; min-width:0;">
                <div class="fw-500 text-sm">${UI.escape(state.photoFile.name)} (${Math.round(state.photoFile.size / 1024)} KB)</div>
                <div class="text-sm text-muted">${UI.escape(statusText)}</div>
            </div>
            ${canRetry ? `<button type="button" class="btn btn-sm btn-secondary" onclick="runImageAnalysis(state.photoFile)">Retry</button>` : ""}
            <button type="button" class="btn btn-sm btn-danger" onclick="removeEvidence()">Remove</button>
        </div>`;
}

function removeEvidence() {
    state.photoFile = null;
    state.photoDataUrl = "";
    state.imageAnalysis = null;
    const inp = document.getElementById("fPhoto");
    if (inp) inp.value = "";
    renderPhotoPreview("");
    updateReview();
}

function updateReview() {
    const title = (document.getElementById("fTitle")?.value || "").trim();
    const cat = document.getElementById("fCategory")?.value;
    const prio = document.getElementById("fPriority")?.value;
    const addr = (document.getElementById("fAddress")?.value || "").trim();
    const em = Boolean(document.getElementById("fEmergency")?.checked);
    document.getElementById("revTitle").textContent = title || "Not entered";
    document.getElementById("revCat").textContent = cat === "Auto-Detect" ? (state.aiResult?.category || "Auto-detect") : cat;
    document.getElementById("revLoc").textContent = addr || "Not entered";
    document.getElementById("revEm").textContent = em ? "Yes — Emergency" : "No";
    document.getElementById("revPhoto").textContent = state.photoFile ? state.photoFile.name : "None";
    document.getElementById("revPrio").textContent = prio || state.aiResult?.suggested_priority || (em ? "Urgent" : "Auto-assess");
}

async function handleReportSubmit(e) {
    e.preventDefault();
    const errBanner = document.getElementById("submitErrorBanner");
    errBanner.style.display = "none";
    document.querySelectorAll(".field-error").forEach(el => el.style.display = "none");

    const title = document.getElementById("fTitle").value.trim();
    const desc = document.getElementById("fDesc").value.trim();
    const addr = document.getElementById("fAddress").value.trim();
    let valid = true;
    if (title.length < 3) {
        const er = document.getElementById("fTitleErr");
        er.innerHTML = `${UI.icon("alert")}<span>Title must be at least 3 characters.</span>`; er.style.display = "flex"; valid = false;
    }
    if (desc.length < 5) {
        const er = document.getElementById("fDescErr");
        er.innerHTML = `${UI.icon("alert")}<span>Provide a short description (at least 5 characters).</span>`; er.style.display = "flex"; valid = false;
    }
    if (!addr) {
        const er = document.getElementById("fAddressErr");
        er.innerHTML = `${UI.icon("alert")}<span>Enter the street address or locality.</span>`; er.style.display = "flex"; valid = false;
    }
    if (!valid) return;

    const btn = document.getElementById("submitReportBtn");
    UI.setButtonLoading(btn, true, "Submitting...");
    try {
        const catVal = document.getElementById("fCategory").value;
        const created = await API.createComplaint({
            title, description: desc,
            category: catVal === "Auto-Detect" ? null : catVal,
            ai_suggested_category: state.aiResult?.category || null,
            category_confidence: state.aiResult?.confidence || null,
            priority: document.getElementById("fPriority").value || null,
            ai_suggested_priority: state.aiResult?.suggested_priority || null,
            is_emergency: Boolean(document.getElementById("fEmergency").checked),
            ward_id: Number(document.getElementById("fWard").value) || 1,
            address: addr,
            landmark: document.getElementById("fLandmark").value.trim(),
            latitude: Number(document.getElementById("fLat").value),
            longitude: Number(document.getElementById("fLng").value)
        });

        let photoWarning = "";
        if (state.photoFile) {
            try {
                await API.uploadComplaintImage(created.id, state.photoFile, "complaint_photo");
            } catch (upErr) {
                photoWarning = `Your complaint was saved, but the photo failed to upload (${upErr.message}).`;
            }
        }

        document.getElementById("reportForm").style.display = "none";
        const okCard = document.getElementById("submitSuccessCard");
        okCard.style.display = "block";
        okCard.innerHTML = `
            <div class="panel panel-pad">
                <div class="banner banner-success">
                    ${UI.icon("checkCircle")}
                    <div>
                        <div class="fw-600">Complaint filed successfully</div>
                        <p class="text-sm mt-1">Reference ID: <span class="mono fw-600">${UI.escape(created.complaint_uid)}</span></p>
                    </div>
                </div>
                ${photoWarning ? `<div class="banner banner-warning">${UI.icon("alert")}<span>${UI.escape(photoWarning)}</span></div>` : ""}
                <dl class="dl-grid mb-6">
                    <div class="dl-item"><dt>Category</dt><dd>${UI.escape(created.category)}</dd></div>
                    <div class="dl-item"><dt>Priority</dt><dd>${UI.priorityBadge(created.priority, Boolean(created.is_emergency))}</dd></div>
                    <div class="dl-item"><dt>Department</dt><dd>${UI.escape(created.department_name || "Awaiting assignment")}</dd></div>
                    <div class="dl-item"><dt>Status</dt><dd>${UI.statusBadge(created.status)}</dd></div>
                </dl>
                <div class="row-gap">
                    <button type="button" class="btn btn-primary" onclick="openCaseView(${created.id})">Open case record</button>
                    <button type="button" class="btn btn-secondary" onclick="navigate('new')">Report another issue</button>
                    <button type="button" class="btn btn-tertiary" onclick="navigate('complaints')">View all complaints</button>
                </div>
            </div>`;
        UI.toast(`Filed complaint ${created.complaint_uid}.`, "success");
    } catch (err) {
        errBanner.style.display = "flex";
        errBanner.innerHTML = `${UI.icon("alert")}<span>${UI.escape(err.message)}</span>`;
        errBanner.scrollIntoView({ behavior: "smooth", block: "center" });
    } finally {
        UI.setButtonLoading(btn, false);
    }
}

// ====================================================================
// STAFF: DASHBOARD & QUEUE ("Mine" vs "Department")
// ====================================================================
async function renderStaffDashboard() {
    const main = document.getElementById("workspaceMain");
    main.innerHTML = UI.skeletonTable(6, 5);
    try {
        const [summary, list] = await Promise.all([API.getComplaintSummary(), API.listComplaints()]);
        state.complaints = list;
        const mine = list
            .filter(c => Number(c.assigned_worker_id) === Number(state.user.id) && c.status !== "Resolved" && c.status !== "Rejected")
            .sort((a, b) => (a.created_at || "").localeCompare(b.created_at || ""));

        main.innerHTML = `
            <div class="page-header">
                <div>
                    <h1>${UI.escape(state.user.department_name || "Department work queue")}</h1>
                    <p>Assigned complaints awaiting review, investigation, and resolution, oldest first.</p>
                </div>
                <button type="button" class="btn btn-secondary btn-touch" onclick="navigate('staff-queue')">Open full queue</button>
            </div>
            <div class="kpi-grid">
                ${UI.kpiCard("Department total", summary.total, "blue", "inbox")}
                ${UI.kpiCard("Assigned to me", mine.length, "indigo", "userCheck")}
                ${UI.kpiCard("Pending", summary.pending, "amber", "clock")}
                ${UI.kpiCard("In progress", summary.in_progress, "teal", "search")}
                ${UI.kpiCard("Emergency", summary.emergency || 0, "red", "alert")}
            </div>
            <div class="context-note">
                <strong>Department workflow:</strong> Prioritise emergency-flagged records and approaching target SLA deadlines first. Review the submitted description, photo evidence, and map pin before updating the status and recording clear public remarks visible to the citizen.
            </div>
            <div class="section-head">
                <h2>Assigned to me (${mine.length})</h2>
            </div>
            ${mine.length
                ? renderComplaintTable(mine, "staff", false)
                : UI.emptyState("No open cases assigned directly to you", "Open the department queue to inspect incoming department complaints.", "Open department queue", "onclick=\"navigate('staff-queue', {tab:'department'})\"")}`;
    } catch (err) {
        renderOfflineError(err.message, "renderStaffDashboard");
    }
}

async function renderStaffQueue(emergencyOnly = false) {
    const main = document.getElementById("workspaceMain");
    const tab = getQueryParam("tab", state.user.role === "field_worker" ? "mine" : "department");
    const status = getQueryParam("status");
    const q = getQueryParam("q");

    main.innerHTML = `
        <div class="page-header">
            <div>
                <h1>${emergencyOnly ? "Emergency queue" : "Department queue"}</h1>
                <p>${emergencyOnly ? "Urgent cases flagged as emergencies within your department." : "Separate view for complaints assigned directly to you versus the full department queue."}</p>
            </div>
        </div>
        <div class="context-note">
            <strong>Handling reminder:</strong> Use <em>Assigned to me</em> to focus on your own allocated field work and <em>Department queue</em> to inspect all complaints routed to your department. Always record a factual remark when changing status so the citizen can follow progress.
        </div>
        <div class="tabs" role="tablist">
            <button type="button" role="tab" class="tab-btn ${tab === "mine" ? "active" : ""}" onclick="navigate('${emergencyOnly ? "staff-emergency" : "staff-queue"}', {tab:'mine', status:'${UI.escape(status)}', q:'${UI.escape(q)}'})">Assigned to me</button>
            <button type="button" role="tab" class="tab-btn ${tab === "department" ? "active" : ""}" onclick="navigate('${emergencyOnly ? "staff-emergency" : "staff-queue"}', {tab:'department', status:'${UI.escape(status)}', q:'${UI.escape(q)}'})">Department queue</button>
        </div>
        <div class="filter-bar">
            <input type="search" id="stfSearch" class="input dense filter-search" placeholder="Search ID, title, address..." value="${UI.escape(q)}" oninput="applyStaffFilters(${emergencyOnly}, '${tab}')">
            <select id="stfStatus" class="select dense" onchange="applyStaffFilters(${emergencyOnly}, '${tab}')">
                <option value="">All statuses</option>
                ${STATUS_OPTIONS.map(s => `<option value="${s}" ${status === s ? "selected" : ""}>${s}</option>`).join("")}
            </select>
        </div>
        <div id="stfTableHost">${UI.skeletonTable(6, 6)}</div>`;

    try {
        state.complaints = await API.listComplaints(emergencyOnly ? { is_emergency: true } : {});
        renderFilteredStaffRows(emergencyOnly, tab);
    } catch (err) {
        document.getElementById("stfTableHost").innerHTML = `<div class="banner banner-error">${UI.icon("alert")}<span>${UI.escape(err.message)}</span></div>`;
    }
}

function applyStaffFilters(emergencyOnly, tab) {
    const q = document.getElementById("stfSearch")?.value.trim() || "";
    const status = document.getElementById("stfStatus")?.value || "";
    updateUrl({ view: emergencyOnly ? "staff-emergency" : "staff-queue", tab, status, q }, true);
    state.page = 1;
    renderFilteredStaffRows(emergencyOnly, tab);
}

function renderFilteredStaffRows(emergencyOnly, tab) {
    const q = (document.getElementById("stfSearch")?.value || "").trim().toLowerCase();
    const status = document.getElementById("stfStatus")?.value || "";
    const filtered = state.complaints.filter(c => {
        if (tab === "mine" && Number(c.assigned_worker_id) !== Number(state.user.id)) return false;
        if (emergencyOnly && !c.is_emergency) return false;
        if (status && c.status !== status) return false;
        if (q && !`${c.complaint_uid} ${c.title} ${c.address || ""} ${c.category}`.toLowerCase().includes(q)) return false;
        return true;
    });
    const host = document.getElementById("stfTableHost");
    if (!filtered.length) {
        host.innerHTML = UI.emptyState(
            tab === "mine" ? "No complaints assigned to you" : "No matching complaints",
            "Try switching tabs or clearing your active filters."
        );
        return;
    }
    host.innerHTML = renderComplaintTable(filtered, "staff", true);
}

// ====================================================================
// ADMIN: OVERSIGHT OVERVIEW (Unassigned/ageing + Workload Bars + Table)
// ====================================================================
async function renderAdminOverview() {
    const main = document.getElementById("workspaceMain");
    main.innerHTML = UI.skeletonTable(6, 6);
    try {
        const [dash, all] = await Promise.all([API.getAdminDashboard(), API.listComplaints()]);
        state.complaints = all;

        const unassigned = all
            .filter(c => (!c.assigned_department_id || !c.assigned_worker_id) && c.status !== "Resolved" && c.status !== "Rejected")
            .sort((a, b) => (a.created_at || "").localeCompare(b.created_at || ""))
            .slice(0, 8);

        const bd = [...(dash.department_breakdown || [])];
        bd.sort((a, b) => {
            if (state.barSort === "name") return a.name.localeCompare(b.name);
            if (state.barSort === "total") return (b.total || 0) - (a.total || 0);
            const openA = (a.pending || 0) + (a.in_progress || 0);
            const openB = (b.pending || 0) + (b.in_progress || 0);
            return openB - openA;
        });
        const maxVal = Math.max(1, ...bd.map(d => state.barSort === "total" ? (d.total || 0) : ((d.pending || 0) + (d.in_progress || 0))));

        main.innerHTML = `
            <div class="page-header">
                <div>
                    <h1>System overview</h1>
                    <p>Centralized oversight of unassigned or ageing complaints, overall status distribution, and department workload.</p>
                </div>
                <button type="button" class="btn btn-secondary btn-touch" onclick="navigate('admin-complaints')">All complaints</button>
            </div>
            <div class="kpi-grid">
                ${UI.kpiCard("Total complaints", dash.total_complaints, "blue", "file")}
                ${UI.kpiCard("Pending", dash.pending_complaints, "amber", "clock")}
                ${UI.kpiCard("In progress", dash.in_progress_complaints, "teal", "search")}
                ${UI.kpiCard("Resolved", dash.resolved_complaints, "green", "checkCircle")}
                ${UI.kpiCard("Emergency", dash.emergency_complaints, "red", "alert")}
                ${UI.kpiCard("Citizens", dash.total_citizens, "indigo", "users")}
                ${UI.kpiCard("Staff", dash.total_staff, "blue", "userCheck")}
            </div>
            <div class="context-note">
                <strong>Administrative oversight:</strong> Monitor complaints requiring assignment, review emergency-flagged cases, and compare workload across departments. Use the sidebar directory links to manage citizen/staff accounts and department records.
            </div>

            <section class="mb-8">
                <div class="section-head">
                    <h2>Unassigned &amp; ageing complaints (${unassigned.length})</h2>
                </div>
                ${unassigned.length
                    ? renderComplaintTable(unassigned, "admin", false)
                    : UI.emptyState("All active complaints are assigned", "Every open case has a department and staff member assigned.")}
            </section>

            <section class="panel panel-pad">
                <div class="between mb-4">
                    <h2>Department workload (${state.barSort === "total" ? "total" : "open"} complaints)</h2>
                    <div class="row-gap">
                        <select class="select dense" aria-label="Sort departments" onchange="state.barSort=this.value; renderAdminOverview();">
                            <option value="open" ${state.barSort === "open" ? "selected" : ""}>Sort: Open cases</option>
                            <option value="total" ${state.barSort === "total" ? "selected" : ""}>Sort: Total cases</option>
                            <option value="name" ${state.barSort === "name" ? "selected" : ""}>Sort: Name</option>
                        </select>
                        <button type="button" class="btn btn-sm btn-secondary" onclick="state.showBarTable=!state.showBarTable; renderAdminOverview();">
                            ${state.showBarTable ? "Show bars" : "View as table"}
                        </button>
                    </div>
                </div>
                ${state.showBarTable ? `
                    <div class="table-wrap" style="border:none;">
                        <table class="table">
                            <thead><tr><th>Department</th><th>Total</th><th>Pending</th><th>In progress</th><th>Resolved</th><th>Emergency</th></tr></thead>
                            <tbody>${bd.map(d => `
                                <tr>
                                    <td data-label="Department">${UI.escape(d.name)}</td>
                                    <td data-label="Total" class="mono">${d.total || 0}</td>
                                    <td data-label="Pending" class="mono">${d.pending || 0}</td>
                                    <td data-label="In progress" class="mono">${d.in_progress || 0}</td>
                                    <td data-label="Resolved" class="mono">${d.resolved || 0}</td>
                                    <td data-label="Emergency" class="mono">${d.emergency || 0}</td>
                                </tr>`).join("")}
                            </tbody>
                        </table>
                    </div>
                ` : `
                    <div role="list" aria-label="Department workload bars">
                        ${bd.map(d => {
                            const open = (d.pending || 0) + (d.in_progress || 0);
                            const val = state.barSort === "total" ? (d.total || 0) : open;
                            const pct = Math.round((val / maxVal) * 100);
                            return `
                                <div class="bar-row" role="listitem">
                                    <div class="fw-500">${UI.escape(d.name)}</div>
                                    <div class="bar-track" aria-hidden="true">
                                        <div class="bar-fill ${d.emergency ? "has-emergency" : ""}" style="width:${pct}%;"></div>
                                    </div>
                                    <div class="mono" style="text-align:right;">${val}${d.emergency ? "*" : ""}</div>
                                </div>`;
                        }).join("")}
                        <p class="text-sm text-muted mt-3">* Indicates department currently has one or more emergency complaints. Use "View as table" for the full numeric breakdown.</p>
                    </div>`}
            </section>`;
    } catch (err) {
        renderOfflineError(err.message, "renderAdminOverview");
    }
}

// ====================================================================
// ADMIN: COMPLAINT MONITORING
// ====================================================================
async function renderAdminComplaints(emergencyOnly = false) {
    const main = document.getElementById("workspaceMain");
    const status = getQueryParam("status");
    const dept = getQueryParam("dept");
    const cat = getQueryParam("cat");
    const q = getQueryParam("q");

    main.innerHTML = `
        <div class="page-header">
            <div>
                <h1>${emergencyOnly ? "Emergency complaints" : "All complaints"}</h1>
                <p>Monitor all registered civic complaints, filter by status, department, or category, and oversee assignments.</p>
            </div>
        </div>
        <div class="filter-bar">
            <input type="search" id="admSearch" class="input dense filter-search" placeholder="Search ID, title, citizen..." value="${UI.escape(q)}" oninput="applyAdminFilters(${emergencyOnly})">
            <select id="admStatus" class="select dense" onchange="applyAdminFilters(${emergencyOnly})">
                <option value="">All statuses</option>
                ${STATUS_OPTIONS.map(s => `<option value="${s}" ${status === s ? "selected" : ""}>${s}</option>`).join("")}
            </select>
            <select id="admDept" class="select dense" onchange="applyAdminFilters(${emergencyOnly})">
                <option value="">All departments</option>
                ${state.departments.map(d => `<option value="${d.id}" ${String(dept) === String(d.id) ? "selected" : ""}>${UI.escape(d.name)}</option>`).join("")}
            </select>
            <select id="admCat" class="select dense" onchange="applyAdminFilters(${emergencyOnly})">
                <option value="">All categories</option>
                ${CATEGORY_OPTIONS.map(c => `<option value="${c}" ${cat === c ? "selected" : ""}>${c}</option>`).join("")}
            </select>
        </div>
        <div id="admTableHost">${UI.skeletonTable(7, 6)}</div>`;

    try {
        state.complaints = await API.listComplaints(emergencyOnly ? { is_emergency: true } : {});
        renderFilteredAdminRows(emergencyOnly);
    } catch (err) {
        document.getElementById("admTableHost").innerHTML = `<div class="banner banner-error">${UI.icon("alert")}<span>${UI.escape(err.message)}</span></div>`;
    }
}

function applyAdminFilters(emergencyOnly) {
    const q = document.getElementById("admSearch")?.value.trim() || "";
    const status = document.getElementById("admStatus")?.value || "";
    const dept = document.getElementById("admDept")?.value || "";
    const cat = document.getElementById("admCat")?.value || "";
    updateUrl({ view: emergencyOnly ? "admin-emergency" : "admin-complaints", status, dept, cat, q }, true);
    state.page = 1;
    renderFilteredAdminRows(emergencyOnly);
}

function renderFilteredAdminRows(emergencyOnly) {
    const q = (document.getElementById("admSearch")?.value || "").trim().toLowerCase();
    const status = document.getElementById("admStatus")?.value || "";
    const dept = document.getElementById("admDept")?.value || "";
    const cat = document.getElementById("admCat")?.value || "";
    const filtered = state.complaints.filter(c => {
        if (emergencyOnly && !c.is_emergency) return false;
        if (status && c.status !== status) return false;
        if (dept && String(c.assigned_department_id) !== String(dept)) return false;
        if (cat && c.category !== cat) return false;
        if (q && !`${c.complaint_uid} ${c.title} ${c.citizen_name || ""} ${c.address || ""}`.toLowerCase().includes(q)) return false;
        return true;
    });
    const host = document.getElementById("admTableHost");
    if (!filtered.length) {
        host.innerHTML = UI.emptyState("No complaints match your filters", "Adjust your search or filter selections to see more records.");
        return;
    }
    host.innerHTML = renderComplaintTable(filtered, "admin", true);
}

// ---------------- Shared Responsive Table + Pagination ----------------
function renderComplaintTable(list, mode, withPagination) {
    const total = list.length;
    const totalPages = Math.max(1, Math.ceil(total / state.pageSize));
    if (state.page > totalPages) state.page = totalPages;
    const start = withPagination ? (state.page - 1) * state.pageSize : 0;
    const pageRows = withPagination ? list.slice(start, start + state.pageSize) : list;

    return `
        <div class="table-wrap">
            <table class="table">
                <thead>
                    <tr>
                        <th>ID</th>
                        <th>Title</th>
                        <th>Category</th>
                        <th>Department</th>
                        <th>Priority</th>
                        <th>Status</th>
                        <th>Updated</th>
                        <th class="col-actions">Actions</th>
                    </tr>
                </thead>
                <tbody>
                    ${pageRows.map(c => `
                        <tr>
                            <td data-label="ID" class="cell-id"><span class="mono">${UI.escape(c.complaint_uid)}</span></td>
                            <td data-label="Title" class="cell-title">
                                <div class="title-row">
                                    <button type="button" class="table-title-link" onclick="openCaseView(${c.id})">${UI.escape(c.title)}</button>
                                    ${c.is_emergency ? `<span class="emergency-indicator">${UI.icon("alert")}Emergency</span>` : ""}
                                </div>
                            </td>
                            <td data-label="Category">${UI.escape(c.category)}</td>
                            <td data-label="Department">${UI.escape(c.department_name || "Unassigned")}</td>
                            <td data-label="Priority" class="cell-prio">${UI.priorityBadge(c.priority, false)}</td>
                            <td data-label="Status" class="cell-status">${UI.statusBadge(c.status)}</td>
                            <td data-label="Updated" class="cell-date"><span class="mono text-sm text-muted">${UI.formatDate(c.updated_at || c.created_at, false)}</span></td>
                            <td data-label="Actions" class="col-actions">
                                <div class="row-gap" style="justify-content:flex-end; flex-wrap:nowrap;">
                                    ${(mode === "admin" || state.user.role === "department_officer") ? `<button type="button" class="btn btn-sm btn-secondary" onclick="openAssignModal(${c.id})">Assign</button>` : ""}
                                    <button type="button" class="btn btn-sm btn-primary" onclick="openCaseView(${c.id})">Open</button>
                                </div>
                            </td>
                        </tr>`).join("")}
                </tbody>
            </table>
        </div>
        ${withPagination && totalPages > 1 ? `
            <div class="pagination">
                <span>Showing ${start + 1}–${Math.min(start + state.pageSize, total)} of ${total}</span>
                <div class="row-gap">
                    <button type="button" class="btn btn-sm btn-secondary" ${state.page <= 1 ? "disabled" : ""} onclick="state.page--; rerunCurrentFilter();">Previous</button>
                    <span class="mono">Page ${state.page} / ${totalPages}</span>
                    <button type="button" class="btn btn-sm btn-secondary" ${state.page >= totalPages ? "disabled" : ""} onclick="state.page++; rerunCurrentFilter();">Next</button>
                </div>
            </div>` : ""}`;
}

function rerunCurrentFilter() {
    if (state.view === "complaints") renderFilteredCitizenRows();
    else if (state.view === "staff-queue") renderFilteredStaffRows(false, getQueryParam("tab", "department"));
    else if (state.view === "staff-emergency") renderFilteredStaffRows(true, getQueryParam("tab", "department"));
    else if (state.view === "admin-complaints") renderFilteredAdminRows(false);
    else if (state.view === "admin-emergency") renderFilteredAdminRows(true);
}

// ====================================================================
// SHARED SIGNATURE CASE FILE VIEW (Case Header + Status Rail + Timeline)
// ====================================================================
async function openCaseView(complaintId, pushHistory = true) {
    state.caseId = complaintId;
    if (pushHistory) updateUrl({ id: complaintId });
    const main = document.getElementById("workspaceMain");
    main.innerHTML = UI.skeletonCase();

    try {
        const c = await API.getComplaint(complaintId);
        // Keep reference available for assign modal
        if (!state.complaints.some(x => x.id === c.id)) state.complaints.push(c);

        const backView = state.user.role === "citizen" ? "complaints" : (isAdmin() ? "admin-complaints" : "staff-queue");
        const backLabel = state.user.role === "citizen" ? "My complaints" : (isAdmin() ? "All complaints" : "Queue");

        const evidenceHtml = (c.images || []).length
            ? `<div class="evidence-grid">
                ${c.images.map(img => {
                    const src = UI.safeUrl(img.storage_path);
                    const cap = img.image_type === "resolution_proof" ? "Resolution proof" : "Complaint photo";
                    return `<button type="button" class="evidence-thumb" onclick="UI.openLightbox('${src}', '${cap}')">
                        <img src="${src}" loading="lazy" decoding="async" alt="${cap}"><span>${cap}</span>
                    </button>`;
                }).join("")}
               </div>`
            : `<p class="text-muted">No photographic evidence attached to this record.</p>`;

        const statusInfo = (UI.STATUS_MEANINGS || []).find(s => s.status === c.status);
        const recordBody = `
            <section class="panel panel-pad mb-4">
                ${UI.caseHeader(c)}
                ${statusInfo ? `
                    <div class="context-note mb-4">
                        <strong>Current status (${UI.escape(c.status)}):</strong> ${UI.escape(statusInfo.text)}
                    </div>` : ""}
                <h2 class="mb-2">Complaint Description</h2>
                <p class="mb-6">${UI.escape(c.description)}</p>
                <dl class="dl-grid mb-6">
                    <div class="dl-item"><dt>Category</dt><dd>${UI.escape(c.category)}</dd></div>
                    <div class="dl-item"><dt>AI triage suggestion</dt><dd>${UI.escape(c.ai_suggested_category || "—")} ${c.category_confidence ? `(${Math.round(c.category_confidence * 100)}%)` : ""}</dd></div>
                    <div class="dl-item"><dt>Department</dt><dd>${UI.escape(c.department_name || "Unassigned")}</dd></div>
                    <div class="dl-item"><dt>Assigned staff</dt><dd>${UI.escape(c.worker_name || "Unassigned")}</dd></div>
                    <div class="dl-item"><dt>Address</dt><dd>${UI.escape(c.address || "—")} ${c.landmark ? `(${UI.escape(c.landmark)})` : ""}</dd></div>
                    <div class="dl-item"><dt>Coordinates</dt><dd class="mono">${Number(c.latitude).toFixed(5)}, ${Number(c.longitude).toFixed(5)}</dd></div>
                    <div class="dl-item"><dt>SLA target</dt><dd class="mono">${UI.formatDate(c.sla_due_at)}</dd></div>
                    ${state.user.role !== "citizen" ? `<div class="dl-item"><dt>Reported by</dt><dd>${UI.escape(c.citizen_name || "Citizen")}</dd></div>` : ""}
                </dl>
                ${c.resolution_notes ? `
                    <div class="banner banner-success mb-6">
                        ${UI.icon("checkCircle")}
                        <div>
                            <div class="fw-600 text-sm mb-1">Public resolution note</div>
                            <div>${UI.escape(c.resolution_notes)}</div>
                        </div>
                    </div>` : ""}
                <h2 class="mb-3">Location</h2>
                <div id="caseMap" class="map-frame mb-6"></div>
                <h2 class="mb-3">Evidence</h2>
                ${evidenceHtml}
            </section>
            <section class="panel panel-pad mb-4">
                <h2 class="mb-2">Status timeline &amp; remarks</h2>
                <p class="text-sm text-muted mb-4">Chronological audit trail of submission, departmental assignment, field action, and resolution updates for reference <span class="mono">${UI.escape(c.complaint_uid)}</span>.</p>
                ${UI.timeline(c.history || [])}
            </section>
            ${state.user.role !== "citizen" ? `<section id="similarHost"></section>` : ""}`;

        const canEdit = isAdmin() || isStaff();
        const savedDraft = state.statusDrafts[c.id] ?? (c.resolution_notes || "");

        const actionPanel = canEdit ? `
            <aside class="panel panel-pad sticky-action-panel">
                <h2 class="mb-4">Case actions</h2>
                <form onsubmit="handleCaseStatusSave(event, ${c.id})" novalidate>
                    <div class="field">
                        <label for="caseStatusSel">Status</label>
                        <select id="caseStatusSel" class="select">
                            ${STATUS_OPTIONS.map(s => `<option value="${s}" ${c.status === s ? "selected" : ""}>${s}</option>`).join("")}
                        </select>
                    </div>
                    <div class="field">
                        <label for="caseNotesInput">Resolution note</label>
                        <p class="field-help">Public — shown to the citizen and on public status tracking. (No separate internal notes field exists in the backend.)</p>
                        <textarea id="caseNotesInput" class="textarea" oninput="state.statusDrafts[${c.id}]=this.value">${UI.escape(savedDraft)}</textarea>
                    </div>
                    <div class="field">
                        <label for="caseRemarkInput">Timeline remark (optional)</label>
                        <input type="text" id="caseRemarkInput" class="input" placeholder="Short summary of action taken">
                    </div>
                    <div class="field">
                        <label for="caseProofInput">Upload resolution proof (optional)</label>
                        <p class="field-help">JPG, PNG, or WEBP (max 10 MB).</p>
                        <input type="file" id="caseProofInput" accept="image/jpeg,image/png,image/webp">
                    </div>
                    <div id="caseActionErr" class="banner banner-error" style="display:none;"></div>
                    <button type="submit" id="caseSaveBtn" class="btn btn-primary btn-touch" style="width:100%;">Save status update</button>
                </form>
                ${(isAdmin() || state.user.role === "department_officer") ? `
                    <hr class="section-rule">
                    <button type="button" class="btn btn-secondary" style="width:100%;" onclick="openAssignModal(${c.id})">${UI.icon("userCheck")}Manage assignment</button>` : ""}
            </aside>` : "";

        main.innerHTML = `
            <div class="breadcrumbs">
                <button type="button" onclick="navigate('${backView}')">${backLabel}</button>
                <span>/</span><span class="mono">${UI.escape(c.complaint_uid)}</span>
            </div>
            ${canEdit ? `<div class="case-columns"><div>${recordBody}</div>${actionPanel}</div>` : recordBody}`;

        CivicMap.showDetailPin("caseMap", Number(c.latitude), Number(c.longitude), c.title);

        if (canEdit) {
            API.checkDuplicates({
                title: c.title, description: c.description, category: c.category,
                latitude: c.latitude, longitude: c.longitude, exclude_complaint_id: c.id
            }).then(d => {
                const host = document.getElementById("similarHost");
                if (host && d.duplicates && d.duplicates.length) {
                    host.innerHTML = `
                        <div class="panel panel-pad">
                            <h2 class="mb-3">Possible similar complaints</h2>
                            ${d.duplicates.map(x => `
                                <div class="between" style="padding:8px 0; border-bottom:1px solid var(--border);">
                                    <div>
                                        <span class="mono text-sm fw-500">${UI.escape(x.complaint_uid)}</span> — ${UI.escape(x.title)}
                                        <div class="text-sm text-muted">${Math.round(x.similarity_score * 100)}% match${x.distance_meters != null ? ` · ${x.distance_meters} m away` : ""}</div>
                                    </div>
                                    <button type="button" class="btn btn-sm btn-tertiary" onclick="openCaseView(${x.complaint_id})">Open</button>
                                </div>`).join("")}
                        </div>`;
                }
            }).catch(() => {});
        }
    } catch (err) {
        if (err.status === 403 || err.status === 404) {
            renderErrorPage(err.status, err.status === 403 ? "Access denied" : "Case not found", err.message);
        } else {
            renderOfflineError(err.message);
        }
    }
}

async function handleCaseStatusSave(e, complaintId) {
    e.preventDefault();
    const newStatus = document.getElementById("caseStatusSel").value;
    const notes = document.getElementById("caseNotesInput").value.trim();
    const remark = document.getElementById("caseRemarkInput").value.trim();
    const proof = document.getElementById("caseProofInput").files?.[0];

    const executeSave = async () => {
        const errBox = document.getElementById("caseActionErr");
        const btn = document.getElementById("caseSaveBtn");
        const targetCmp = state.complaints.find(x => x.id === complaintId);
        const snapshot = targetCmp ? { ...targetCmp } : null;
        const headerEl = document.querySelector(".case-header");
        const prevHeaderHtml = headerEl ? headerEl.outerHTML : "";

        errBox.style.display = "none";
        UI.setButtonLoading(btn, true, "Saving...");

        // Optimistic UI: reflect new status & rail immediately before server answers
        if (targetCmp) {
            targetCmp.status = newStatus;
            targetCmp.resolution_notes = notes;
            if (headerEl) headerEl.outerHTML = UI.caseHeader(targetCmp);
        }
        try {
            if (proof) await API.uploadComplaintImage(complaintId, proof, "resolution_proof");
            await API.updateComplaintStatus(complaintId, newStatus, remark, notes);
            delete state.statusDrafts[complaintId];
            UI.toast(`Case updated to ${newStatus}.`, "success");
            openCaseView(complaintId, false);
        } catch (err) {
            // Roll back optimistic DOM/state on error
            if (targetCmp && snapshot) Object.assign(targetCmp, snapshot);
            const curHeader = document.querySelector(".case-header");
            if (curHeader && prevHeaderHtml) curHeader.outerHTML = prevHeaderHtml;
            state.statusDrafts[complaintId] = notes;
            errBox.style.display = "flex";
            errBox.innerHTML = `${UI.icon("alert")}<span>${UI.escape(err.message)}</span>`;
            UI.toast("Update failed — reverted to previous status.", "error");
        } finally {
            UI.setButtonLoading(btn, false);
        }
    };

    if (newStatus === "Resolved" || newStatus === "Rejected") {
        openConfirm(
            `Mark case as ${newStatus}?`,
            `This updates the public case status to "${newStatus}" and records your resolution note on the timeline.`,
            executeSave,
            newStatus === "Rejected"
        );
    } else {
        executeSave();
    }
}

// ====================================================================
// ADMIN: USERS & DEPARTMENTS MANAGEMENT
// ====================================================================
async function renderAdminUsers() {
    const main = document.getElementById("workspaceMain");
    main.innerHTML = `
        <div class="page-header">
            <div>
                <h1>User management</h1>
                <p>View registered citizens and manage department officer, field staff, and administrator accounts.</p>
            </div>
            <button type="button" class="btn btn-primary btn-touch" onclick="openUserDrawer()">${UI.icon("plus")}Add user</button>
        </div>
        <div class="context-note">
            <strong>Access control:</strong> Citizen self-registration always assigns the <em>Citizen</em> role. Staff and administrator accounts are created and assigned to departments here. Accounts linked to existing complaints or status history cannot be deleted.
        </div>
        <div id="usersHost">${UI.skeletonTable(6, 5)}</div>`;
    try {
        state.users = await API.listUsers();
        renderUsersTable(state.users);
    } catch (err) {
        renderOfflineError(err.message, "renderAdminUsers");
    }
}

async function renderAdminDepartments() {
    const main = document.getElementById("workspaceMain");
    main.innerHTML = `
        <div class="page-header">
            <div>
                <h1>Departments</h1>
                <p>Manage municipal service departments, primary categories, staff counts, and linked complaint totals.</p>
            </div>
            <button type="button" class="btn btn-primary btn-touch" onclick="openDeptDrawer()">${UI.icon("plus")}Add department</button>
        </div>
        <div class="context-note">
            <strong>Department relationships:</strong> Each department maps to a civic complaint category used during triage and assignment. Departments with linked complaints cannot be deleted to preserve record integrity.
        </div>
        <div id="deptsHost">${UI.skeletonTable(5, 5)}</div>`;
    try {
        state.departments = await API.getDepartments();
        renderDeptsTable(state.departments);
    } catch (err) {
        renderOfflineError(err.message, "renderAdminDepartments");
    }
}

// ---------------- Modals & Drawers ----------------
function openConfirm(title, body, onConfirm, destructive = true) {
    document.getElementById("confirmTitle").textContent = title;
    document.getElementById("confirmBody").textContent = body;
    const btn = document.getElementById("confirmProceedBtn");
    btn.className = destructive ? "btn btn-danger-solid" : "btn btn-primary";
    btn.onclick = async () => {
        UI.closeOverlay("confirmModal");
        await onConfirm();
    };
    UI.openOverlay("confirmModal");
}

function openAssignModal(complaintId) {
    const c = state.complaints.find(x => x.id === complaintId) || {};
    document.getElementById("assignCmpId").value = complaintId;
    document.getElementById("assignRemarks").value = "";
    document.getElementById("assignStaffSearch").value = "";
    document.getElementById("assignError").style.display = "none";

    const deptSel = document.getElementById("assignDeptSel");
    const list = state.user.role === "department_officer"
        ? state.departments.filter(d => d.id === state.user.department_id)
        : state.departments;
    deptSel.innerHTML = list.map(d => `<option value="${d.id}">${UI.escape(d.name)}</option>`).join("");
    if (c.assigned_department_id) deptSel.value = c.assigned_department_id;
    populateAssignStaff(c.assigned_worker_id || null);
    UI.openOverlay("assignModal");
}

function populateAssignStaff(selectedId = null) {
    const deptId = Number(document.getElementById("assignDeptSel").value);
    const dept = state.departments.find(d => d.id === deptId);
    const workloadEl = document.getElementById("assignDeptWorkload");
    if (workloadEl) workloadEl.textContent = dept ? `Current total complaints in department: ${dept.complaint_count || 0}` : "";

    const search = (document.getElementById("assignStaffSearch")?.value || "").trim().toLowerCase();
    const staff = state.workers.filter(w => w.department_id === deptId && (!search || w.name.toLowerCase().includes(search)));
    const sel = document.getElementById("assignStaffSel");
    sel.innerHTML = `<option value="">Unassigned (department queue)</option>` + staff.map(w => `<option value="${w.id}">${UI.escape(w.name)}</option>`).join("");
    if (selectedId) sel.value = selectedId;
}

async function submitAssign(e) {
    e.preventDefault();
    const id = Number(document.getElementById("assignCmpId").value);
    const deptId = Number(document.getElementById("assignDeptSel").value);
    const workerId = document.getElementById("assignStaffSel").value || null;
    const remarks = document.getElementById("assignRemarks").value.trim();
    const errEl = document.getElementById("assignError");
    const btn = document.getElementById("assignSubmitBtn");

    const targetCmp = state.complaints.find(x => x.id === id);
    const snapshot = targetCmp ? { ...targetCmp } : null;
    const deptObj = state.departments.find(d => d.id === deptId);
    const workerObj = state.workers.find(w => String(w.id) === String(workerId));

    errEl.style.display = "none";
    UI.setButtonLoading(btn, true, "Saving...");

    // Optimistic UI: update list state & close modal immediately
    if (targetCmp) {
        targetCmp.assigned_department_id = deptId;
        targetCmp.department_name = deptObj ? deptObj.name : targetCmp.department_name;
        targetCmp.assigned_worker_id = workerId ? Number(workerId) : null;
        targetCmp.worker_name = workerObj ? workerObj.name : null;
        if (["Submitted", "Under Review", "Assigned"].includes(targetCmp.status)) targetCmp.status = "Assigned";
        rerunCurrentFilter();
    }
    UI.closeOverlay("assignModal");
    try {
        await API.assignComplaint(id, deptId, workerId, remarks);
        UI.toast("Assignment saved.", "success");
        if (state.caseId === id) openCaseView(id, false);
        else navigate(state.view, {}, false);
    } catch (err) {
        if (targetCmp && snapshot) Object.assign(targetCmp, snapshot);
        rerunCurrentFilter();
        UI.openOverlay("assignModal");
        errEl.style.display = "flex";
        errEl.innerHTML = `${UI.icon("alert")}<span>${UI.escape(err.message)}</span>`;
        UI.toast("Assignment failed — reverted.", "error");
    } finally {
        UI.setButtonLoading(btn, false);
    }
}

function openDeptDrawer(deptId = null) {
    document.getElementById("deptError").style.display = "none";
    const d = deptId ? state.departments.find(x => x.id === deptId) : null;
    document.getElementById("deptDrawerTitle").textContent = d ? `Edit ${d.name}` : "Add department";
    document.getElementById("editDeptId").value = d ? d.id : "";
    document.getElementById("deptNameInput").value = d ? d.name : "";
    document.getElementById("deptCatInput").value = d ? d.category_name : "";
    document.getElementById("deptEmailInput").value = d ? (d.contact_email || "") : "";
    document.getElementById("deptPhoneInput").value = d ? (d.contact_phone || "") : "";
    UI.openOverlay("deptDrawer");
}

async function submitDept(e) {
    e.preventDefault();
    const id = document.getElementById("editDeptId").value;
    const payload = {
        name: document.getElementById("deptNameInput").value.trim(),
        category_name: document.getElementById("deptCatInput").value.trim(),
        contact_email: document.getElementById("deptEmailInput").value.trim() || null,
        contact_phone: document.getElementById("deptPhoneInput").value.trim() || null
    };
    const btn = document.getElementById("deptSubmitBtn");
    const errEl = document.getElementById("deptError");
    errEl.style.display = "none";
    UI.setButtonLoading(btn, true);
    try {
        if (id) await API.updateDepartment(Number(id), payload);
        else await API.createDepartment(payload);
        UI.closeOverlay("deptDrawer");
        UI.toast(id ? "Department updated." : "Department created.", "success");
        await loadReferenceData();
        renderAdminDepartments();
    } catch (err) {
        errEl.style.display = "flex";
        errEl.innerHTML = `${UI.icon("alert")}<span>${UI.escape(err.message)}</span>`;
    } finally {
        UI.setButtonLoading(btn, false);
    }
}

function renderDeptsTable(depts) {
    const host = document.getElementById("deptsHost");
    if (!host) return;
    host.innerHTML = `
        <div class="table-wrap">
            <table class="table">
                <thead><tr><th>Department</th><th>Category</th><th>Staff</th><th>Complaints</th><th>Contact</th><th></th></tr></thead>
                <tbody>
                    ${depts.map(d => `
                        <tr>
                            <td data-label="Department" class="fw-500">${UI.escape(d.name)}</td>
                            <td data-label="Category">${UI.escape(d.category_name)}</td>
                            <td data-label="Staff" class="mono">${d.staff_count || 0}</td>
                            <td data-label="Complaints" class="mono">${d.complaint_count || 0}</td>
                            <td data-label="Contact" class="text-sm text-muted">${UI.escape(d.contact_email || "—")}</td>
                            <td data-label="Actions">
                                <div class="row-gap" style="justify-content:flex-end;">
                                    <button type="button" class="btn btn-sm btn-secondary" onclick="openDeptDrawer(${d.id})">Edit</button>
                                    <button type="button" class="btn btn-sm btn-danger" onclick="confirmDeleteDept(${d.id})">Delete</button>
                                </div>
                            </td>
                        </tr>`).join("")}
                </tbody>
            </table>
        </div>`;
}

function confirmDeleteDept(deptId) {
    const d = state.departments.find(x => x.id === deptId);
    openConfirm(
        `Delete ${d ? d.name : "department"}?`,
        "Only departments with zero linked complaints can be removed.",
        async () => {
            const snapshot = [...state.departments];
            // Optimistic UI: remove immediately, roll back on failure
            state.departments = state.departments.filter(x => x.id !== deptId);
            renderDeptsTable(state.departments);
            try {
                await API.deleteDepartment(deptId);
                UI.toast("Department deleted.", "success");
            } catch (err) {
                state.departments = snapshot;
                renderDeptsTable(state.departments);
                UI.toast(err.message, "error");
            }
        },
        true
    );
}

function openUserDrawer(userId = null) {
    document.getElementById("usrError").style.display = "none";
    const sel = document.getElementById("usrDeptSel");
    sel.innerHTML = `<option value="">Select department</option>` + state.departments.map(d => `<option value="${d.id}">${UI.escape(d.name)}</option>`).join("");
    const u = userId ? state.users.find(x => x.id === userId) : null;
    document.getElementById("userDrawerTitle").textContent = u ? `Edit ${u.name}` : "Add user or staff";
    document.getElementById("editUserId").value = u ? u.id : "";
    document.getElementById("editUserOrigRole").value = u ? u.role : "";
    document.getElementById("usrNameInput").value = u ? u.name : "";
    document.getElementById("usrEmailInput").value = u ? u.email : "";
    document.getElementById("usrPhoneInput").value = u ? (u.phone || "") : "";
    document.getElementById("usrPwdInput").value = "";
    document.getElementById("usrRoleSel").value = u ? u.role : "field_worker";
    sel.value = u && u.department_id ? u.department_id : "";
    document.getElementById("usrEmailField").style.display = u ? "none" : "block";
    document.getElementById("usrEmailInput").required = !u;
    document.getElementById("usrPwdField").style.display = u ? "none" : "block";
    document.getElementById("usrPwdInput").required = !u;
    toggleUserDeptSelect();
    UI.openOverlay("userDrawer");
}

function toggleUserDeptSelect() {
    const role = document.getElementById("usrRoleSel").value;
    const isStf = role === "department_officer" || role === "field_worker";
    document.getElementById("usrDeptField").style.display = isStf ? "block" : "none";
    document.getElementById("usrDeptSel").required = isStf;
}

async function submitUser(e) {
    e.preventDefault();
    const id = document.getElementById("editUserId").value;
    const origRole = document.getElementById("editUserOrigRole").value;
    const newRole = document.getElementById("usrRoleSel").value;
    const deptVal = document.getElementById("usrDeptSel").value;

    const doSave = async () => {
        const btn = document.getElementById("usrSubmitBtn");
        const errEl = document.getElementById("usrError");
        errEl.style.display = "none";
        UI.setButtonLoading(btn, true);
        try {
            if (id) {
                await API.updateUser(Number(id), {
                    name: document.getElementById("usrNameInput").value.trim(),
                    phone: document.getElementById("usrPhoneInput").value.trim() || null,
                    role: newRole,
                    department_id: deptVal ? Number(deptVal) : null
                });
            } else {
                await API.createUser({
                    name: document.getElementById("usrNameInput").value.trim(),
                    email: document.getElementById("usrEmailInput").value.trim(),
                    phone: document.getElementById("usrPhoneInput").value.trim() || null,
                    password: document.getElementById("usrPwdInput").value,
                    role: newRole,
                    department_id: deptVal ? Number(deptVal) : null
                });
            }
            UI.closeOverlay("userDrawer");
            UI.toast(id ? "User updated." : "User created.", "success");
            await loadReferenceData();
            renderAdminUsers();
        } catch (err) {
            errEl.style.display = "flex";
            errEl.innerHTML = `${UI.icon("alert")}<span>${UI.escape(err.message)}</span>`;
        } finally {
            UI.setButtonLoading(btn, false);
        }
    };

    if (id && origRole && origRole !== newRole) {
        openConfirm(
            `Change role to ${ROLE_NAMES[newRole] || newRole}?`,
            `This immediately changes permissions for ${document.getElementById("usrNameInput").value.trim()}.`,
            doSave,
            false
        );
    } else {
        doSave();
    }
}

function renderUsersTable(users) {
    const host = document.getElementById("usersHost");
    if (!host) return;
    host.innerHTML = `
        <div class="table-wrap">
            <table class="table">
                <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Department</th><th>Phone</th><th></th></tr></thead>
                <tbody>
                    ${users.map(u => `
                        <tr>
                            <td data-label="Name" class="fw-500">${UI.escape(u.name)}</td>
                            <td data-label="Email"><span class="mono text-sm">${UI.escape(u.email)}</span></td>
                            <td data-label="Role"><span class="status-badge st-under-review">${UI.escape(ROLE_NAMES[u.role] || u.role)}</span></td>
                            <td data-label="Department">${UI.escape(u.department_name || "—")}</td>
                            <td data-label="Phone" class="mono text-sm">${UI.escape(u.phone || "—")}</td>
                            <td data-label="Actions">
                                <div class="row-gap" style="justify-content:flex-end;">
                                    <button type="button" class="btn btn-sm btn-secondary" onclick="openUserDrawer(${u.id})">Edit</button>
                                    ${u.id !== state.user.id ? `<button type="button" class="btn btn-sm btn-danger" onclick="confirmDeleteUser(${u.id})">Delete</button>` : ""}
                                </div>
                            </td>
                        </tr>`).join("")}
                </tbody>
            </table>
        </div>`;
}

function confirmDeleteUser(userId) {
    const u = state.users.find(x => x.id === userId);
    openConfirm(
        `Delete ${u ? u.name : "user"}?`,
        "Accounts linked to existing complaints, images, or status history cannot be deleted.",
        async () => {
            const snapshot = [...state.users];
            // Optimistic UI: remove immediately, roll back on failure
            state.users = state.users.filter(x => x.id !== userId);
            renderUsersTable(state.users);
            try {
                await API.deleteUser(userId);
                UI.toast("User deleted.", "success");
            } catch (err) {
                state.users = snapshot;
                renderUsersTable(state.users);
                UI.toast(err.message, "error");
            }
        },
        true
    );
}
