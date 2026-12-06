/**
 * REST API Client
 * Wraps backend endpoints with token management, 2FA OTP handling,
 * and clean JSON promises.
 */
const API = {
    getToken() {
        return localStorage.getItem("jwt_token");
    },

    setToken(token) {
        localStorage.setItem("jwt_token", token);
    },

    clearToken() {
        localStorage.removeItem("jwt_token");
        localStorage.removeItem("user_profile");
    },

    getUser() {
        try {
            return JSON.parse(localStorage.getItem("user_profile"));
        } catch {
            return null;
        }
    },

    setUser(user) {
        localStorage.setItem("user_profile", JSON.stringify(user));
    },

    async request(endpoint, options = {}) {
        const url = `${CONFIG.API_BASE_URL}${endpoint}`;
        const headers = options.headers || {};

        const token = this.getToken();
        if (token && !headers["Authorization"]) {
            headers["Authorization"] = `Bearer ${token}`;
        }

        if (!(options.body instanceof FormData) && !headers["Content-Type"]) {
            headers["Content-Type"] = "application/json";
        }

        const config = {
            ...options,
            headers
        };

        try {
            const res = await fetch(url, config);
            if (res.status === 401 && !endpoint.includes("/auth/login") && !endpoint.includes("/auth/verify-otp")) {
                this.clearToken();
                if (window.location.pathname.includes("portal.html")) {
                    window.location.href = "login.html";
                }
            }

            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                const message = data.detail || (Array.isArray(data) ? data[0].msg : "Request failed");
                throw new Error(message);
            }
            return data;
        } catch (err) {
            console.error(`API Error on ${endpoint}:`, err);
            throw err;
        }
    },

    // Authentication Endpoints
    async register(payload) {
        const res = await this.request("/api/auth/register", {
            method: "POST",
            body: JSON.stringify(payload)
        });
        if (res.access_token) {
            this.setToken(res.access_token);
            this.setUser(res.user);
        }
        return res;
    },

    async login(identifier, password) {
        const res = await this.request("/api/auth/login", {
            method: "POST",
            body: JSON.stringify({ email: identifier, username: identifier, password })
        });
        // If Direct login (Citizen)
        if (res.access_token) {
            this.setToken(res.access_token);
            this.setUser(res.user);
        }
        return res;
    },

    async verifyOTP(sessionId, otp) {
        const res = await this.request("/api/auth/verify-otp", {
            method: "POST",
            body: JSON.stringify({ session_id: sessionId, otp })
        });
        if (res.access_token) {
            this.setToken(res.access_token);
            this.setUser(res.user);
        }
        return res;
    },

    async resendOTP(sessionId) {
        return this.request("/api/auth/resend-otp", {
            method: "POST",
            body: JSON.stringify({ session_id: sessionId })
        });
    },

    async forgotPassword(email) {
        return this.request("/api/auth/forgot-password", {
            method: "POST",
            body: JSON.stringify({ email })
        });
    },

    async resetPassword(token, newPassword) {
        return this.request("/api/auth/reset-password", {
            method: "POST",
            body: JSON.stringify({ token, new_password: newPassword })
        });
    },

    async changeLanguage(language) {
        return this.request("/api/auth/change-language", {
            method: "POST",
            body: JSON.stringify({ language })
        });
    },

    async getMe() {
        return this.request("/api/auth/me");
    },

    // AI & Chatbot Endpoints
    async classify(payload) {
        return this.request("/api/ai/classify", {
            method: "POST",
            body: JSON.stringify(payload)
        });
    },

    async checkDuplicates(payload) {
        return this.request("/api/ai/duplicates", {
            method: "POST",
            body: JSON.stringify(payload)
        });
    },

    async analyzeImage(file) {
        const formData = new FormData();
        formData.append("file", file);
        return this.request("/api/ai/analyze-image", {
            method: "POST",
            body: formData
        });
    },

    async aiChat(param, modelPref = "auto", imageBase64 = null, sessionId = null, language = null) {
        let message = "";
        let finalSessionId = sessionId;
        let finalLanguage = language || ((typeof I18N !== "undefined" && I18N.getLanguage) ? I18N.getLanguage() : "en");
        let finalImageBase64 = imageBase64;
        let finalPreferredModel = modelPref;
        let finalLatitude = null;
        let finalLongitude = null;

        if (typeof param === "object" && param !== null) {
            message = param.message || "";
            finalSessionId = param.sessionId || param.session_id || finalSessionId;
            finalLanguage = param.language || finalLanguage;
            finalImageBase64 = param.imageBase64 || param.image_base64 || finalImageBase64;
            finalPreferredModel = param.preferredModel || param.preferred_model || finalPreferredModel;
            if (param.latitude !== undefined && param.latitude !== null) finalLatitude = parseFloat(param.latitude);
            if (param.longitude !== undefined && param.longitude !== null) finalLongitude = parseFloat(param.longitude);
        } else {
            message = typeof param === "string" ? param : "";
        }

        return this.request("/api/ai/chat", {
            method: "POST",
            body: JSON.stringify({
                message: message || "Analyze civic issue",
                session_id: finalSessionId,
                language: finalLanguage,
                image_base64: finalImageBase64,
                preferred_model: finalPreferredModel,
                latitude: finalLatitude,
                longitude: finalLongitude
            })
        });
    },

    async getAIModels() {
        return this.request("/api/ai/models");
    },

    async transcribeVoice(wavBlob, language = "en") {
        const formData = new FormData();
        formData.append("file", wavBlob, "voice_input.wav");
        formData.append("language", language || "en");
        return this.request("/api/ai/transcribe", {
            method: "POST",
            body: formData
        });
    },

    async synthesizeTTS(text, language = null) {
        const res = await fetch(`${CONFIG.API_BASE_URL}/api/ai/tts`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text, language })
        });
        if (!res.ok) throw new Error("TTS unavailable");
        return res.blob();
    },

    async reverseWard(lat, lng) {
        return this.request(`/api/ai/reverse-ward?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`);
    },

    async geolocateFallback() {
        return this.request("/api/ai/geolocate");
    },

    async getWardsDirectory(query = "", includeGba = true) {
        const qs = new URLSearchParams();
        if (query) qs.append("q", query);
        if (includeGba) qs.append("include_gba", "true");
        return this.request(`/api/ai/wards-directory${qs.toString() ? '?' + qs.toString() : ''}`);
    },

    async getBoundaryGeoJSON(layer = "zones", corporation = "") {
        const qs = corporation ? `?corporation=${encodeURIComponent(corporation)}` : "";
        return this.request(`/api/ai/geojson/${encodeURIComponent(layer)}${qs}`);
    },

    async geocodeSearch(q) {
        return this.request(`/api/ai/geocode-search?q=${encodeURIComponent(q)}`);
    },

    async calculateRoute(startLat, startLng, endLat, endLng) {
        return this.request(`/api/ai/route?start_lat=${encodeURIComponent(startLat)}&start_lng=${encodeURIComponent(startLng)}&end_lat=${encodeURIComponent(endLat)}&end_lng=${encodeURIComponent(endLng)}`);
    },

    async confirmWorkerArrival(complaintId, latitude, longitude) {
        return this.request(`/api/complaints/${complaintId}/arrive`, {
            method: "POST",
            body: JSON.stringify({ latitude, longitude, active: true })
        });
    },

    async pingWorkerLocation(complaintId, payload) {
        return this.request(`/api/complaints/${complaintId}/worker-location`, {
            method: "POST",
            body: JSON.stringify(payload)
        });
    },

    // Complaints Endpoints
    async createComplaint(payload) {
        return this.request("/api/complaints", {
            method: "POST",
            body: JSON.stringify(payload)
        });
    },

    async listComplaints(params = {}) {
        const qs = new URLSearchParams(params).toString();
        return this.request(`/api/complaints${qs ? '?' + qs : ''}`);
    },

    async getComplaint(id) {
        return this.request(`/api/complaints/${id}`);
    },

    async getGrievanceReport(id) {
        return this.request(`/api/complaints/${id}/report`);
    },

    async uploadComplaintImage(complaintId, file, imageType = "complaint_photo") {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("image_type", imageType);
        return this.request(`/api/complaints/${complaintId}/images`, {
            method: "POST",
            body: formData
        });
    },

    async assignComplaint(complaintId, departmentId, workerId = null, remarks = "") {
        return this.request(`/api/complaints/${complaintId}/assign`, {
            method: "PATCH",
            body: JSON.stringify({
                department_id: departmentId,
                worker_id: workerId,
                remarks
            })
        });
    },

    async updateComplaintStatus(complaintId, status, remarks = "", delayReason = null, resourceRequest = null) {
        return this.request(`/api/complaints/${complaintId}/status`, {
            method: "PATCH",
            body: JSON.stringify({
                status,
                remarks,
                delay_reason: delayReason,
                resource_request: resourceRequest
            })
        });
    },

    async confirmComplaint(complaintId) {
        return this.request(`/api/complaints/${complaintId}/confirm`, {
            method: "POST"
        });
    },

    async submitFeedback(complaintId, rating, comments = "", reopenRequested = false) {
        return this.request(`/api/complaints/${complaintId}/feedback`, {
            method: "POST",
            body: JSON.stringify({
                rating,
                comments,
                reopen_requested: reopenRequested
            })
        });
    },

    // Real-Time Notifications
    async getNotifications() {
        return this.request("/api/notifications");
    },

    async markNotificationRead(id) {
        return this.request(`/api/notifications/${id}/read`, {
            method: "PATCH"
        });
    },

    async markAllNotificationsRead() {
        return this.request("/api/notifications/mark-all-read", {
            method: "POST"
        });
    },

    // Admin & Public
    async getAnalytics() {
        return this.request("/api/admin/analytics");
    },

    async getWards() {
        return this.request("/api/admin/wards");
    },

    async getDepartments() {
        return this.request("/api/admin/departments");
    },

    async getWorkers() {
        return this.request("/api/admin/workers");
    },

    async getAuditLogs() {
        return this.request("/api/admin/audit-logs");
    },

    async getTransparency() {
        return this.request("/api/public/transparency");
    },

    async getHotspots() {
        return this.request("/api/public/hotspots");
    },

    async trackComplaint(uid) {
        return this.request(`/api/public/track/${encodeURIComponent(uid)}`);
    },

    // Multilingual Translation Endpoints
    async detectLanguage(text) {
        return this.request("/api/translation/detect", {
            method: "POST",
            body: JSON.stringify({ text })
        });
    },

    async translateText(text, targetLang, sourceLang = null, complaintId = null, entityType = null) {
        return this.request("/api/translation/translate", {
            method: "POST",
            body: JSON.stringify({
                text,
                target_language: targetLang,
                source_language: sourceLang,
                complaint_id: complaintId,
                entity_type: entityType
            })
        });
    },

    async getTranslatedComplaint(id, targetLang) {
        return this.request(`/api/complaints/${id}/translate?target_language=${encodeURIComponent(targetLang)}`);
    },

    async postOfficerInstructions(id, instructions, language = null) {
        return this.request(`/api/complaints/${id}/instructions`, {
            method: "POST",
            body: JSON.stringify({ instructions, language })
        });
    },

    async postWorkerRemarks(id, remarks, language = null) {
        return this.request(`/api/complaints/${id}/worker-remarks`, {
            method: "POST",
            body: JSON.stringify({ remarks, language })
        });
    },

    async postCitizenFeedback(id, feedback, rating = 5, language = null) {
        return this.request(`/api/complaints/${id}/citizen-feedback`, {
            method: "POST",
            body: JSON.stringify({ feedback, rating, language })
        });
    },

    async updateUserPreferences(prefs) {
        const res = await this.request("/api/auth/preferences", {
            method: "PUT",
            body: JSON.stringify(prefs)
        });
        if (res && res.user) {
            this.setUser(res.user);
        }
        return res;
    }
};
