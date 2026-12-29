/**
 * Lightweight Leaflet Map helper for GPS Location Picking and Complaint Pin Display.
 */
const CivicMap = {
    pickerMap: null,
    pickerMarker: null,
    detailMap: null,

    initPicker(containerId, lat, lng, onSelect) {
        const el = document.getElementById(containerId);
        if (!el || typeof L === "undefined") return;

        if (this.pickerMap) {
            this.pickerMap.invalidateSize();
            this.setPickerPin(lat, lng);
            return;
        }

        this.pickerMap = L.map(containerId).setView([lat, lng], 13);
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
            attribution: "&copy; OpenStreetMap contributors",
            maxZoom: 19
        }).addTo(this.pickerMap);

        this.pickerMarker = L.marker([lat, lng], { draggable: true }).addTo(this.pickerMap);

        this.pickerMarker.on("dragend", () => {
            const pos = this.pickerMarker.getLatLng();
            if (onSelect) onSelect(pos.lat, pos.lng);
        });

        this.pickerMap.on("click", (e) => {
            this.setPickerPin(e.latlng.lat, e.latlng.lng);
            if (onSelect) onSelect(e.latlng.lat, e.latlng.lng);
        });

        setTimeout(() => this.pickerMap && this.pickerMap.invalidateSize(), 150);
    },

    setPickerPin(lat, lng) {
        if (!this.pickerMap || !this.pickerMarker) return;
        this.pickerMarker.setLatLng([lat, lng]);
        this.pickerMap.setView([lat, lng], Math.max(this.pickerMap.getZoom(), 15));
    },

    showDetailPin(containerId, lat, lng, title) {
        const el = document.getElementById(containerId);
        if (!el || typeof L === "undefined") return;

        if (this.detailMap) {
            this.detailMap.remove();
            this.detailMap = null;
        }

        this.detailMap = L.map(containerId).setView([lat, lng], 15);
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
            attribution: "&copy; OpenStreetMap contributors",
            maxZoom: 19
        }).addTo(this.detailMap);

        L.marker([lat, lng]).addTo(this.detailMap).bindPopup(title || "Complaint Location").openPopup();
        setTimeout(() => this.detailMap && this.detailMap.invalidateSize(), 150);
    }
};
