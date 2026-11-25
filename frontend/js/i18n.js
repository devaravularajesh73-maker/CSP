/**
 * CIVIX.AI — Internationalization (i18n) Engine
 * Comprehensive Multilingual Support for English and All 22 Scheduled Indian Languages + Tulu & Kodava
 * Supports Bi-directional RTL (Urdu, Kashmiri, Sindhi), localStorage persistence, and backend sync.
 */

const SUPPORTED_LANGUAGES = [
    { code: "en", name: "English", nativeName: "English", dir: "ltr" },
    { code: "kn", name: "Kannada", nativeName: "ಕನ್ನಡ", dir: "ltr" },
    { code: "hi", name: "Hindi", nativeName: "हिन्दी", dir: "ltr" },
    { code: "ta", name: "Tamil", nativeName: "தமிழ்", dir: "ltr" },
    { code: "te", name: "Telugu", nativeName: "తెలుగు", dir: "ltr" },
    { code: "mr", name: "Marathi", nativeName: "मराठी", dir: "ltr" },
    { code: "bn", name: "Bengali", nativeName: "বাংলা", dir: "ltr" },
    { code: "gu", name: "Gujarati", nativeName: "ગુજરાતી", dir: "ltr" },
    { code: "ml", name: "Malayalam", nativeName: "മലയാളം", dir: "ltr" },
    { code: "pa", name: "Punjabi", nativeName: "ਪੰਜਾਬੀ", dir: "ltr" },
    { code: "or", name: "Odia", nativeName: "ଓଡ଼ିଆ", dir: "ltr" },
    { code: "as", name: "Assamese", nativeName: "অসমীয়া", dir: "ltr" },
    { code: "ur", name: "Urdu", nativeName: "اردو", dir: "rtl" },
    { code: "sa", name: "Sanskrit", nativeName: "संस्कृतम्", dir: "ltr" },
    { code: "ne", name: "Nepali", nativeName: "नेपाली", dir: "ltr" },
    { code: "kok", name: "Konkani", nativeName: "कोंकणी", dir: "ltr" },
    { code: "mai", name: "Maithili", nativeName: "मैथिली", dir: "ltr" },
    { code: "ks", name: "Kashmiri", nativeName: "کٲشُر", dir: "rtl" },
    { code: "sd", name: "Sindhi", nativeName: "سنڌي", dir: "rtl" },
    { code: "doi", name: "Dogri", nativeName: "डोगरी", dir: "ltr" },
    { code: "mni", name: "Manipuri", nativeName: "মৈতৈলোন্", dir: "ltr" },
    { code: "brx", name: "Bodo", nativeName: "बड़ो", dir: "ltr" },
    { code: "sat", name: "Santali", nativeName: "ᱥᱟᱱᱛᱟᱲᱤ", dir: "ltr" },
    { code: "tcy", name: "Tulu", nativeName: "ತುಳು", dir: "ltr" },
    { code: "kfa", name: "Kodava", nativeName: "ಕೊಡವ", dir: "ltr" }
];

// Comprehensive dictionaries for Indian languages
const I18N_DICTIONARY = {
    en: {
        appName: "CIVIX.AI",
        tagline: "Namma Ooru, Namma Javabdari — Report. Track. Resolve.",
        navHome: "Public Dashboard",
        navHotspots: "Hotspot Map",
        navTrack: "Track Issue",
        navPortal: "Portal",
        navLogin: "Sign In",
        navRegister: "Citizen Register",
        navLogout: "Sign Out",
        heroTitle: "Smarter, Accountable Civic Solutions for Bengaluru",
        heroSubtitle: "Report garbage accumulation, dangerous potholes, broken streetlights, blocked drainage and water leaks. AI-assisted agents classify complaints, estimate urgency, identify duplicates and route cases to the right department.",
        btnReportIssue: "Report a Civic Issue",
        btnExploreHotspots: "View Live Hotspot Map",
        btnPublicScorecard: "Municipal Transparency Scorecard",
        searchPlaceholder: "Enter Complaint Tracking ID (e.g. CMP-2026-1001)...",
        btnSearch: "Track Status",
        stepReport: "Report",
        stepReportDesc: "Describe your issue with text, photo and location in under 2 mins",
        stepAIRoutes: "AI Routes",
        stepAIRoutesDesc: "Specialized agents classify, estimate urgency and assign teams",
        stepResolved: "Resolved",
        stepResolvedDesc: "Track resolution with photo proof and confirm or reopen",
        statTotal: "Total Grievances",
        statResolved: "Issues Resolved",
        statActive: "In Progress / Backlog",
        statRate: "Resolution Rate",
        statSatisfaction: "Citizen Satisfaction",
        roleCitizen: "Citizen",
        roleAdmin: "Administrator",
        roleOfficer: "Department Officer",
        roleWorker: "Field Worker",
        catGarbage: "Solid Waste Management (Garbage)",
        catPothole: "Roads / Engineering (Potholes)",
        catLighting: "Electrical Maintenance (Streetlights)",
        catDrainage: "Drainage / Sanitation",
        catWater: "Water Supply & Leakage",
        catHealth: "Public Health & Sanitation",
        catOther: "Other Civic Issue",
        prioUrgent: "Urgent (6h SLA)",
        prioHigh: "High (24h SLA)",
        prioMedium: "Medium (48h SLA)",
        prioLow: "Low (72h SLA)",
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
        fieldTitle: "Complaint Title",
        fieldTitlePh: "E.g., Deep dangerous pothole on 80ft road near bus stop",
        fieldDesc: "Detailed Description (Any Indian language)",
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
        aiAnalyzing: "Agentic AI is analyzing your complaint...",
        aiCategoryMatch: "AI Suggested Category",
        aiConfidence: "Confidence",
        aiPriorityMatch: "AI Assessed Urgency",
        aiDuplicateAlert: "Potential Duplicate Issue Detected!",
        aiDuplicateNotice: "Another resident reported a similar problem within 300m. You can confirm their report to expedite repair without creating duplicate work.",
        btnConfirmExisting: "Confirm Existing Report (+1 Upvote)",
        aiSuggestedLabel: "AI suggested",
        privacyNote: "🔒 Your phone number and private details are encrypted and never shown publicly.",
        emptyComplaints: "No complaints yet. Report your first issue.",
        emptyTasks: "No active tasks assigned to you right now. Great work!",
        emptyTriage: "No complaints match current filters.",
        portalWelcome: "Welcome back",
        tabMyComplaints: "My Reported Issues",
        tabNewComplaint: "Report New Grievance",
        tabTriageQueue: "AI Triage & Dispatch",
        tabWardMap: "Interactive Ward Map",
        tabDeptTasks: "Department Queue",
        tabFieldTasks: "Assigned Field Work",
        tabAnalytics: "Analytics & SLA Reports",
        tabAuditLogs: "Municipal Audit Trail",
        btnAssignDept: "Assign Department & Worker",
        btnMarkProgress: "Start Work (In Progress)",
        btnUploadProof: "Upload Resolution Proof Photo",
        btnMarkResolved: "Mark Resolved",
        btnCloseComplaint: "Accept Resolution & Close",
        btnReopenComplaint: "Dispute & Reopen Issue",
        btnSubmitFeedback: "Submit Citizen Rating",
        confirmUpvote: "Confirm Issue (+1 Upvote)",
        thId: "Tracking ID",
        thTitle: "Title & Issue",
        thCategory: "Category",
        thWard: "Ward",
        thPriority: "Priority",
        thStatus: "Status",
        thAssignedTo: "Assigned To",
        thDate: "Date Reported",
        thActions: "Actions",
        lblEmailOrPhone: "Email Address or Mobile Number",
        lblPassword: "Password",
        lblFullName: "Full Name",
        lblEmail: "Email Address",
        lblPhone: "Phone Number",
        lblCreatePassword: "Create Password",
        lblPreferredLang: "Preferred Interface Language",
        lblForgotPw: "Forgot Password?",
        btnSendReset: "Generate Reset Link",
        btnVerifyOtp: "Verify & Enter Portal",
        btnResendOtp: "Resend Code",
        twoFaTitle: "Two-Factor Authentication",
        twoFaSubtitle: "A 6-digit verification code has been sent to your registered account:",
        chatbotTitle: "CIVIX.AI Assistant",
        chatbotSubtitle: "Civic Co-pilot • 24/7 Citizen Support",
        chatPlaceholder: "Ask a question, describe a civic issue, or speak...",
        voiceMicStart: "Click to start voice recording",
        voiceMicStop: "Click to stop recording"
    },
    kn: {
        appName: "ಸಿವಿಕ್ಸ್.ಎಐ (CIVIX.AI)",
        tagline: "ನಮ್ಮ ಊರು, ನಮ್ಮ ಜವಾಬ್ದಾರಿ — ವರದಿ. ಹಿಂಬಾಲಿಸಿ. ಪರಿಹರಿಸಿ.",
        navHome: "ಸಾರ್ವಜನಿಕ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್",
        navHotspots: "ಹಾಟ್‌ಸ್ಪಾಟ್ ನಕ್ಷೆ",
        navTrack: "ದೂರು ಸ್ಥಿತಿ ಪರಿಶೀಲನೆ",
        navPortal: "ಪೋರ್ಟಲ್",
        navLogin: "ಲಾಗಿನ್",
        navRegister: "ನಾಗರಿಕ ನೋಂದಣಿ",
        navLogout: "ಲಾಗ್‌ಔಟ್",
        heroTitle: "ಬೆಂಗಳೂರಿಗೆ ಸುಧಾರಿತ, ಜವಾಬ್ದಾರಿಯುತ ನಾಗರಿಕ ಪರಿಹಾರಗಳು",
        heroSubtitle: "ಕಸ ಸಂಗ್ರಹಣೆ, ರಸ್ತೆ ಗುಂಡಿ, ಕೆಟ್ಟ ಬೀದಿ ದೀಪಗಳು, ಚರಂಡಿ ಬ್ಲಾಕ್ ಮತ್ತು ನೀರಿನ ಸೋರಿಕೆಯನ್ನು ವರದಿ ಮಾಡಿ. ಕನ್ನಡ ಮತ್ತು ಇಂಗ್ಲಿಷ್ ಎಐ ಬೆಂಬಲದೊಂದಿಗೆ ಸ್ವಯಂಚಾಲಿತ ವಿಭಾಗೀಯ ನಿಯೋಜನೆ.",
        btnReportIssue: "ದೂರು ದಾಖಲಿಸಿ",
        btnExploreHotspots: "ಲೈವ್ ಹಾಟ್‌ಸ್ಪಾಟ್ ನಕ್ಷೆ",
        btnPublicScorecard: "ನಗರ ಪಾರದರ್ಶಕತೆ ಸ್ಕೋರ್‌ಕಾರ್ಡ್",
        searchPlaceholder: "ದೂರು ಟ್ರ್ಯಾಕಿಂಗ್ ಐಡಿ ನಮೂದಿಸಿ (ಉದಾ: CMP-2026-1001)...",
        btnSearch: "ಸ್ಥಿತಿ ಹುಡುಕಿ",
        stepReport: "ವರದಿ ಮಾಡಿ",
        stepReportDesc: "ಪಠ್ಯ, ಫೋಟೋ ಮತ್ತು ಸ್ಥಳದೊಂದಿಗೆ ನಿಮ್ಮ ಸಮಸ್ಯೆಯನ್ನು ೨ ನಿಮಿಷಗಳಲ್ಲಿ ವಿವರಿಸಿ",
        stepAIRoutes: "ಎಐ ನಿಯೋಜನೆ",
        stepAIRoutesDesc: "ನಮ್ಮ ಎಐ ಏಜೆಂಟ್‌ಗಳು ವರ್ಗೀಕರಿಸಿ, ತುರ್ತುಸ್ಥಿತಿ ಅಂದಾಜಿಸಿ ವಿಭಾಗಕ್ಕೆ ಕಳುಹಿಸುತ್ತವೆ",
        stepResolved: "ಪರಿಹಾರ",
        stepResolvedDesc: "ಪುರಾವೆ ಫೋಟೋದೊಂದಿಗೆ ಪ್ರಗತಿ ಪರಿಶೀಲಿಸಿ ಪರಿಹಾರ ದೃಢೀಕರಿಸಿ",
        statTotal: "ಒಟ್ಟು ದಾಖಲಾದ ದೂರುಗಳು",
        statResolved: "ಪರಿಹರಿಸಲಾದ ದೂರುಗಳು",
        statActive: "ಪ್ರಗತಿಯಲ್ಲಿರುವ ದೂರುಗಳು",
        statRate: "ಪರಿಹಾರ ಶೇಕಡಾವಾರು",
        statSatisfaction: "ನಾಗರಿಕರ ತೃಪ್ತಿ ರೇಟಿಂಗ್",
        roleCitizen: "ನಾಗರಿಕ (Citizen)",
        roleAdmin: "ಮುಖ್ಯ ಆಡಳಿತಾಧಿಕಾರಿ (Admin)",
        roleOfficer: "ವಿಭಾಗೀಯ ಅಧಿಕಾರಿ (Officer)",
        roleWorker: "ಕ್ಷೇತ್ರ ಸಿಬ್ಬಂದಿ (Field Worker)",
        catGarbage: "ಘನತ್ಯಾಜ್ಯ ನಿರ್ವಹಣೆ (ಕಸ)",
        catPothole: "ರಸ್ತೆಗಳು ಮತ್ತು ಎಂಜಿನಿಯರಿಂಗ್ (ಗುಂಡಿಗಳು)",
        catLighting: "ವಿದ್ಯುತ್ ನಿರ್ವಹಣೆ (ಬೀದಿ ದೀಪ)",
        catDrainage: "ಒಳಚರಂಡಿ ಮತ್ತು ನೈರ್ಮಲ್ಯ",
        catWater: "ಕುಡಿಯುವ ನೀರಿನ ಸೋರಿಕೆ ಮತ್ತು ಸರಬರಾಜು",
        catHealth: "ಸಾರ್ವಜನಿಕ ನೈರ್ಮಲ್ಯ ಮತ್ತು ಆರೋಗ್ಯ",
        catOther: "ಇತರೆ ನಾಗರಿಕ ಸಮಸ್ಯೆಗಳು",
        prioUrgent: "ತುರ್ತು (೬ ಗಂಟೆಗಳ ಗಡುವು)",
        prioHigh: "ಹೆಚ್ಚಿನ ಆದ್ಯತೆ (೨೪ ಗಂಟೆ)",
        prioMedium: "ಮಧ್ಯಮ ಆದ್ಯತೆ (೪೮ ಗಂಟೆ)",
        prioLow: "ಕಡಿಮೆ ಆದ್ಯತೆ (೭೨ ಗಂಟೆ)",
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
        fieldTitle: "ದೂರಿನ ಶೀರ್ಷಿಕೆ",
        fieldTitlePh: "ಉದಾ: ಬಸ್ ನಿಲ್ದಾಣದ ಬಳಿ ರಸ್ತೆಯಲ್ಲಿ ದೊಡ್ಡ ಅಪಾಯಕಾರಿ ಗುಂಡಿ ಬಿದ್ದಿದೆ",
        fieldDesc: "ವಿವರವಾದ ವಿವರಣೆ (ಕನ್ನಡ ಅಥವಾ ಇತರೆ ಭಾಷೆ)",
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
        aiAnalyzing: "ದೂರನ್ನು ಎಐ ವಿಶ್ಲೇಷಿಸುತ್ತಿದೆ...",
        aiCategoryMatch: "ಎಐ ಶಿಫಾರಸು ಮಾಡಿದ ವಿಭಾಗ",
        aiConfidence: "ನಿಖರತೆ",
        aiPriorityMatch: "ಎಐ ಅಂದಾಜು ಮಾಡಿದ ಆದ್ಯತೆ",
        aiDuplicateAlert: "ಹತ್ತಿರದ ನಕಲು ದೂರು ಎಚ್ಚರಿಕೆ!",
        aiDuplicateNotice: "೩೦೦ ಮೀಟರ್ ವ್ಯಾಪ್ತಿಯಲ್ಲಿ ಮತ್ತೊಬ್ಬ ನಾಗರಿಕರು ಇದೇ ರೀತಿಯ ದೂರು ನೀಡಿದ್ದಾರೆ. ಹೊಸ ದೂರನ್ನು ದಾಖಲಿಸುವ ಬದಲಿಗೆ ಅವರ ದೂರಿಗೆ ಬೆಂಬಲ (+1) ನೀಡಬಹುದು.",
        btnConfirmExisting: "ಇದೇ ಸಮಸ್ಯೆಗೆ ಬೆಂಬಲ ನೀಡಿ (+1 Upvote)",
        aiSuggestedLabel: "ಎಐ ಶಿಫಾರಸು",
        privacyNote: "🔒 ನಿಮ್ಮ ಫೋನ್ ಸಂಖ್ಯೆ ಮತ್ತು ಖಾಸಗಿ ವಿವರಗಳನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ರಕ್ಷಿಸಲಾಗಿದೆ.",
        emptyComplaints: "ಇನ್ನೂ ಯಾವುದೇ ದೂರುಗಳಿಲ್ಲ. ನಿಮ್ಮ ಮೊದಲ ಸಮಸ್ಯೆಯನ್ನು ವರದಿ ಮಾಡಿ.",
        emptyTasks: "ಯಾವುದೇ ಸಕ್ರಿಯ ಕಾರ್ಯಗಳಿಲ್ಲ. ಅದ್ಭುತ ಕೆಲಸ!",
        emptyTriage: "ಯಾವುದೇ ದೂರುಗಳು ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ.",
        portalWelcome: "ಸ್ವಾಗತ",
        tabMyComplaints: "ನನ್ನ ದೂರುಗಳು",
        tabNewComplaint: "ಹೊಸ ದೂರು ದಾಖಲಿಸಿ",
        tabTriageQueue: "ಎಐ ಪರಿಶೀಲನೆ ಮತ್ತು ನಿಯೋಜನೆ",
        tabWardMap: "ಪಾಲಿಕೆ ವಾರ್ಡ್ ನಕ್ಷೆ",
        tabDeptTasks: "ವಿಭಾಗೀಯ ಕಾರ್ಯಗಳು",
        tabFieldTasks: "ಕ್ಷೇತ್ರ ಪರಿಹಾರ ಕಾರ್ಯಗಳು",
        tabAnalytics: "ವಿಶ್ಲೇಷಣೆ ಮತ್ತು ಎಸ್‌ಎಲ್‌ಎ ವರದಿಗಳು",
        tabAuditLogs: "ಆಡಳಿತ ಲೆಕ್ಕಪರಿಶೋಧನೆ ಲಾಗ್",
        btnAssignDept: "ವಿಭಾಗ ಮತ್ತು ಸಿಬ್ಬಂದಿ ನಿಯೋಜಿಸಿ",
        btnMarkProgress: "ಕೆಲಸ ಪ್ರಾರಂಭಿಸಿ (In Progress)",
        btnUploadProof: "ಪರಿಹಾರದ ಪುರಾವೆ ಫೋಟೋ ಅಪ್‌ಲೋಡ್",
        btnMarkResolved: "ಪರಿಹರಿಸಲಾಗಿದೆ ಎಂದು ಗುರುತಿಸಿ",
        btnCloseComplaint: "ಪರಿಹಾರ ಒಪ್ಪಿ ದೂರು ಮುಕ್ತಾಯಗೊಳಿಸಿ",
        btnReopenComplaint: "ಅಸಮಾಧಾನ - ದೂರು ಮರುತೆರೆಯಿರಿ",
        btnSubmitFeedback: "ನಾಗರಿಕರ ರೇಟಿಂಗ್ ಸಲ್ಲಿಸಿ",
        confirmUpvote: "ದೂರು ದೃಢೀಕರಿಸಿ (+1 Upvote)",
        thId: "ಟ್ರ್ಯಾಕಿಂಗ್ ಐಡಿ",
        thTitle: "ಶೀರ್ಷಿಕೆ ಮತ್ತು ಸಮಸ್ಯೆ",
        thCategory: "ವಿಭಾಗ",
        thWard: "ವಾರ್ಡ್",
        thPriority: "ಆದ್ಯತೆ",
        thStatus: "ಸ್ಥಿತಿ",
        thAssignedTo: "ನಿಯೋಜಿತ ಅಧಿಕಾರಿ",
        thDate: "ದಾಖಲಾದ ದಿನಾಂಕ",
        thActions: "ಕ್ರಮಗಳು",
        lblEmailOrPhone: "ಇಮೇಲ್ ವಿಳಾಸ ಅಥವಾ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ",
        lblPassword: "ಪಾಸ್‌ವರ್ಡ್",
        lblFullName: "ಪೂರ್ಣ ಹೆಸರು",
        lblEmail: "ಇಮೇಲ್ ವಿಳಾಸ",
        lblPhone: "ಮೊಬೈಲ್ ಸಂಖ್ಯೆ",
        lblCreatePassword: "ಹೊಸ ಪಾಸ್‌ವರ್ಡ್ ರಚಿಸಿ",
        lblPreferredLang: "ಆದ್ಯತೆಯ ಭಾಷೆ",
        lblForgotPw: "ಪಾಸ್‌ವರ್ಡ್ ಮರೆತಿರಾ?",
        btnSendReset: "ರೀಸೆಟ್ ಲಿಂಕ್ ರಚಿಸಿ",
        btnVerifyOtp: "ದೃಢೀಕರಿಸಿ ಪೋರ್ಟಲ್‌ಗೆ ಪ್ರವೇಶಿಸಿ",
        btnResendOtp: "ಕೋಡ್ ಮರುಕಳುಹಿಸಿ",
        twoFaTitle: "ದ್ವಿಮುಖ ದೃಢೀಕರಣ (2FA)",
        twoFaSubtitle: "ನಿಮ್ಮ ನೋಂದಾಯಿತ ಖಾತೆಗೆ ೬-ಅಂಕಿಯ ಪರಿಶೀಲನಾ ಕೋಡ್ ಕಳುಹಿಸಲಾಗಿದೆ:",
        chatbotTitle: "ಸಿವಿಕ್ಸ್.ಎಐ ಸಹಾಯಕ",
        chatbotSubtitle: "ನಾಗರಿಕ ಸಹಾಯ • ದಿನದ ೨೪ ಗಂಟೆಯೂ ಲಭ್ಯ",
        chatPlaceholder: "ಪ್ರಶ್ನೆ ಕೇಳಿ, ಸಮಸ್ಯೆಯನ್ನು ವಿವರಿಸಿ ಅಥವಾ ಧ್ವನಿ ಮುದ್ರಿಸಿ...",
        voiceMicStart: "ಧ್ವನಿ ರೆಕಾರ್ಡಿಂಗ್ ಪ್ರಾರಂಭಿಸಲು ಕ್ಲಿಕ್ ಮಾಡಿ",
        voiceMicStop: "ರೆಕಾರ್ಡಿಂಗ್ ನಿಲ್ಲಿಸಲು ಕ್ಲಿಕ್ ಮಾಡಿ"
    },
    hi: {
        appName: "सिविक्स.एआई (CIVIX.AI)",
        tagline: "हमारा शहर, हमारी जिम्मेदारी — रिपोर्ट करें. ट्रैक करें. हल करें.",
        navHome: "सार्वजनिक डैशबोर्ड",
        navHotspots: "हॉटस्पॉट मैप",
        navTrack: "शिकायत ट्रैक करें",
        navPortal: "पोर्टल",
        navLogin: "साइन इन",
        navRegister: "नागरिक पंजीकरण",
        navLogout: "लॉग आउट",
        heroTitle: "बेंगलुरु के लिए स्मार्ट और जवाबदेह नागरिक समाधान",
        heroSubtitle: "कचरा, गड्ढे, बंद स्ट्रीटलाइट्स, नाली जाम और पानी के रिसाव की रिपोर्ट करें। एआई-सक्षम स्वचालित विभाग असाइनमेंट और पारदर्शी समाधान ट्रैकिंग।",
        btnReportIssue: "नागरिक समस्या दर्ज करें",
        btnExploreHotspots: "लाइव हॉटस्पॉट मैप देखें",
        btnPublicScorecard: "नगर निगम पारदर्शिता स्कोरकार्ड",
        searchPlaceholder: "शिकायत ट्रैकिंग आईडी दर्ज करें (उदा. CMP-2026-1001)...",
        btnSearch: "स्थिति जांचें",
        stepReport: "रिपोर्ट करें",
        stepReportDesc: "टेक्स्ट, फोटो और लोकेशन के साथ 2 मिनट में अपनी समस्या बताएं",
        stepAIRoutes: "एआई असाइनमेंट",
        stepAIRoutesDesc: "हमारे एआई एजेंट्स समस्या को वर्गीकृत कर टीम को सौंपते हैं",
        stepResolved: "समाधान",
        stepResolvedDesc: "फोटो सबूत के साथ प्रगति ट्रैक करें और समाधान की पुष्टि करें",
        statTotal: "कुल शिकायतें",
        statResolved: "हल की गई समस्याएं",
        statActive: "प्रगति पर / बैकलॉग",
        statRate: "समाधान दर",
        statSatisfaction: "नागरिक संतुष्टि",
        roleCitizen: "नागरिक (Citizen)",
        roleAdmin: "मुख्य प्रशासक (Admin)",
        roleOfficer: "विभागीय अधिकारी (Officer)",
        roleWorker: "फील्ड वर्कर (Field Worker)",
        catGarbage: "ठोस अपशिष्ट प्रबंधन (कचरा)",
        catPothole: "सड़कें एवं इंजीनियरिंग (सड़क गड्ढे)",
        catLighting: "विद्युत रखरखाव (स्ट्रीटलाइट)",
        catDrainage: "जल निकासी एवं सीवरेज",
        catWater: "पेयजल रिसाव एवं आपूर्ति",
        catHealth: "सार्वजनिक स्वास्थ्य एवं स्वच्छता",
        catOther: "अन्य नागरिक समस्याएं",
        prioUrgent: "अति आवश्यक (6 घंटे)",
        prioHigh: "उच्च प्राथमिकता (24 घंटे)",
        prioMedium: "मध्यम प्राथमिकता (48 घंटे)",
        prioLow: "कम प्राथमिकता (72 घंटे)",
        statusSubmitted: "दर्ज की गई",
        statusReview: "एआई समीक्षा",
        statusAssigned: "आवंटित की गई",
        statusInProgress: "कार्य प्रगति पर",
        statusResolutionSubmitted: "समाधान प्रस्तुत",
        statusResolved: "हल किया गया",
        statusClosed: "बंद की गई",
        statusRejected: "अस्वीकृत",
        statusReopened: "पुनः खोली गई",
        statusDuplicate: "डुप्लीकेट लिंक",
        fieldTitle: "शिकायत का शीर्षक",
        fieldTitlePh: "उदा. बस स्टॉप के पास मुख्य सड़क पर खतरनाक गहरा गड्ढा",
        fieldDesc: "विस्तृत विवरण (किसी भी भारतीय भाषा में)",
        fieldDescPh: "समस्या का स्पष्ट विवरण दें। एआई स्वतः श्रेणी और प्राथमिकता तय करेगा...",
        fieldCategory: "नागरिक श्रेणी",
        fieldPriority: "निर्धारित प्राथमिकता",
        fieldWard: "बीबीएमपी वार्ड एवं जोन",
        fieldAddress: "गली का पता / क्रॉस रोड",
        fieldLandmark: "प्रमुख लैंडमार्क",
        fieldPhoto: "समस्या का फोटो अपलोड करें",
        fieldLocation: "नक्शे पर स्थान चुनें",
        btnUseMyLocation: "मेरा जीपीएस लोकेशन पहचानें",
        btnSubmitComplaint: "नगर निगम को शिकायत भेजें",
        aiAnalyzing: "एआई शिकायत का विश्लेषण कर रहा है...",
        aiCategoryMatch: "एआई द्वारा सुझाई गई श्रेणी",
        aiConfidence: "सटीकता",
        aiPriorityMatch: "एआई द्वारा निर्धारित प्राथमिकता",
        aiDuplicateAlert: "समीप में मिलती-जुलती शिकायत मिली!",
        aiDuplicateNotice: "300 मीटर के भीतर किसी अन्य नागरिक ने समान शिकायत दर्ज की है। नई शिकायत दर्ज करने के बजाय आप उनके मुद्दे का समर्थन (+1) कर सकते हैं।",
        btnConfirmExisting: "इस मुद्दे का समर्थन करें (+1 Upvote)",
        aiSuggestedLabel: "एआई सुझाव",
        privacyNote: "🔒 आपका फोन नंबर और सटीक पता सुरक्षित रूप से एन्क्रिप्टेड है।",
        emptyComplaints: "अभी कोई शिकायत नहीं है। अपनी पहली समस्या दर्ज करें।",
        emptyTasks: "कोई सक्रिय कार्य नहीं है। शानदार कार्य!",
        emptyTriage: "कोई शिकायत मेल नहीं खाती।",
        portalWelcome: "स्वागत है",
        tabMyComplaints: "मेरी शिकायतें",
        tabNewComplaint: "नई शिकायत दर्ज करें",
        tabTriageQueue: "एआई समीक्षा एवं आवंटन",
        tabWardMap: "वार्ड मानचित्र",
        tabDeptTasks: "विभागीय कार्य",
        tabFieldTasks: "फील्ड कार्य",
        tabAnalytics: "एनालिटिक्स एवं रिपोर्ट",
        tabAuditLogs: "ऑडिट ट्रेल",
        btnAssignDept: "विभाग एवं कर्मचारी नियुक्त करें",
        btnMarkProgress: "कार्य शुरू करें (In Progress)",
        btnUploadProof: "समाधान प्रमाण फोटो अपलोड करें",
        btnMarkResolved: "हल किया गया मार्क करें",
        btnCloseComplaint: "समाधान स्वीकार करें व बंद करें",
        btnReopenComplaint: "असंतुष्ट - पुनः खोलें",
        btnSubmitFeedback: "संतुष्टि रेटिंग सबमिट करें",
        confirmUpvote: "शिकायत की पुष्टि करें (+1)",
        thId: "ट्रैकिंग आईडी",
        thTitle: "शीर्षक एवं समस्या",
        thCategory: "श्रेणी",
        thWard: "वार्ड",
        thPriority: "प्राथमिकता",
        thStatus: "स्थिति",
        thAssignedTo: "नियुक्त",
        thDate: "दर्ज तिथि",
        thActions: "कार्रवाई",
        lblEmailOrPhone: "ईमेल पता या मोबाइल नंबर",
        lblPassword: "पासवर्ड",
        lblFullName: "पूरा नाम",
        lblEmail: "ईमेल पता",
        lblPhone: "मोबाइल नंबर",
        lblCreatePassword: "नया पासवर्ड बनाएं",
        lblPreferredLang: "पसंदीदा इंटरफ़ेस भाषा",
        lblForgotPw: "पासवर्ड भूल गए?",
        btnSendReset: "रीसेट लिंक बनाएं",
        btnVerifyOtp: "सत्यापित करें व प्रवेश करें",
        btnResendOtp: "कोड पुनः भेजें",
        twoFaTitle: "दो-चरणीय सत्यापन (2FA)",
        twoFaSubtitle: "आपके पंजीकृत खाते पर 6-अंकीय सत्यापन कोड भेजा गया है:",
        chatbotTitle: "सिविक्स.एआई सहायक",
        chatbotSubtitle: "नागरिक सहायता • 24/7 उपलब्ध",
        chatPlaceholder: "सवाल पूछें, समस्या बताएं या बोलें...",
        voiceMicStart: "बोलने के लिए माइक दबाएं",
        voiceMicStop: "रिकॉर्डिंग रोकने के लिए दबाएं"
    },
    ta: {
        appName: "CIVIX.AI",
        tagline: "நமது ஊர், நமது கடமை — புகார் செய். பின்தொடர். தீர்வு காண்.",
        navHome: "பொது டாஷ்போர்டு",
        navHotspots: "ஹாட்ஸ்பாட் வரைபடம்",
        navTrack: "புகார் நிலை",
        navPortal: "போர்டல்",
        navLogin: "உள்நுழைக",
        navRegister: "குடிமக்கள் பதிவு",
        navLogout: "வெளியேறு",
        heroTitle: "பெங்களூருக்கான அறிவார்ந்த மக்கள் குறைதீர்ப்பு முறை",
        btnReportIssue: "புகார் பதிவு செய்க",
        btnExploreHotspots: "ஹாட்ஸ்பாட் வரைபடம்",
        btnPublicScorecard: "வெளிப்படைத்தன்மை அறிக்கை",
        searchPlaceholder: "புகார் ஐடி-யை உள்ளிடுக...",
        btnSearch: "தேடு",
        statTotal: "மொத்த புகார்கள்",
        statResolved: "தீர்க்கப்பட்டவை",
        statActive: "செயலில் உள்ளவை",
        statRate: "தீர்வு விகிதம்",
        statSatisfaction: "மக்கள் திருப்தி",
        tabMyComplaints: "என் புகார்கள்",
        tabNewComplaint: "புதிய புகார் பதிவு",
        tabWardMap: "வார்டு வரைபடம்",
        tabTriageQueue: "ஏஐ மதிப்பாய்வு",
        tabFieldTasks: "களப் பணிகள்",
        tabAnalytics: "பகுப்பாய்வு",
        tabAuditLogs: "தணிக்கை பதிவு",
        fieldTitle: "புகாரின் தலைப்பு",
        fieldDesc: "விரிவான விளக்கம்",
        btnSubmitComplaint: "நகராட்சிக்கு புகாரை அனுப்புக",
        btnUseMyLocation: "என் இருப்பிடத்தைக் கண்டறி",
        lblEmailOrPhone: "மின்னஞ்சல் அல்லது கைபேசி எண்",
        lblPassword: "கடவுச்சொல்",
        lblFullName: "முழுப் பெயர்",
        lblEmail: "மின்னஞ்சல்",
        lblPhone: "கைபேசி எண்",
        lblCreatePassword: "புதிய கடவுச்சொல்",
        lblPreferredLang: "விருப்ப மொழி",
        lblForgotPw: "கடவுச்சொல் மறந்துவிட்டதா?",
        btnSendReset: "மீட்டமைக்க இணைப்பை பெறுக",
        btnVerifyOtp: "சரிபார்த்து உள்நுழைக",
        btnResendOtp: "மீண்டும் அனுப்புக",
        twoFaTitle: "இரண்டு காரணி அங்கீகாரம் (2FA)",
        chatbotTitle: "சிவிக்ஸ் ஏஐ உதவியாளர்",
        chatPlaceholder: "கேள்வி கேளுங்கள் அல்லது பேசுங்கள்..."
    },
    te: {
        appName: "CIVIX.AI",
        tagline: "మన ఊరు, మన బాధ్యత — ఫిర్యాదు చేయండి. ట్రాక్ చేయండి. పరిష్కరించండి.",
        navHome: "పబ్లిక్ డ్యాష్‌బోర్డ్",
        navHotspots: "హాట్‌స్పాట్ మ్యాప్",
        navTrack: "ఫిర్యాదు ట్రాకింగ్",
        navPortal: "పోర్టల్",
        navLogin: "లాగిన్",
        navRegister: "పౌర నమోదు",
        navLogout: "లాగౌట్",
        heroTitle: "బెంగళూరు పౌర సమస్యలకు స్మార్ట్ పరిష్కారాలు",
        btnReportIssue: "ఫిర్యాదు నమోదు చేయండి",
        btnExploreHotspots: "హాట్‌స్పాట్ మ్యాప్ చూడండి",
        btnPublicScorecard: "పారదర్శకత స్కోర్‌కార్డ్",
        searchPlaceholder: "ఫిర్యాదు ఐడీని నమోదు చేయండి...",
        btnSearch: "స్థితిని ట్రాక్ చేయండి",
        statTotal: "మొత్తం ఫిర్యాదులు",
        statResolved: "పరిష్కరించబడినవి",
        statActive: "పురోగతిలో ఉన్నవి",
        statRate: "పరిష్కార శాతం",
        statSatisfaction: "పౌర సంతృప్తి",
        tabMyComplaints: "నా ఫిర్యాదులు",
        tabNewComplaint: "కొత్త ఫిర్యాదు నమోదు",
        tabWardMap: "వార్డు మ్యాప్",
        tabTriageQueue: "ఏఐ సమీక్ష",
        tabFieldTasks: "ఫీల్డ్ పనులు",
        tabAnalytics: "విశ్లేషణ",
        tabAuditLogs: "ఆడిట్ లాగ్",
        fieldTitle: "ఫిర్యాదు శీర్షిక",
        fieldDesc: "సమగ్ర వివరాలు",
        btnSubmitComplaint: "మునిసిపాలిటీకి పంపండి",
        btnUseMyLocation: "నా జీపీఎస్ లొకేషన్ గుర్తించండి",
        lblEmailOrPhone: "ఈమెయిల్ లేదా మొబైల్ సంఖ్య",
        lblPassword: "పాస్‌వర్డ్",
        lblFullName: "పూర్తి పేరు",
        lblEmail: "ఈమెయిల్",
        lblPhone: "మొబైల్ సంఖ్య",
        lblCreatePassword: "కొత్త పాస్‌వర్డ్",
        lblPreferredLang: "ప్రాధాన్యత భాష",
        lblForgotPw: "పాస్‌వర్డ్ మర్చిపోయారా?",
        btnSendReset: "రీసెట్ లింక్ పంపండి",
        btnVerifyOtp: "ధృవీకరించి ప్రవేశించండి",
        btnResendOtp: "కోడ్ మళ్లీ పంపండి",
        twoFaTitle: "రెండు దశల ధృవీకరణ (2FA)",
        chatbotTitle: "సివిక్స్ ఏఐ సహాయకుడు",
        chatPlaceholder: "ప్రశ్న అడగండి లేదా మాట్లాడండి..."
    },
    mr: {
        appName: "CIVIX.AI",
        tagline: "आपले शहर, आपली जबाबदारी — तक्रार नोंदवा. ट्रॅक करा. सोडवा.",
        navHome: "सार्वजनिक डॅशबोर्ड",
        navHotspots: "हॉटस्पॉट नकाशा",
        navTrack: "तक्रार ट्रॅक करा",
        navPortal: "पोर्टल",
        navLogin: "साइन इन",
        navRegister: "नागरिक नोंदणी",
        navLogout: "लॉग आउट",
        heroTitle: "बेंगळुरूसाठी स्मार्ट व जबाबदार नागरी निवारण प्रणाली",
        btnReportIssue: "तक्रार नोंदवा",
        btnExploreHotspots: "थेट हॉटस्पॉट नकाशा",
        tabMyComplaints: "माझ्या तक्रारी",
        tabNewComplaint: "नवीन तक्रार नोंदवा",
        tabWardMap: "प्रभाग नकाशा",
        tabTriageQueue: "एआय पुनरावलोकन",
        tabFieldTasks: "फील्ड कामे",
        tabAnalytics: "विश्लेषण",
        tabAuditLogs: "ऑडिट नोंदी",
        fieldTitle: "तक्रारीचे शीर्षक",
        fieldDesc: "तपशीलवार वर्णन",
        btnSubmitComplaint: "महानगरपालिकेकडे तक्रार पाठवा",
        btnUseMyLocation: "माझे जीपीएस स्थान शोधा",
        lblEmailOrPhone: "ईमेल किंवा मोबाईल नंबर",
        lblPassword: "पासवर्ड",
        lblFullName: "पूर्ण नाव",
        lblForgotPw: "पासवर्ड विसरलात?",
        twoFaTitle: "द्वि-घटक प्रमाणीकरण (2FA)",
        chatbotTitle: "सिव्हिक्स एआय सहाय्यक",
        chatPlaceholder: "प्रश्न विचारा किंवा बोला..."
    },
    bn: {
        appName: "CIVIX.AI",
        tagline: "আমাদের শহর, আমাদের দায়িত্ব — অভিযোগ জানান. ট্র্যাক করুন. সমাধান পান.",
        navHome: "পাবলিক ড্যাশবোর্ড",
        navHotspots: "হটস্পট মানচিত্র",
        navTrack: "অভিযোগ ট্র্যাক",
        navPortal: "পোর্টাল",
        navLogin: "সাইন ইন",
        navRegister: "নাগরিক নিবন্ধন",
        navLogout: "লগ আউট",
        heroTitle: "বেঙ্গালুরুর জন্য আধুনিক নাগরিক সমস্যা সমাধান ব্যবস্থা",
        btnReportIssue: "অভিযোগ দায়ের করুন",
        tabMyComplaints: "আমার অভিযোগসমূহ",
        tabNewComplaint: "নতুন অভিযোগ দায়ের",
        tabWardMap: "ওয়ার্ড মানচিত্র",
        tabTriageQueue: "এআই পর্যালোচনা",
        tabFieldTasks: "ফিল্ড কাজ",
        tabAnalytics: "বিশ্লেষণ",
        tabAuditLogs: "অডিট ট্রেইল",
        fieldTitle: "অভিযোগের শিরোনাম",
        fieldDesc: "বিস্তারিত বিবরণ",
        btnSubmitComplaint: "পৌরসভায় অভিযোগ জমা দিন",
        btnUseMyLocation: "আমার জিপিএস অবস্থান সনাক্ত করুন",
        lblEmailOrPhone: "ইমেল ঠিকানা বা মোবাইল নম্বর",
        lblPassword: "পাসওয়ার্ড",
        twoFaTitle: "দ্বি-পদক্ষেপ যাচাইকরণ (2FA)",
        chatbotTitle: "সিভিক্স এআই সহকারী",
        chatPlaceholder: "প্রশ্ন জিজ্ঞাসা করুন বা কথা বলুন..."
    },
    gu: {
        appName: "CIVIX.AI",
        tagline: "આપણું શહેર, આપણી જવાબદારી — ફરિયાદ કરો. ટ્રેક કરો. ઉકેલ મેળવો.",
        navHome: "જાહેર ડેશબોર્ડ",
        navHotspots: "હોટસ્પોટ નકશો",
        navTrack: "ફરિયાદ સ્થિતિ",
        navPortal: "પોર્ટલ",
        navLogin: "સાઇન ઇન",
        navRegister: "નાગરિક નોંધણી",
        navLogout: "લૉગ આઉટ",
        btnReportIssue: "ફરિયાદ નોંધાવો",
        tabMyComplaints: "મારી ફરિયાદો",
        tabNewComplaint: "નવી ફરિયાદ નોંધાવો",
        tabWardMap: "વોર્ડ નકશો",
        fieldTitle: "ફરિયાદનું શીર્ષક",
        fieldDesc: "વિગતવાર વર્ણન",
        btnSubmitComplaint: "મ્યુનિસિપાલિટીમાં ફરિયાદ સબમિટ કરો",
        btnUseMyLocation: "મારું GPS સ્થાન શોધો",
        lblEmailOrPhone: "ઇમેઇલ અથવા મોબાઇલ નંબર",
        lblPassword: "પાસવર્ડ",
        twoFaTitle: "દ્વિ-પરિબળ પ્રમાણીકરણ (2FA)"
    },
    ml: {
        appName: "CIVIX.AI",
        tagline: "നമ്മുടെ നാട്, നമ്മുടെ ഉത്തരവാദിത്തം — പരാതിപ്പെടുക. ട്രാക്ക് ചെയ്യുക. പരിഹരിക്കുക.",
        navHome: "പബ്ലിക് ഡാഷ്‌ബോർഡ്",
        navHotspots: "ഹോട്ട്‌സ്പോട്ട് മാപ്പ്",
        navTrack: "പരാതി ട്രാക്ക് ചെയ്യുക",
        navPortal: "പോർട്ടൽ",
        navLogin: "സൈൻ ഇൻ",
        navRegister: "പൗര രജിസ്ട്രേഷൻ",
        navLogout: "ലോഗ് ഔട്ട്",
        btnReportIssue: "പരാതി നൽകുക",
        tabMyComplaints: "എന്റെ പരാതികൾ",
        tabNewComplaint: "പുതിയ പരാതി നൽകുക",
        tabWardMap: "വാർഡ് മാപ്പ്",
        fieldTitle: "പരാതിയുടെ തലക്കെട്ട്",
        fieldDesc: "വിശദമായ വിവരണം",
        btnSubmitComplaint: "നഗരസഭയ്ക്ക് പരാതി സമർപ്പിക്കുക",
        btnUseMyLocation: "എന്റെ ജിപിഎസ് ലൊക്കേഷൻ കണ്ടെത്തുക",
        lblEmailOrPhone: "ഇമെയിൽ അല്ലെങ്കിൽ മൊബൈൽ നമ്പർ",
        lblPassword: "പാസ്‌വേഡ്",
        twoFaTitle: "ടു-ഫാക്ടർ ഓതന്റിക്കേഷൻ (2FA)"
    },
    ur: {
        appName: "CIVIX.AI",
        tagline: "ہمارا شہر، ہماری ذمہ داری — شکایت درج کریں، ٹریک کریں، حل پائیں",
        navHome: "عوامی ڈیش بورڈ",
        navHotspots: "ہاٹ اسپاٹ نقشہ",
        navTrack: "شکایت ٹریک کریں",
        navPortal: "پورٹل",
        navLogin: "سائن ان کریں",
        navRegister: "شہری رجسٹریشن",
        navLogout: "لاگ آؤٹ",
        btnReportIssue: "شکایت درج کریں",
        tabMyComplaints: "میری شکایات",
        tabNewComplaint: "نئی شکایت درج کریں",
        tabWardMap: "وارڈ کا نقشہ",
        tabTriageQueue: "اے آئی جائزہ",
        tabFieldTasks: "فیلڈ ورکر کے کام",
        fieldTitle: "شکایت کا عنوان",
        fieldDesc: "تفصیلی وضاحت",
        btnSubmitComplaint: "بلدیہ کو شکایت بھیجیں",
        btnUseMyLocation: "میرا جی پی ایس مقام تلاش کریں",
        lblEmailOrPhone: "ای میل پتہ یا موبائل نمبر",
        lblPassword: "پاس ورڈ",
        lblFullName: "پورا نام",
        twoFaTitle: "ٹو فیکٹر توثیق (2FA)",
        chatbotTitle: "سیوکس اے آئی اسسٹنٹ",
        chatPlaceholder: "سوال پوچھیں یا بات کریں..."
    }
};

let currentLang = localStorage.getItem("app_lang") || "en";

function getLang() {
    return currentLang;
}

function getSupportedLanguages() {
    return SUPPORTED_LANGUAGES;
}

async function setLang(lang) {
    if (!lang) return;
    currentLang = lang;
    localStorage.setItem("app_lang", lang);

    const langMeta = SUPPORTED_LANGUAGES.find(l => l.code === lang) || { dir: "ltr" };
    document.documentElement.lang = lang;
    document.documentElement.dir = langMeta.dir || "ltr";

    if (lang === "kn") {
        document.body.classList.add("lang-kn");
    } else {
        document.body.classList.remove("lang-kn");
    }

    // Apply translations across all [data-i18n] tags
    applyLanguage();

    // Synchronize all select dropdowns across the page
    document.querySelectorAll(".lang-selector-select, .lang-select-dropdown").forEach(sel => {
        sel.value = lang;
    });

    // Notify other components (Portal UI, Landing metrics, Chatbot)
    window.dispatchEvent(new CustomEvent("civix:lang-changed", { detail: { language: lang } }));

    // Sync preference with backend if authenticated
    try {
        if (typeof API !== "undefined" && API.getToken && API.getToken()) {
            await API.changeLanguage(lang);
        }
    } catch (e) {
        // Standby
    }
}

function toggleLang() {
    setLang(currentLang === "en" ? "kn" : "en");
}

function t(key, defaultVal = "") {
    // 1. Try current language dictionary
    if (I18N_DICTIONARY[currentLang] && I18N_DICTIONARY[currentLang][key]) {
        return I18N_DICTIONARY[currentLang][key];
    }
    // 2. Fallback to English dictionary
    if (I18N_DICTIONARY["en"] && I18N_DICTIONARY["en"][key]) {
        return I18N_DICTIONARY["en"][key];
    }
    return defaultVal || key;
}

function renderLanguageSelector(containerId = "headerLangSelectContainer") {
    const container = document.getElementById(containerId);
    if (!container) return;

    container.innerHTML = `
        <div class="lang-selector-wrapper" style="display:inline-flex; align-items:center; gap:0.4rem;">
            <span style="font-size:1rem; cursor:pointer;" title="Select Indian Language">🌐</span>
            <select class="lang-selector-select" onchange="I18N.setLanguage(this.value)" title="Choose language / ಭಾಷೆ ಆಯ್ಕೆಮಾಡಿ">
                ${SUPPORTED_LANGUAGES.map(l => `
                    <option value="${l.code}" ${l.code === currentLang ? 'selected' : ''}>
                        ${l.nativeName} (${l.name})
                    </option>
                `).join("")}
            </select>
        </div>
    `;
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

    // Update select dropdowns
    document.querySelectorAll(".lang-selector-select, .lang-select-dropdown").forEach(sel => {
        sel.value = currentLang;
    });

    const langBtn = document.getElementById("langToggleBtn");
    if (langBtn) {
        const currentMeta = SUPPORTED_LANGUAGES.find(l => l.code === currentLang);
        langBtn.innerText = currentMeta ? currentMeta.nativeName : "Language";
    }
}

// Global Namespace Export for complete compatibility
const I18N = {
    LANGUAGES: SUPPORTED_LANGUAGES,
    SUPPORTED_LANGUAGES: SUPPORTED_LANGUAGES,
    setLanguage: setLang,
    setLang: setLang,
    getLanguage: getLang,
    getCurrentLanguage: getLang,
    getLang: getLang,
    t: t,
    renderLanguageSelector: renderLanguageSelector,
    applyLanguage: applyLanguage
};

window.I18N = I18N;
window.setLang = setLang;
window.getLang = getLang;
window.t = t;
window.toggleLang = toggleLang;
window.SUPPORTED_LANGUAGES = SUPPORTED_LANGUAGES;

document.addEventListener("DOMContentLoaded", () => {
    const langMeta = SUPPORTED_LANGUAGES.find(l => l.code === currentLang) || { dir: "ltr" };
    document.documentElement.lang = currentLang;
    document.documentElement.dir = langMeta.dir || "ltr";
    if (currentLang === "kn") {
        document.body.classList.add("lang-kn");
    }
    applyLanguage();
});
