/**
 * Frontend Configuration
 */
const CONFIG = {
    API_BASE_URL: (window.location.protocol.startsWith("http") && !/(5500|5501|3000|5173)/.test(window.location.port))
        ? window.location.origin
        : "http://127.0.0.1:8000",
    DEFAULT_COORDS: {
        lat: 12.9716, // Bengaluru center
        lng: 77.5946
    },
    APP_NAME: "CIVIX.AI — Agentic AI Community Complaint Management System"
};
