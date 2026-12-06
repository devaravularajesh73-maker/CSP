/**
 * CIVIX.AI — Floating & Subtle Neutral Lighting Controller
 * Preserves existing Neutral Elegance theme & dashboard layouts while adding
 * light/dark neutral mode, cursor spotlight, click ripples, ambient orbs,
 * view transitions, and notification animations.
 */
const SmartCityUI = {
    isDark: false,

    init() {
        const saved = localStorage.getItem("civix_portal_theme");
        // Keep user preference; default gracefully to crisp light mode unless dark saved or OS prefers dark
        if (saved === "dark" || (!saved && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches)) {
            this.setDarkTheme(true, false);
        } else {
            this.setDarkTheme(false, false);
        }

        this.mountAmbientOrbs();
        this.bindCursorSpotlight();
        this.bindButtonRipples();
        this.watchNotificationBell();
        this.hookViewTransitions();
    },

    setDarkTheme(dark, syncChat = true) {
        this.isDark = Boolean(dark);
        document.body.classList.toggle("theme-neutral-dark", this.isDark);
        localStorage.setItem("civix_portal_theme", this.isDark ? "dark" : "light");

        const btn = document.getElementById("scThemeToggleBtn");
        if (btn) {
            btn.innerText = this.isDark ? "☀️ Light Mode" : "🌙 Dark Mode";
        }
        if (syncChat && typeof FloatingChatbot !== "undefined" && FloatingChatbot.setTheme) {
            FloatingChatbot.setTheme(this.isDark);
        }
    },

    toggleTheme() {
        this.setDarkTheme(!this.isDark, true);
    },

    mountAmbientOrbs() {
        if (document.querySelector(".sc-ambient-bg")) return;
        const bg = document.createElement("div");
        bg.className = "sc-ambient-bg";
        bg.innerHTML = `<div class="sc-ambient-orb sc-orb-1"></div><div class="sc-ambient-orb sc-orb-2"></div><div class="sc-ambient-orb sc-orb-3"></div>`;
        document.body.prepend(bg);
    },

    bindCursorSpotlight() {
        document.addEventListener("mousemove", (e) => {
            const card = e.target.closest(".card, .stat-card, .ai-advisor-box, .search-card");
            if (!card) return;
            if (!card.classList.contains("spotlight-card")) card.classList.add("spotlight-card");
            const rect = card.getBoundingClientRect();
            card.style.setProperty("--mx", `${e.clientX - rect.left}px`);
            card.style.setProperty("--my", `${e.clientY - rect.top}px`);
        });
    },

    bindButtonRipples() {
        document.addEventListener("click", (e) => {
            const btn = e.target.closest(".btn, .demo-pill");
            if (!btn) return;
            const rect = btn.getBoundingClientRect();
            const size = Math.max(rect.width, rect.height);
            const ripple = document.createElement("span");
            ripple.className = "sc-ripple-wave";
            ripple.style.width = ripple.style.height = `${size}px`;
            ripple.style.left = `${e.clientX - rect.left - size / 2}px`;
            ripple.style.top = `${e.clientY - rect.top - size / 2}px`;
            btn.appendChild(ripple);
            setTimeout(() => ripple.remove(), 580);
        });
    },

    watchNotificationBell() {
        setInterval(() => {
            const badge = document.getElementById("notifBadge");
            const bell = document.getElementById("notifBellBtn");
            if (!badge || !bell) return;
            const hasUnread = badge.style.display !== "none" && parseInt(badge.innerText || "0", 10) > 0;
            bell.classList.toggle("has-unread", hasUnread);
        }, 1200);
    },

    hookViewTransitions() {
        if (typeof window.showView === "function" && !window._nlShowViewWrapped) {
            const origShowView = window.showView;
            window.showView = function(viewId) {
                origShowView(viewId);
                const el = document.getElementById(`view-${viewId}`);
                if (el) {
                    el.classList.remove("nl-view-enter");
                    void el.offsetWidth; // trigger smooth entrance animation
                    el.classList.add("nl-view-enter");
                }
            };
            window._nlShowViewWrapped = true;
        }
    },

    // Keep no-op safe shims for existing callers without altering existing dashboard layouts
    renderCitizenEnhancements() {},
    renderTriageCommandCenter() {},
    renderWorkerEnhancements() {}
};

document.addEventListener("DOMContentLoaded", () => {
    SmartCityUI.init();
});
