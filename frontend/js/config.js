/**
 * Frontend Configuration
 */
const CONFIG = {
    API_BASE_URL: window.location.origin.includes(":8000") 
        ? window.location.origin 
        : "http://127.0.0.1:8000",
    DEFAULT_COORDS: {
        lat: 12.9716, // Bengaluru center
        lng: 77.5946
    },
    APP_NAME: "CIVIX.AI — Agentic AI Community Complaint Management System"
};
