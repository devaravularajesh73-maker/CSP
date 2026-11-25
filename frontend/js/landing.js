/**
 * CIVIX.AI — Landing Page & Public Transparency Logic
 * Neutral Elegance Theme
 */
document.addEventListener("DOMContentLoaded", async () => {
    if (typeof I18N !== "undefined" && I18N.renderLanguageSelector) {
        I18N.renderLanguageSelector("indexLangSelectContainer");
    }
    updateNavAuth();
    await loadPublicMetrics();
    await loadHotspots();

    window.addEventListener("civix:lang-changed", () => {
        updateNavAuth();
        if (typeof applyLanguage === "function") {
            applyLanguage();
        }
    });
});

function updateNavAuth() {
    const user = API.getUser();
    const authBtn = document.getElementById("authNavBtn");
    if (!authBtn) return;

    if (user) {
        authBtn.innerText = `${t('portalWelcome')}, ${user.name.split(' ')[0]}`;
        authBtn.href = "portal.html";
        authBtn.classList.remove("btn-primary");
        authBtn.classList.add("btn-secondary");
    } else {
        authBtn.innerText = t("navLogin");
        authBtn.href = "login.html";
    }
}

async function loadPublicMetrics() {
    try {
        const data = await API.getTransparency();
        
        // Update metric counters
        const totalEl = document.getElementById("statTotalCount");
        const resolvedEl = document.getElementById("statResolvedCount");
        const activeEl = document.getElementById("statActiveCount");
        const rateEl = document.getElementById("statRatePercent");

        if (totalEl) totalEl.innerText = data.total_complaints;
        if (resolvedEl) resolvedEl.innerText = data.resolved_complaints;
        if (activeEl) activeEl.innerText = data.active_complaints;
        if (rateEl) rateEl.innerText = `${data.resolution_rate_percent}% Completion Rate`;

        // Render Category Progress
        const catContainer = document.getElementById("categoryProgressContainer");
        if (catContainer && data.category_distribution) {
            catContainer.innerHTML = data.category_distribution.map(c => {
                const pct = data.total_complaints > 0 ? Math.round((c.count / data.total_complaints) * 100) : 0;
                return `
                    <div>
                        <div style="display:flex; justify-content:space-between; font-size:0.85rem; font-weight:600; margin-bottom:4px; color:var(--color-espresso);">
                            <span>${c.category}</span>
                            <span style="color:var(--color-mocha);">${c.count} (${pct}%)</span>
                        </div>
                        <div style="height:8px; background:var(--color-sand); border-radius:4px; overflow:hidden;">
                            <div style="width:${pct}%; height:100%; background:var(--color-espresso); border-radius:4px;"></div>
                        </div>
                    </div>
                `;
            }).join("");
        }

        // Render Ward Table
        const wardTbody = document.getElementById("wardTableBody");
        if (wardTbody && data.ward_distribution) {
            wardTbody.innerHTML = data.ward_distribution.map(w => `
                <tr>
                    <td style="font-weight:600; color:var(--color-text);">${w.ward_name} (Ward ${w.ward_number})</td>
                    <td><span class="status-pill status-submitted">${w.zone}</span></td>
                    <td style="font-weight:700; color:var(--color-espresso);">${w.count}</td>
                </tr>
            `).join("");
        }

        // Render Recent Activity Feed
        const recentTbody = document.getElementById("recentActivityBody");
        if (recentTbody && data.recent_activity) {
            recentTbody.innerHTML = data.recent_activity.map(item => `
                <tr>
                    <td style="font-family:monospace; font-weight:700; color:var(--color-espresso);">
                        <a href="javascript:void(0)" onclick="quickTrack('${item.complaint_uid}')">${item.complaint_uid}</a>
                    </td>
                    <td style="font-weight:600; color:var(--color-text);">${item.title}</td>
                    <td>${item.category}</td>
                    <td>${item.ward_name}</td>
                    <td><span class="priority-pill priority-${item.priority.toLowerCase()}">${item.priority}</span></td>
                    <td><span class="status-pill status-${item.status.toLowerCase().replace(/\s+/g, '-')}">${item.status}</span></td>
                </tr>
            `).join("");
        }

    } catch (err) {
        console.error("Failed to load public metrics:", err);
    }
}

async function loadHotspots() {
    try {
        const hotspots = await API.getHotspots();
        CivicMap.initHotspotMap("hotspotMap", hotspots, async (id) => {
            await handleMapUpvote(id);
        });
    } catch (err) {
        console.error("Failed to load hotspots:", err);
    }
}

// Global handler for map popup upvote
window.handleMapUpvote = async function(complaintId) {
    const user = API.getUser();
    if (!user) {
        alert("Please sign in or select a quick demo role to confirm civic issues.");
        window.location.href = "login.html";
        return;
    }
    try {
        const res = await API.confirmComplaint(complaintId);
        alert(`Thank you! Issue confirmed. Total citizen confirmations: ${res.upvotes}`);
        await loadHotspots();
        await loadPublicMetrics();
    } catch (err) {
        alert(err.message || "Could not confirm issue.");
    }
};

// Complaint Tracking Handlers
async function handleTrackComplaint() {
    const input = document.getElementById("trackInput");
    if (!input || !input.value.trim()) {
        alert("Please enter a valid complaint tracking ID.");
        return;
    }
    await quickTrack(input.value.trim());
}

async function quickTrack(uid) {
    try {
        const c = await API.trackComplaint(uid);
        showTrackingModal(c);
    } catch (err) {
        alert(`Grievance not found: ${err.message}`);
    }
}

function showTrackingModal(c) {
    const modal = document.getElementById("trackingModal");
    const titleEl = document.getElementById("modalTrackId");
    const bodyEl = document.getElementById("modalTrackBody");

    titleEl.innerText = `${c.complaint_uid} - Status Overview`;

    const timelineHtml = (c.timeline || []).map(t => `
        <div class="timeline-item">
            <div class="timeline-dot"></div>
            <div class="timeline-time">${t.changed_at}</div>
            <div class="timeline-text">
                <strong>${t.new_status}</strong>: ${t.remarks || 'Status updated'}
            </div>
        </div>
    `).join("");

    bodyEl.innerHTML = `
        <div style="margin-bottom:1.25rem;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                <span class="status-pill status-${c.status.toLowerCase().replace(/\s+/g, '-')}">${c.status}</span>
                <span class="priority-pill priority-${c.priority.toLowerCase()}">${c.priority} Priority</span>
            </div>
            <h3 style="font-size:1.15rem; margin-bottom:6px; color:var(--color-espresso);">${c.title}</h3>
            <p style="color:var(--color-mocha); font-size:0.9rem; margin-bottom:10px;">${c.description}</p>
            <div style="background:var(--color-bg); border:1px solid var(--color-sand); padding:10px; border-radius:8px; font-size:0.85rem;">
                <div>📍 <strong>Location:</strong> ${c.address || ''} (${c.ward_name || ''})</div>
                <div>🏢 <strong>Assigned Department:</strong> ${c.department_name || 'BBMP Central Triage'}</div>
                <div>⏱️ <strong>SLA Resolution Target:</strong> ${c.sla_due_at || 'Standard target'}</div>
            </div>
        </div>
        <div>
            <h4 style="font-size:0.95rem; font-weight:700; margin-bottom:8px; color:var(--color-espresso);">Audit & Resolution Timeline</h4>
            <div class="timeline">
                ${timelineHtml || '<p style="color:var(--color-mocha); font-size:0.85rem;">No timeline events recorded yet.</p>'}
            </div>
        </div>
    `;

    modal.classList.add("active");
}

function closeTrackingModal() {
    const modal = document.getElementById("trackingModal");
    if (modal) modal.classList.remove("active");
}

// Quick Demo Login Helper for Evaluator Convenience
async function quickLogin(email, password) {
    try {
        await API.login(email, password);
        window.location.href = "portal.html";
    } catch (err) {
        alert("Demo login failed: " + err.message);
    }
}
