/**
 * Shared UI Primitives for the Civic Case-File Design System.
 * Zero emojis — clean 16px/20px outline SVGs, accessible modals/drawers
 * with focus trap & Escape handling, lightbox, skeletons, toasts, and
 * signature Case Header + Status Rail + Timeline components.
 */
const UI = (() => {
    const ICONS = {
        file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
        home: '<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>',
        list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
        plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
        search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
        check: '<polyline points="20 6 9 17 4 12"/>',
        checkCircle: '<circle cx="12" cy="12" r="9"/><polyline points="9 12 11.2 14.2 15.5 9.8"/>',
        clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>',
        alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
        xCircle: '<circle cx="12" cy="12" r="9"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>',
        x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
        info: '<circle cx="12" cy="12" r="9"/><line x1="12" y1="11" x2="12" y2="16"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
        pin: '<path d="M21 10c0 6-9 12-9 12s-9-6-9-12a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
        users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
        building: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4"/><line x1="8" y1="6" x2="8.01" y2="6"/><line x1="12" y1="6" x2="12.01" y2="6"/><line x1="16" y1="6" x2="16.01" y2="6"/><line x1="8" y1="10" x2="8.01" y2="10"/><line x1="12" y1="10" x2="12.01" y2="10"/><line x1="16" y1="10" x2="16.01" y2="10"/>',
        inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
        userCheck: '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><polyline points="17 11 19 13 23 9"/>',
        menu: '<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>',
        logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
        upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
        arrowLeft: '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
        chart: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
        sort: '<polyline points="7 15 12 20 17 15"/><polyline points="7 9 12 4 17 9"/>',
        chevronRight: '<polyline points="9 18 15 12 9 6"/>',
        shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
        book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
        help: '<circle cx="12" cy="12" r="9"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
        road: '<path d="M4 19L9 5"/><path d="M20 19L15 5"/><line x1="12" y1="6" x2="12" y2="9"/><line x1="12" y1="13" x2="12" y2="16"/>',
        waste: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
        lamp: '<path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.74V16h8v-1.26A7 7 0 0 0 12 2z"/>',
        water: '<path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/>',
        drain: '<rect x="3" y="5" width="18" height="14" rx="2"/><line x1="8" y1="5" x2="8" y2="19"/><line x1="12" y1="5" x2="12" y2="19"/><line x1="16" y1="5" x2="16" y2="19"/>',
        health: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
        globe: '<circle cx="12" cy="12" r="9"/><line x1="3" y1="12" x2="21" y2="12"/><path d="M12 3a15 15 0 0 1 0 18"/><path d="M12 3a15 15 0 0 0 0 18"/>'
    };

    const STATUS_MEANINGS = [
        { status: "Submitted", text: "The complaint has been recorded in the portal and issued a unique reference number." },
        { status: "Pending", text: "The complaint is awaiting initial review or departmental action." },
        { status: "Under Review", text: "The submitted description, location, and evidence are being checked before field action." },
        { status: "Assigned", text: "The complaint has been routed to the responsible department or staff member." },
        { status: "In Progress", text: "The assigned department is actively investigating or carrying out work on the issue." },
        { status: "Resolved", text: "The responsible department has recorded the issue as resolved with public remarks or proof." },
        { status: "Rejected", text: "The complaint could not be acted upon; the reason is documented in the public timeline." }
    ];

    function categoryIconName(category) {
        const c = String(category || "").toLowerCase();
        if (c.includes("road") || c.includes("pothole")) return "road";
        if (c.includes("garbage") || c.includes("waste")) return "waste";
        if (c.includes("light") || c.includes("electric")) return "lamp";
        if (c.includes("drain") || c.includes("sewage")) return "drain";
        if (c.includes("water")) return "water";
        if (c.includes("health") || c.includes("sanitation")) return "health";
        return "building";
    }

    function categoryColorClass(category) {
        const ic = categoryIconName(category);
        return `cat-${ic}`;
    }

    function kpiCard(label, value, tone = "blue", iconName = "file") {
        return `
            <div class="kpi-card kpi-${escape(tone)}">
                <div class="kpi-meta">
                    <span class="kpi-value">${escape(value)}</span>
                    <span class="kpi-label">${escape(label)}</span>
                </div>
                <span class="kpi-icon" aria-hidden="true">${icon(iconName, "icon-lg")}</span>
            </div>`;
    }

    function statusLegendHtml() {
        return `
            <div class="status-legend-grid" role="list" aria-label="Complaint status definitions">
                ${STATUS_MEANINGS.map(item => `
                    <div class="status-legend-item" role="listitem">
                        <div>${statusBadge(item.status)}</div>
                        <div>${escape(item.text)}</div>
                    </div>`).join("")}
            </div>`;
    }

    function tricolourBar() {
        return `<div class="tricolour-bar" aria-hidden="true"><span class="tc-saffron"></span><span class="tc-white"></span><span class="tc-green"></span></div>`;
    }

    function icon(name, cls = "") {
        const body = ICONS[name] || ICONS.info;
        return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
    }

    function escape(val) {
        const el = document.createElement("div");
        el.textContent = val == null ? "" : String(val);
        return el.innerHTML;
    }

    function safeUrl(raw) {
        if (!raw) return "";
        const s = String(raw).trim();
        if (/^https?:\/\//i.test(s)) return escape(s);
        if (s.startsWith("/")) return escape(`${CONFIG.API_BASE_URL}${s}`);
        return "";
    }

    function formatDate(ts, withTime = true) {
        if (!ts) return "—";
        const d = new Date(String(ts).replace(" ", "T"));
        if (Number.isNaN(d.getTime())) return escape(ts);
        const datePart = d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
        if (!withTime) return datePart;
        const timePart = d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false });
        return `${datePart}, ${timePart}`;
    }

    function isOverdue(complaint) {
        if (!complaint || !complaint.sla_due_at) return false;
        if (complaint.status === "Resolved" || complaint.status === "Rejected") return false;
        const due = new Date(String(complaint.sla_due_at).replace(" ", "T"));
        return !Number.isNaN(due.getTime()) && due.getTime() < Date.now();
    }

    function statusMeta(status) {
        const map = {
            "Submitted": { cls: "st-submitted", icon: "info", label: "Submitted" },
            "Pending": { cls: "st-pending", icon: "info", label: "Pending" },
            "Under Review": { cls: "st-under-review", icon: "search", label: "Under Review" },
            "Assigned": { cls: "st-assigned", icon: "userCheck", label: "Assigned" },
            "In Progress": { cls: "st-in-progress", icon: "clock", label: "In Progress" },
            "Resolved": { cls: "st-resolved", icon: "checkCircle", label: "Resolved" },
            "Rejected": { cls: "st-rejected", icon: "xCircle", label: "Rejected" },
            "Closed": { cls: "st-closed", icon: "check", label: "Closed" }
        };
        return map[status] || { cls: "st-closed", icon: "info", label: status || "Unknown" };
    }

    function statusBadge(status) {
        const m = statusMeta(status);
        return `<span class="status-badge ${m.cls}">${icon(m.icon)}<span>${escape(m.label)}</span></span>`;
    }

    function priorityBadge(priority, isEmergency = false) {
        const p = (priority || "Medium").toLowerCase();
        const em = isEmergency
            ? ` <span class="emergency-indicator">${icon("alert")}Emergency</span>`
            : "";
        return `<span class="priority-mark prio-${escape(p)}"><span class="prio-shape" aria-hidden="true"></span>${escape(priority || "Medium")}</span>${em}`;
    }

    function statusRail(status) {
        if (status === "Rejected") {
            return `
                <div class="status-rail" role="list" aria-label="Case status">
                    <div class="rail-step is-done" role="listitem">${icon("check")}Submitted</div>
                    <div class="rail-step is-done" role="listitem">${icon("check")}Reviewed</div>
                    <div class="rail-step is-rejected" role="listitem">${icon("xCircle")}Rejected</div>
                    <div class="rail-step" role="listitem">Closed</div>
                </div>`;
        }
        const stages = [
            { label: "Submitted", matches: ["Submitted", "Pending"] },
            { label: "Assigned", matches: ["Under Review", "Assigned"] },
            { label: "In Progress", matches: ["In Progress"] },
            { label: "Resolved", matches: ["Resolved", "Closed"] }
        ];
        let currentIdx = stages.findIndex(s => s.matches.includes(status));
        if (currentIdx === -1) currentIdx = 0;

        return `
            <div class="status-rail" role="list" aria-label="Complaint progress">
                ${stages.map((st, idx) => {
                    const cls = idx < currentIdx ? "is-done" : (idx === currentIdx ? "is-current" : "");
                    const ic = idx < currentIdx ? "check" : (idx === currentIdx ? "clock" : "info");
                    return `<div class="rail-step ${cls}" role="listitem" ${idx === currentIdx ? 'aria-current="step"' : ""}>${idx <= currentIdx ? icon(ic) : ""}${st.label}</div>`;
                }).join("")}
            </div>`;
    }

    function caseHeader(c) {
        const loc = [c.ward_name, c.address].filter(Boolean).join(" — ") || "Location not specified";
        const overdueTag = isOverdue(c) ? `<span class="emergency-indicator">${icon("clock")}Past target SLA</span>` : "";
        return `
            <header class="case-header">
                <div class="case-header-top">
                    <span class="case-ref">${escape(c.complaint_uid)}</span>
                    ${statusBadge(c.status)}
                    ${priorityBadge(c.priority, Boolean(c.is_emergency))}
                    ${overdueTag}
                </div>
                <h1 class="case-title">${escape(c.title)}</h1>
                <div class="case-meta">
                    <span class="case-meta-item">${icon("pin")}${escape(loc)}</span>
                    <span class="case-meta-item">${icon("clock")}Filed ${formatDate(c.created_at)}</span>
                    ${c.updated_at ? `<span class="case-meta-item">Updated ${formatDate(c.updated_at)}</span>` : ""}
                </div>
                ${statusRail(c.status)}
            </header>`;
    }

    function timeline(history) {
        if (!history || !history.length) {
            return `<p class="text-muted">No status updates recorded yet.</p>`;
        }
        return `
            <ol class="timeline">
                ${history.map(item => `
                    <li class="timeline-item">
                        <span class="timeline-dot" aria-hidden="true"></span>
                        <div class="timeline-head">
                            ${statusBadge(item.new_status)}
                            ${item.actor_name ? `<span class="fw-500">${escape(item.actor_name)}</span>` : ""}
                            <span class="timeline-time">${formatDate(item.changed_at)}</span>
                        </div>
                        ${item.remarks ? `<p class="timeline-note">${escape(item.remarks)}</p>` : ""}
                    </li>
                `).join("")}
            </ol>`;
    }

    function skeletonTable(cols = 6, rows = 5) {
        const line = `<div class="skeleton" style="width:78%;"></div>`;
        return `
            <div class="table-wrap" aria-busy="true" aria-label="Loading records">
                <table class="table"><tbody>
                    ${Array.from({ length: rows }).map(() => `
                        <tr>${Array.from({ length: cols }).map(() => `<td>${line}</td>`).join("")}</tr>
                    `).join("")}
                </tbody></table>
            </div>`;
    }

    function skeletonCase() {
        return `
            <div class="panel panel-pad" aria-busy="true" aria-label="Loading case">
                <div class="skeleton" style="width:140px; height:22px; margin-bottom:12px;"></div>
                <div class="skeleton" style="width:65%; height:28px; margin-bottom:12px;"></div>
                <div class="skeleton" style="width:45%; margin-bottom:20px;"></div>
                <div class="skeleton" style="width:100%; height:44px; margin-bottom:24px;"></div>
                <div class="skeleton" style="width:90%; margin-bottom:10px;"></div>
                <div class="skeleton" style="width:75%;"></div>
            </div>`;
    }

    function emptyState(title, body, actionLabel = "", actionAttr = "") {
        const btn = actionLabel
            ? `<button type="button" class="btn btn-primary" ${actionAttr}>${escape(actionLabel)}</button>`
            : "";
        return `
            <div class="empty-state">
                <h3>${escape(title)}</h3>
                <p>${escape(body)}</p>
                ${btn}
            </div>`;
    }

    // Toast manager
    function ensureToastStack() {
        let stack = document.getElementById("uiToastStack");
        if (!stack) {
            stack = document.createElement("div");
            stack.id = "uiToastStack";
            stack.className = "toast-stack";
            stack.setAttribute("role", "status");
            stack.setAttribute("aria-live", "polite");
            document.body.appendChild(stack);
        }
        return stack;
    }

    function toast(message, type = "info") {
        const stack = ensureToastStack();
        const el = document.createElement("div");
        el.className = `toast ${type === "success" ? "toast-success" : (type === "error" ? "toast-error" : "")}`;
        el.innerHTML = `${icon(type === "success" ? "checkCircle" : (type === "error" ? "alert" : "info"))}<span>${escape(message)}</span>`;
        stack.appendChild(el);
        setTimeout(() => el.remove(), 4200);
    }

    // Accessible Modal / Drawer focus management
    let activeOverlay = null;
    let lastFocused = null;

    function getFocusable(container) {
        return Array.from(container.querySelectorAll(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )).filter(el => el.offsetParent !== null);
    }

    function onKeyDown(e) {
        if (!activeOverlay) return;
        if (e.key === "Escape") {
            e.preventDefault();
            closeOverlay(activeOverlay.id);
            return;
        }
        if (e.key === "Tab") {
            const list = getFocusable(activeOverlay);
            if (!list.length) return;
            const first = list[0];
            const last = list[list.length - 1];
            if (e.shiftKey && document.activeElement === first) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first.focus();
            }
        }
    }

    function openOverlay(id) {
        const el = document.getElementById(id);
        if (!el) return;
        lastFocused = document.activeElement;
        activeOverlay = el;
        el.classList.add("open");
        document.addEventListener("keydown", onKeyDown);
        const focusable = getFocusable(el);
        if (focusable.length) focusable[0].focus();
    }

    function closeOverlay(id) {
        const el = document.getElementById(id);
        if (!el) return;
        el.classList.remove("open");
        if (activeOverlay === el) {
            activeOverlay = null;
            document.removeEventListener("keydown", onKeyDown);
        }
        if (lastFocused && typeof lastFocused.focus === "function") {
            lastFocused.focus();
            lastFocused = null;
        }
    }

    function openLightbox(src, caption = "") {
        const safe = safeUrl(src);
        if (!safe) return;
        let box = document.getElementById("uiLightbox");
        if (!box) {
            box = document.createElement("div");
            box.id = "uiLightbox";
            box.className = "overlay";
            box.setAttribute("role", "dialog");
            box.setAttribute("aria-modal", "true");
            box.setAttribute("aria-label", "Image evidence preview");
            box.innerHTML = `
                <div class="modal" style="max-width:860px;">
                    <div class="modal-head">
                        <h3 id="uiLightboxCaption">Evidence photograph</h3>
                        <button type="button" class="btn btn-sm btn-secondary" onclick="UI.closeOverlay('uiLightbox')">${icon("x")}Close</button>
                    </div>
                    <img id="uiLightboxImg" class="lightbox-img" loading="lazy" decoding="async" alt="Complaint evidence">
                </div>`;
            box.addEventListener("click", (e) => { if (e.target === box) closeOverlay("uiLightbox"); });
            document.body.appendChild(box);
        }
        document.getElementById("uiLightboxImg").src = safe;
        document.getElementById("uiLightboxCaption").textContent = caption || "Evidence photograph";
        openOverlay("uiLightbox");
    }

    function setButtonLoading(btn, isLoading, loadingText = "Saving...") {
        if (!btn) return;
        if (isLoading) {
            btn.dataset.origHtml = btn.innerHTML;
            btn.style.minWidth = `${btn.offsetWidth}px`;
            btn.disabled = true;
            btn.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span>${escape(loadingText)}</span>`;
        } else {
            btn.disabled = false;
            if (btn.dataset.origHtml) btn.innerHTML = btn.dataset.origHtml;
            btn.style.minWidth = "";
        }
    }

    return {
        icon, escape, safeUrl, formatDate, isOverdue,
        statusMeta, statusBadge, priorityBadge, statusRail,
        caseHeader, timeline, skeletonTable, skeletonCase,
        emptyState, toast, openOverlay, closeOverlay, openLightbox,
        setButtonLoading, categoryIconName, categoryColorClass, kpiCard, statusLegendHtml, tricolourBar,
        STATUS_MEANINGS
    };
})();
