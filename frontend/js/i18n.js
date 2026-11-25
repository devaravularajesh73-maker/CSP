/**
 * CIVIX.AI — Internationalization (i18n) Engine
 * Full bilingual support: English (en) and Kannada (kn - ಕನ್ನಡ)
 * Aligned with CIVIX-AI UI/UX Specification v1.0
 */
const I18N_DICTIONARY = {
    en: {
        // Navigation & Branding
        appName: "CIVIX.AI",
        tagline: "Namma Ooru, Namma Javabdari — Report. Track. Resolve.",
        navHome: "Public Dashboard",
        navHotspots: "Hotspot Map",
        navTrack: "Track Issue",
        navPortal: "Portal",
        navLogin: "Sign In",
        navRegister: "Register",
        navLogout: "Sign Out",
        langSwitch: "ಕನ್ನಡ",

        // Hero & Search
        heroTitle: "Smarter, Accountable Civic Solutions for Bengaluru",
        heroSubtitle: "Report garbage accumulation, dangerous potholes, broken streetlights, blocked drainage and water leaks. AI-assisted agents classify complaints, estimate urgency, identify duplicates and route cases to the right department.",
        btnReportIssue: "Report a Civic Issue",
        btnExploreHotspots: "View Live Hotspot Map",
        btnPublicScorecard: "Municipal Transparency Scorecard",
        searchPlaceholder: "Enter Complaint Tracking ID (e.g. CMP-2026-1001)...",
        btnSearch: "Track Status",

        // How it Works (3-step flow per Section 19.5 & 19.6)
        stepReport: "Report",
        stepReportDesc: "Describe your issue with text, photo and location in under 2 mins",
        stepAIRoutes: "AI Routes",
        stepAIRoutesDesc: "Specialized agents classify, estimate urgency and assign teams",
        stepResolved: "Resolved",
        stepResolvedDesc: "Track resolution with photo proof and confirm or reopen",

        // Statistics Cards
        statTotal: "Total Grievances",
        statResolved: "Issues Resolved",
        statActive: "In Progress / Backlog",
        statRate: "Resolution Rate",
        statSatisfaction: "Citizen Satisfaction",

        // Roles
        roleCitizen: "Citizen",
        roleAdmin: "Administrator",
        roleOfficer: "Department Officer",
        roleWorker: "Field Worker",

        // Categories (Section 7)
        catGarbage: "Solid Waste Management (Garbage)",
        catPothole: "Roads / Engineering (Potholes)",
        catLighting: "Electrical Maintenance (Streetlights)",
        catDrainage: "Drainage / Sanitation",
        catWater: "Water Supply & Leakage",
        catHealth: "Public Health & Sanitation",
        catOther: "Other Civic Issue",

        // Priorities (Section 11)
        prioUrgent: "Urgent (6h SLA)",
        prioHigh: "High (24h SLA)",
        prioMedium: "Medium (48h SLA)",
        prioLow: "Low (72h SLA)",

        // Statuses (Section 6 & 19.7)
        statusSubmitted: "Submitted",
        statusReview: "AI Review",
        statusAssigned: "Assigned",
        statusInProgress: "In Progress",
        statusResolutionSubmitted: "Resolution Submitted",
        statusResolved: "Resolved",
        statusClosed: "Closed",
        statusRejected: "Rejected",
        statusReopened: "Reopened",
        statusDuplicate: "Duplicate-Linked",

        // Form Fields
        fieldTitle: "Complaint Title",
        fieldTitlePh: "E.g., Deep dangerous pothole on 80ft road near bus stop",
        fieldDesc: "Detailed Description (English or ಕನ್ನಡ)",
        fieldDescPh: "Describe the civic problem clearly. AI will auto-categorize and assess urgency in real-time...",
        fieldCategory: "Civic Category",
        fieldPriority: "Assessed Priority",
        fieldWard: "BBMP Ward & Zone",
        fieldAddress: "Street Address / Cross Road",
        fieldLandmark: "Prominent Landmark",
        fieldPhoto: "Upload Issue Photograph",
        fieldLocation: "Pinpoint Location on Map",
        btnUseMyLocation: "Detect My GPS Location",
        btnSubmitComplaint: "Submit Grievance to Municipality",

        // AI Transparency & Alerts (Section 19.11)
        aiAnalyzing: "Agentic AI is analyzing your complaint...",
        aiCategoryMatch: "AI Suggested Category",
        aiConfidence: "Confidence",
        aiPriorityMatch: "AI Assessed Urgency",
        aiDuplicateAlert: "Potential Duplicate Issue Detected!",
        aiDuplicateNotice: "Another resident reported a similar problem within 300m. You can confirm their report to expedite repair without creating duplicate work.",
        btnConfirmExisting: "Confirm Existing Report (+1 Upvote)",
        aiSuggestedLabel: "AI suggested",
        privacyNote: "🔒 Your phone number and exact address are not shown publicly.",

        // Empty States (Section 19.11)
        emptyComplaints: "No complaints yet. Report your first issue.",
        emptyTasks: "No active tasks assigned to you right now. Great work!",
        emptyTriage: "No complaints match current filters.",

        // Portal Panels
        portalWelcome: "Welcome back",
        tabMyComplaints: "My Reported Issues",
        tabNewComplaint: "Report New Grievance",
        tabTriageQueue: "AI Triage & Dispatch",
        tabWardMap: "Interactive Ward Map",
        tabDeptTasks: "Department Queue",
        tabFieldTasks: "Assigned Field Work",
        tabAnalytics: "Analytics & SLA Reports",
        tabAuditLogs: "Municipal Audit Trail",

        // Actions & Buttons
        btnAssignDept: "Assign Department & Worker",
        btnMarkProgress: "Start Work (In Progress)",
        btnUploadProof: "Upload Resolution Proof Photo",
        btnMarkResolved: "Mark Resolved",
        btnCloseComplaint: "Accept Resolution & Close",
        btnReopenComplaint: "Dispute & Reopen Issue",
        btnSubmitFeedback: "Submit Citizen Rating",
        confirmUpvote: "Confirm Issue (+1 Upvote)",

        // Table Headers
        thId: "Tracking ID",
        thTitle: "Title & Issue",
        thCategory: "Category",
        thWard: "Ward",
        thPriority: "Priority",
        thStatus: "Status",
        thAssignedTo: "Assigned To",
        thDate: "Date Reported",
        thActions: "Actions"
    },
    kn: {
        // Navigation & Branding
        appName: "ಸಿವಿಕ್ಸ್.ಎಐ (CIVIX.AI)",
        tagline: "ನಮ್ಮ ಊರು, ನಮ್ಮ ಜವಾಬ್ದಾರಿ — ವರದಿ. ಹಿಂಬಾಲಿಸಿ. ಪರಿಹರಿಸಿ.",
        navHome: "ಸಾರ್ವಜನಿಕ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್",
        navHotspots: "ಹಾಟ್‌ಸ್ಪಾಟ್ ನಕ್ಷೆ",
        navTrack: "ದೂರು ಸ್ಥಿತಿ ಪರಿಶೀಲನೆ",
        navPortal: "ಪೋರ್ಟಲ್",
        navLogin: "ಲಾಗಿನ್",
        navRegister: "ನೋಂದಣಿ",
        navLogout: "ಲಾಗ್‌ಔಟ್",
        langSwitch: "English",

        // Hero & Search
        heroTitle: "ಬೆಂಗಳೂರಿಗೆ ಸುಧಾರಿತ, ಜವಾಬ್ದಾರಿಯುತ ನಾಗರಿಕ ಪರಿಹಾರಗಳು",
        heroSubtitle: "ಕಸ ಸಂಗ್ರಹಣೆ, ರಸ್ತೆ ಗುಂಡಿ, ಕೆಟ್ಟ ಬೀದಿ ದೀಪಗಳು, ಚರಂಡಿ ಬ್ಲಾಕ್ ಮತ್ತು ನೀರಿನ ಸೋರಿಕೆಯನ್ನು ವರದಿ ಮಾಡಿ. ಕನ್ನಡ ಮತ್ತು ಇಂಗ್ಲಿಷ್ ಎಐ ಬೆಂಬಲದೊಂದಿಗೆ ಸ್ವಯಂಚಾಲಿತ ವಿಭಾಗೀಯ ನಿಯೋಜನೆ.",
        btnReportIssue: "ದೂರು ದಾಖಲಿಸಿ",
        btnExploreHotspots: "ಲೈವ್ ಹಾಟ್‌ಸ್ಪಾಟ್ ನಕ್ಷೆ",
        btnPublicScorecard: "ನಗರ ಪಾರದರ್ಶಕತೆ ಸ್ಕೋರ್‌ಕಾರ್ಡ್",
        searchPlaceholder: "ದೂರು ಟ್ರ್ಯಾಕಿಂಗ್ ಐಡಿ ನಮೂದಿಸಿ (ಉದಾ: CMP-2026-1001)...",
        btnSearch: "ಸ್ಥಿತಿ ಹುಡುಕಿ",

        // How it Works
        stepReport: "ವರದಿ ಮಾಡಿ",
        stepReportDesc: "ಪಠ್ಯ, ಫೋಟೋ ಮತ್ತು ಸ್ಥಳದೊಂದಿಗೆ ನಿಮ್ಮ ಸಮಸ್ಯೆಯನ್ನು ೨ ನಿಮಿಷಗಳಲ್ಲಿ ವಿವರಿಸಿ",
        stepAIRoutes: "ಎಐ ನಿಯೋಜನೆ",
        stepAIRoutesDesc: "ನಮ್ಮ ಎಐ ಏಜೆಂಟ್‌ಗಳು ವರ್ಗೀಕರಿಸಿ, ತುರ್ತುಸ್ಥಿತಿ ಅಂದಾಜಿಸಿ ವಿಭಾಗಕ್ಕೆ ಕಳುಹಿಸುತ್ತವೆ",
        stepResolved: "ಪರಿಹಾರ",
        stepResolvedDesc: "ಪುರಾವೆ ಫೋಟೋದೊಂದಿಗೆ ಪ್ರಗತಿ ಪರಿಶೀಲಿಸಿ ಪರಿಹಾರ ದೃಢೀಕರಿಸಿ",

        // Statistics Cards
        statTotal: "ಒಟ್ಟು ದಾಖಲಾದ ದೂರುಗಳು",
        statResolved: "ಪರಿಹರಿಸಲಾದ ದೂರುಗಳು",
        statActive: "ಪ್ರಗತಿಯಲ್ಲಿರುವ ದೂರುಗಳು",
        statRate: "ಪರಿಹಾರ ಶೇಕಡಾವಾರು",
        statSatisfaction: "ನಾಗರಿಕರ ತೃಪ್ತಿ ರೇಟಿಂಗ್",

        // Roles
        roleCitizen: "ನಾಗರಿಕ (Citizen)",
        roleAdmin: "ಮುಖ್ಯ ಆಡಳಿತಾಧಿಕಾರಿ (Admin)",
        roleOfficer: "ವಿಭಾಗೀಯ ಅಧಿಕಾರಿ (Officer)",
        roleWorker: "ಕ್ಷೇತ್ರ ಸಿಬ್ಬಂದಿ (Field Worker)",

        // Categories
        catGarbage: "ಘನತ್ಯಾಜ್ಯ ನಿರ್ವಹಣೆ (ಕಸ)",
        catPothole: "ರಸ್ತೆಗಳು ಮತ್ತು ಎಂಜಿನಿಯರಿಂಗ್ (ಗುಂಡಿಗಳು)",
        catLighting: "ವಿದ್ಯುತ್ ನಿರ್ವಹಣೆ (ಬೀದಿ ದೀಪ)",
        catDrainage: "ಒಳಚರಂಡಿ ಮತ್ತು ನೈರ್ಮಲ್ಯ",
        catWater: "ಕುಡಿಯುವ ನೀರಿನ ಸೋರಿಕೆ ಮತ್ತು ಸರಬರಾಜು",
        catHealth: "ಸಾರ್ವಜನಿಕ ನೈರ್ಮಲ್ಯ ಮತ್ತು ಆರೋಗ್ಯ",
        catOther: "ಇತರೆ ನಾಗರಿಕ ಸಮಸ್ಯೆಗಳು",

        // Priorities
        prioUrgent: "ತುರ್ತು (೬ ಗಂಟೆಗಳ ಗಡುವು)",
        prioHigh: "ಹೆಚ್ಚಿನ ಆದ್ಯತೆ (೨೪ ಗಂಟೆ)",
        prioMedium: "ಮಧ್ಯಮ ಆದ್ಯತೆ (೪೮ ಗಂಟೆ)",
        prioLow: "ಕಡಿಮೆ ಆದ್ಯತೆ (೭೨ ಗಂಟೆ)",

        // Statuses
        statusSubmitted: "ದಾಖಲಾಗಿದೆ",
        statusReview: "ಎಐ ಪರಿಶೀಲನೆ",
        statusAssigned: "ಸಿಬ್ಬಂದಿಗೆ ನಿಯೋಜಿಸಲಾಗಿದೆ",
        statusInProgress: "ಕೆಲಸ ಪ್ರಗತಿಯಲ್ಲಿದೆ",
        statusResolutionSubmitted: "ಪರಿಹಾರ ಸಲ್ಲಿಸಲಾಗಿದೆ",
        statusResolved: "ಪರಿಹರಿಸಲಾಗಿದೆ",
        statusClosed: "ಮುಕ್ತಾಯಗೊಂಡಿದೆ",
        statusRejected: "ತಿರಸ್ಕರಿಸಲಾಗಿದೆ",
        statusReopened: "ಮರುತೆರೆಯಲಾಗಿದೆ",
        statusDuplicate: "ನಕಲು ಲಿಂಕ್ ಮಾಡಲಾಗಿದೆ",

        // Form Fields
        fieldTitle: "ದೂರಿನ ಶೀರ್ಷಿಕೆ",
        fieldTitlePh: "ಉದಾ: ಬಸ್ ನಿಲ್ದಾಣದ ಬಳಿ ರಸ್ತೆಯಲ್ಲಿ ದೊಡ್ಡ ಅಪಾಯಕಾರಿ ಗುಂಡಿ ಬಿದ್ದಿದೆ",
        fieldDesc: "ವಿವರವಾದ ವಿವರಣೆ (ಕನ್ನಡ ಅಥವಾ English)",
        fieldDescPh: "ಸಮಸ್ಯೆಯನ್ನು ವಿವರವಾಗಿ ಬರೆಯಿರಿ. ಎಐ ತಂತ್ರಜ್ಞಾನವು ತಕ್ಷಣವೇ ವರ್ಗ ಮತ್ತು ತುರ್ತುಸ್ಥಿತಿಯನ್ನು ಗುರುತಿಸುತ್ತದೆ...",
        fieldCategory: "ದೂರಿನ ವಿಭಾಗ",
        fieldPriority: "ನಿರ್ಧರಿಸಿದ ಆದ್ಯತೆ",
        fieldWard: "ಬಿಬಿಎಂಪಿ ವಾರ್ಡ್ ಮತ್ತು ವಲಯ",
        fieldAddress: "ರಸ್ತೆ ವಿಳಾಸ / ಕ್ರಾಸ್ ರಸ್ತೆ",
        fieldLandmark: "ಪ್ರಮುಖ ಗುರುತಿನ ಸ್ಥಳ (ಲ್ಯಾಂಡ್‌ಮಾರ್ಕ್)",
        fieldPhoto: "ಸಮಸ್ಯೆಯ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ",
        fieldLocation: "ನಕ್ಷೆಯಲ್ಲಿ ಸ್ಥಳ ಗುರುತಿಸಿ",
        btnUseMyLocation: "ನನ್ನ ಜಿಪಿಎಸ್ ಸ್ಥಳ ಗುರುತಿಸಿ",
        btnSubmitComplaint: "ದೂರನ್ನು ಮಹಾನಗರ ಪಾಲಿಕೆಗೆ ಸಲ್ಲಿಸಿ",

        // AI Hints
        aiAnalyzing: "ದೂರನ್ನು ಎಐ ವಿಶ್ಲೇಷಿಸುತ್ತಿದೆ...",
        aiCategoryMatch: "ಎಐ ಶಿಫಾರಸು ಮಾಡಿದ ವಿಭಾಗ",
        aiConfidence: "ನಿಖರತೆ",
        aiPriorityMatch: "ಎಐ ಅಂದಾಜು ಮಾಡಿದ ಆದ್ಯತೆ",
        aiDuplicateAlert: "ಹತ್ತಿರದ ನಕಲು ದೂರು ಎಚ್ಚರಿಕೆ!",
        aiDuplicateNotice: "೩೦೦ ಮೀಟರ್ ವ್ಯಾಪ್ತಿಯಲ್ಲಿ ಮತ್ತೊಬ್ಬ ನಾಗರಿಕರು ಇದೇ ರೀತಿಯ ದೂರು ನೀಡಿದ್ದಾರೆ. ಹೊಸ ದೂರನ್ನು ದಾಖಲಿಸುವ ಬದಲಿಗೆ ಅವರ ದೂರಿಗೆ ಬೆಂಬಲ (+1) ನೀಡಬಹುದು.",
        btnConfirmExisting: "ಇದೇ ಸಮಸ್ಯೆಗೆ ಬೆಂಬಲ ನೀಡಿ (+1 Upvote)",
        aiSuggestedLabel: "ಎಐ ಶಿಫಾರಸು",
        privacyNote: "🔒 ನಿಮ್ಮ ಫೋನ್ ಸಂಖ್ಯೆ ಮತ್ತು ನಿಖರ ವಿಳಾಸವನ್ನು ಸಾರ್ವಜನಿಕವಾಗಿ ತೋರಿಸಲಾಗುವುದಿಲ್ಲ.",

        // Empty States
        emptyComplaints: "ಇನ್ನೂ ಯಾವುದೇ ದೂರುಗಳಿಲ್ಲ. ನಿಮ್ಮ ಮೊದಲ ಸಮಸ್ಯೆಯನ್ನು ವರದಿ ಮಾಡಿ.",
        emptyTasks: "ಯಾವುದೇ ಸಕ್ರಿಯ ಕಾರ್ಯಗಳಿಲ್ಲ. ಅದ್ಭುತ ಕೆಲಸ!",
        emptyTriage: "ಯಾವುದೇ ದೂರುಗಳು ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ.",

        // Portal Panels
        portalWelcome: "ಸ್ವಾಗತ",
        tabMyComplaints: "ನನ್ನ ದೂರುಗಳು",
        tabNewComplaint: "ಹೊಸ ದೂರು ದಾಖಲಿಸಿ",
        tabTriageQueue: "ಎಐ ಪರಿಶೀಲನೆ ಮತ್ತು ನಿಯೋಜನೆ",
        tabWardMap: "ಪಾಲಿಕೆ ವಾರ್ಡ್ ನಕ್ಷೆ",
        tabDeptTasks: "ವಿಭಾಗೀಯ ಕಾರ್ಯಗಳು",
        tabFieldTasks: "ಕ್ಷೇತ್ರ ಪರಿಹಾರ ಕಾರ್ಯಗಳು",
        tabAnalytics: "ವಿಶ್ಲೇಷಣೆ ಮತ್ತು ಎಸ್‌ಎಲ್‌ಎ ವರದಿಗಳು",
        tabAuditLogs: "ಆಡಳಿತ ಲೆಕ್ಕಪರಿಶೋಧನೆ ಲಾಗ್",

        // Actions & Buttons
        btnAssignDept: "ವಿಭಾಗ ಮತ್ತು ಸಿಬ್ಬಂದಿ ನಿಯೋಜಿಸಿ",
        btnMarkProgress: "ಕೆಲಸ ಪ್ರಾರಂಭಿಸಿ (In Progress)",
        btnUploadProof: "ಪರಿಹಾರದ ಪುರಾವೆ ಫೋಟೋ ಅಪ್‌ಲೋಡ್",
        btnMarkResolved: "ಪರಿಹರಿಸಲಾಗಿದೆ ಎಂದು ಗುರುತಿಸಿ",
        btnCloseComplaint: "ಪರಿಹಾರ ಒಪ್ಪಿ ದೂರು ಮುಕ್ತಾಯಗೊಳಿಸಿ",
        btnReopenComplaint: "ಅಸಮಾಧಾನ - ದೂರು ಮರುತೆರೆಯಿರಿ",
        btnSubmitFeedback: "ನಾಗರಿಕರ ರೇಟಿಂಗ್ ಸಲ್ಲಿಸಿ",
        confirmUpvote: "ದೂರು ದೃಢೀಕರಿಸಿ (+1 Upvote)",

        // Table Headers
        thId: "ಟ್ರ್ಯಾಕಿಂಗ್ ಐಡಿ",
        thTitle: "ಶೀರ್ಷಿಕೆ ಮತ್ತು ಸಮಸ್ಯೆ",
        thCategory: "ವಿಭಾಗ",
        thWard: "ವಾರ್ಡ್",
        thPriority: "ಆದ್ಯತೆ",
        thStatus: "ಸ್ಥಿತಿ",
        thAssignedTo: "ನಿಯೋಜಿತ ಅಧಿಕಾರಿ",
        thDate: "ದಾಖಲಾದ ದಿನಾಂಕ",
        thActions: "ಕ್ರಮಗಳು"
    }
};

let currentLang = localStorage.getItem("app_lang") || "en";

function getLang() {
    return currentLang;
}

function setLang(lang) {
    if (lang === "en" || lang === "kn") {
        currentLang = lang;
        localStorage.setItem("app_lang", lang);
        document.documentElement.lang = lang;
        if (lang === "kn") {
            document.body.classList.add("lang-kn");
        } else {
            document.body.classList.remove("lang-kn");
        }
        applyLanguage();
    }
}

function toggleLang() {
    setLang(currentLang === "en" ? "kn" : "en");
}

function t(key, defaultVal = "") {
    const dict = I18N_DICTIONARY[currentLang] || I18N_DICTIONARY["en"];
    return dict[key] || defaultVal || key;
}

function applyLanguage() {
    const elements = document.querySelectorAll("[data-i18n]");
    elements.forEach(el => {
        const key = el.getAttribute("data-i18n");
        const translation = t(key);
        if (translation) {
            if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
                if (el.hasAttribute("placeholder")) {
                    el.placeholder = translation;
                }
            } else {
                el.innerText = translation;
            }
        }
    });

    // Update language switch button text
    const langBtn = document.getElementById("langToggleBtn");
    if (langBtn) {
        langBtn.innerText = currentLang === "en" ? "ಕನ್ನಡ" : "English";
    }
}

document.addEventListener("DOMContentLoaded", () => {
    if (currentLang === "kn") {
        document.body.classList.add("lang-kn");
        document.documentElement.lang = "kn";
    }
    applyLanguage();
});
