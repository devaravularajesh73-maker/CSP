/**
 * Single API client with central token attachment, 401/403 handling,
 * and plain-language offline / server error normalization.
 */
const API = {
    _cache: new Map(),

    _getCached(key) {
        const entry = this._cache.get(key);
        if (!entry) return null;
        if (Date.now() > entry.exp) { this._cache.delete(key); return null; }
        return entry.val;
    },

    _setCached(key, val, ttlMs) {
        this._cache.set(key, { val, exp: Date.now() + ttlMs });
        return val;
    },

    invalidateCache(...keys) {
        if (!keys.length) { this._cache.clear(); return; }
        keys.forEach(k => this._cache.delete(k));
    },

    getToken() {
        return localStorage.getItem("jwt_token");
    },

    setToken(token) {
        localStorage.setItem("jwt_token", token);
    },

    clearToken() {
        localStorage.removeItem("jwt_token");
        localStorage.removeItem("user_profile");
        this.invalidateCache();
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
        const headers = { ...(options.headers || {}) };

        const token = this.getToken();
        if (token && !headers["Authorization"]) {
            headers["Authorization"] = `Bearer ${token}`;
        }
        if (!(options.body instanceof FormData) && !headers["Content-Type"]) {
            headers["Content-Type"] = "application/json";
        }

        let res;
        try {
            res = await fetch(url, { ...options, headers });
        } catch {
            const err = new Error("Unable to reach the server. Check your connection and confirm the backend is running.");
            err.status = 0;
            err.offline = true;
            throw err;
        }

        if (res.status === 401 && !endpoint.includes("/auth/login") && !endpoint.includes("/auth/register")) {
            this.clearToken();
            if (window.location.pathname.includes("portal.html")) {
                const next = encodeURIComponent(window.location.pathname.split("/").pop() + window.location.search);
                window.location.href = `login.html?expired=1&next=${next}`;
            }
        }

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            const detail = data.detail || (Array.isArray(data) && data[0]?.msg) || "Something went wrong. Please try again.";
            const err = new Error(detail);
            err.status = res.status;
            throw err;
        }
        return data;
    },

    // Auth domain
    async register(payload) {
        const res = await this.request("/api/auth/register", { method: "POST", body: JSON.stringify(payload) });
        if (res.access_token) {
            this.setToken(res.access_token);
            this.setUser(res.user);
        }
        return res;
    },

    async login(email, password) {
        const res = await this.request("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
        if (res.access_token) {
            this.setToken(res.access_token);
            this.setUser(res.user);
        }
        return res;
    },

    getMe() { return this.request("/api/auth/me"); },

    // System & Public domain
    getHealth() { return this.request("/api/health"); },
    getPublicSummary() { return this.request("/api/public/summary"); },
    listPublicComplaints(params = {}) {
        const clean = {};
        Object.entries(params).forEach(([k, v]) => {
            if (v !== undefined && v !== null && v !== "") clean[k] = v;
        });
        const qs = new URLSearchParams(clean).toString();
        return this.request(`/api/public/complaints${qs ? "?" + qs : ""}`);
    },
    trackComplaint(uid) { return this.request(`/api/public/track/${encodeURIComponent(uid)}`); },

    // AI Analysis domain
    getAIStatus() { return this.request("/api/ai/status"); },
    classify(payload) { return this.request("/api/ai/classify", { method: "POST", body: JSON.stringify(payload) }); },
    checkDuplicates(payload) { return this.request("/api/ai/duplicates", { method: "POST", body: JSON.stringify(payload) }); },
    analyzeImage(file) {
        const fd = new FormData();
        fd.append("file", file);
        return this.request("/api/ai/analyze-image", { method: "POST", body: fd });
    },

    // Complaints domain
    getComplaintSummary() { return this.request("/api/complaints/summary"); },
    createComplaint(payload) { return this.request("/api/complaints", { method: "POST", body: JSON.stringify(payload) }); },
    listComplaints(params = {}) {
        const clean = {};
        Object.entries(params).forEach(([k, v]) => {
            if (v !== undefined && v !== null && v !== "") clean[k] = v;
        });
        const qs = new URLSearchParams(clean).toString();
        return this.request(`/api/complaints${qs ? "?" + qs : ""}`);
    },
    getComplaint(id) { return this.request(`/api/complaints/${id}`); },
    getComplaintHistory(id) { return this.request(`/api/complaints/${id}/history`); },
    uploadComplaintImage(complaintId, file, imageType = "complaint_photo") {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("image_type", imageType);
        return this.request(`/api/complaints/${complaintId}/images`, { method: "POST", body: fd });
    },
    assignComplaint(complaintId, departmentId, workerId = null, remarks = "") {
        return this.request(`/api/complaints/${complaintId}/assign`, {
            method: "PATCH",
            body: JSON.stringify({
                department_id: Number(departmentId),
                worker_id: workerId ? Number(workerId) : null,
                remarks
            })
        });
    },
    updateComplaintStatus(complaintId, status, remarks = "", resolutionNotes = null) {
        const payload = { status, remarks };
        if (resolutionNotes !== null && resolutionNotes !== undefined) {
            payload.resolution_notes = resolutionNotes;
        }
        return this.request(`/api/complaints/${complaintId}/status`, { method: "PATCH", body: JSON.stringify(payload) });
    },

    // Admin domain (reference data cached in memory with automatic invalidation)
    getAdminDashboard() { return this.request("/api/admin/dashboard"); },
    async getWards(force = false) {
        if (!force) {
            const c = this._getCached("wards");
            if (c) return c;
        }
        const data = await this.request("/api/admin/wards");
        return this._setCached("wards", data, 5 * 60 * 1000);
    },
    async getDepartments(force = false) {
        if (!force) {
            const c = this._getCached("departments");
            if (c) return c;
        }
        const data = await this.request("/api/admin/departments");
        return this._setCached("departments", data, 60 * 1000);
    },
    async createDepartment(payload) {
        const res = await this.request("/api/admin/departments", { method: "POST", body: JSON.stringify(payload) });
        this.invalidateCache("departments");
        return res;
    },
    async updateDepartment(id, payload) {
        const res = await this.request(`/api/admin/departments/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
        this.invalidateCache("departments");
        return res;
    },
    async deleteDepartment(id) {
        const res = await this.request(`/api/admin/departments/${id}`, { method: "DELETE" });
        this.invalidateCache("departments");
        return res;
    },
    getWorkers() { return this.request("/api/admin/workers"); },
    listUsers() { return this.request("/api/admin/users"); },
    createUser(payload) { return this.request("/api/admin/users", { method: "POST", body: JSON.stringify(payload) }); },
    updateUser(id, payload) { return this.request(`/api/admin/users/${id}`, { method: "PATCH", body: JSON.stringify(payload) }); },
    deleteUser(id) { return this.request(`/api/admin/users/${id}`, { method: "DELETE" }); }
};
