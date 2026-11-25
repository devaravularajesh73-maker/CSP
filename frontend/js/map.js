/**
 * CIVIX.AI — Leaflet & OpenStreetMap (OSM) Mapping Engine
 * Neutral Elegance Theme per Section 19.4
 * Provides:
 * 1. Location Picker Map for Citizen Complaint Submission
 * 2. Hotspot & Heat Clustering Map for Public & Admin Dashboards
 */
const CivicMap = {
    pickerMap: null,
    pickerMarker: null,
    hotspotMap: null,
    hotspotLayerGroup: null,

    // Initialize interactive location picker for complaint registration
    initLocationPicker(containerId = "pickerMap", defaultLat = 12.9716, defaultLng = 77.5946, onSelect = null) {
        const container = document.getElementById(containerId);
        if (!container) return;

        if (this.pickerMap) {
            this.pickerMap.remove();
        }

        this.pickerMap = L.map(containerId).setView([defaultLat, defaultLng], 13);

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors'
        }).addTo(this.pickerMap);

        // Custom marker icon
        const icon = L.icon({
            iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
            shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
            iconSize: [25, 41],
            iconAnchor: [12, 41]
        });

        this.pickerMarker = L.marker([defaultLat, defaultLng], {
            draggable: true,
            icon: icon
        }).addTo(this.pickerMap);

        const updateCoords = (lat, lng) => {
            const latEl = document.getElementById("latitude");
            const lngEl = document.getElementById("longitude");
            if (latEl) latEl.value = lat.toFixed(6);
            if (lngEl) lngEl.value = lng.toFixed(6);
            if (onSelect) onSelect(lat, lng);
        };

        this.pickerMarker.on('dragend', function (e) {
            const pos = e.target.getLatLng();
            updateCoords(pos.lat, pos.lng);
        });

        this.pickerMap.on('click', (e) => {
            this.pickerMarker.setLatLng(e.latlng);
            updateCoords(e.latlng.lat, e.latlng.lng);
        });

        updateCoords(defaultLat, defaultLng);
    },

    // Set picker location programmatically (e.g. from GPS or ward selection)
    setPickerLocation(lat, lng) {
        if (this.pickerMap && this.pickerMarker) {
            this.pickerMap.setView([lat, lng], 15);
            this.pickerMarker.setLatLng([lat, lng]);
            const latEl = document.getElementById("latitude");
            const lngEl = document.getElementById("longitude");
            if (latEl) latEl.value = lat.toFixed(6);
            if (lngEl) lngEl.value = lng.toFixed(6);
        }
    },

    // Initialize Hotspot Map for public/admin overview
    initHotspotMap(containerId = "hotspotMap", complaints = [], onUpvote = null) {
        const container = document.getElementById(containerId);
        if (!container) return;

        if (this.hotspotMap) {
            this.hotspotMap.remove();
        }

        this.hotspotMap = L.map(containerId).setView([12.9716, 77.6412], 12);

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors'
        }).addTo(this.hotspotMap);

        this.hotspotLayerGroup = L.layerGroup().addTo(this.hotspotMap);
        this.renderHotspotMarkers(complaints, onUpvote);
    },

    renderHotspotMarkers(complaints, onUpvote = null) {
        if (!this.hotspotLayerGroup) return;
        this.hotspotLayerGroup.clearLayers();

        // Priority colors based on Neutral Elegance spec:
        // Espresso (#664930) for high-priority, mocha (#997E67) for other open, hollow for resolved
        const priorityColors = {
            "Urgent": "#7A2A1A", // Urgent/Hazard red-espresso
            "High": "#664930",   // Espresso primary brand
            "Medium": "#997E67", // Mocha secondary accent
            "Low": "#2F5222"     // Low priority muted green
        };

        complaints.forEach(c => {
            const lat = parseFloat(c.latitude);
            const lng = parseFloat(c.longitude);
            if (isNaN(lat) || isNaN(lng)) return;

            const isResolved = c.status === "Resolved" || c.status === "Closed";
            const color = isResolved ? "#997E67" : (priorityColors[c.priority] || "#664930");
            const fillOpacity = isResolved ? 0.2 : 0.85;

            // Circle marker with styling
            const marker = L.circleMarker([lat, lng], {
                radius: c.priority === "Urgent" ? 12 : 9,
                fillColor: color,
                color: "#FFFFFF",
                weight: 2,
                opacity: 1,
                fillOpacity: fillOpacity
            });

            const popupContent = `
                <div class="map-popup">
                    <div class="popup-badge" style="background:${color}20; color:${color}; border:1px solid ${color}40;">
                        ${c.priority} Priority • ${c.category}
                    </div>
                    <h4 style="margin:6px 0 4px 0; font-size:14px; font-weight:700; color:#664930;">${c.title}</h4>
                    <p style="margin:0 0 6px 0; font-size:12px; color:#997E67;">
                        📍 ${c.ward_name || 'Ward ' + c.ward_number} ${c.landmark ? '• ' + c.landmark : ''}
                    </p>
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-top:8px; font-size:12px;">
                        <span class="status-pill status-${(c.status || '').toLowerCase().replace(/\s+/g, '-')}">${c.status}</span>
                        <span style="font-weight:700; color:#2B1D12;">👍 ${c.upvotes || 1} Confirmations</span>
                    </div>
                    ${onUpvote ? `
                    <button class="btn btn-sm btn-outline-primary" style="margin-top:8px; width:100%; font-size:11px;" onclick="window.handleMapUpvote(${c.id})">
                        👍 Confirm Issue (+1 Upvote)
                    </button>
                    ` : ''}
                </div>
            `;

            marker.bindPopup(popupContent);
            this.hotspotLayerGroup.addLayer(marker);
        });

        // Fit bounds if complaints exist
        if (complaints.length > 0) {
            const bounds = complaints.map(c => [parseFloat(c.latitude), parseFloat(c.longitude)]).filter(pt => !isNaN(pt[0]) && !isNaN(pt[1]));
            if (bounds.length > 0) {
                this.hotspotMap.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
            }
        }
    }
};
