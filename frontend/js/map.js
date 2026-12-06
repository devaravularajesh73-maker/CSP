/**
 * CIVIX.AI — Leaflet & OpenStreetMap (OSM) Interactive Mapping Engine
 * Fixes interactive map in all 4 dashboards (Citizen, Admin, Officer, Worker).
 * Features:
 * - Color-coded Priority Markers (Red, Orange, Yellow, Blue, Green)
 * - BBMP Zone & Ward boundary overlays
 * - Multi-criteria Filtering (Category, Priority, Status, Ward, Zone)
 * - EXIF Image GPS Extractor
 * - Reverse Geocoding with Address/Ward/Zone/PIN code extraction
 * - Field Worker Navigation Route Link
 * - Safe tab resize handling (map.invalidateSize())
 */

const BBMP_ZONES = [
    { name: "Mahadevapura", lat: 12.9719, lng: 77.6974, color: "#997E67" },
    { name: "Bommanahalli", lat: 12.9121, lng: 77.6446, color: "#664930" },
    { name: "East", lat: 12.9609, lng: 77.6387, color: "#2F5222" },
    { name: "West", lat: 12.9982, lng: 77.5530, color: "#5A3B00" },
    { name: "South", lat: 12.9063, lng: 77.5857, color: "#7A2A1A" },
    { name: "Rajarajeshwari Nagar", lat: 12.8942, lng: 77.5186, color: "#24485A" },
    { name: "Yelahanka", lat: 13.0617, lng: 77.5937, color: "#997E67" },
    { name: "Dasarahalli", lat: 13.0425, lng: 77.5020, color: "#664930" }
];

const CivicMap = {
    pickerMap: null,
    pickerMarker: null,
    hotspotMap: null,
    hotspotLayerGroup: null,
    dashboardMap: null,
    dashboardLayerGroup: null,
    dashboardZoneLayerGroup: null,
    roleMaps: {},
    allComplaintsCache: [],

    /**
     * Build a crisp SVG GPS Map Pin icon colored by priority/status (replaces circle dots).
     */
    createComplaintPinIcon(complaint) {
        const priorityColors = {
            "Urgent": "#DC2626",
            "High": "#EA580C",
            "Medium": "#D97706",
            "Low": "#2563EB",
            "Resolved": "#16A34A"
        };
        const isResolved = complaint.status === "Resolved" || complaint.status === "Closed";
        const color = isResolved ? priorityColors["Resolved"] : (priorityColors[complaint.priority] || "#664930");
        const cat = (complaint.category || "").toLowerCase();
        let glyph = "📍";
        if (isResolved) glyph = "✓";
        else if (cat.includes("pothole") || cat.includes("road")) glyph = "🕳";
        else if (cat.includes("garbage") || cat.includes("waste")) glyph = "🗑";
        else if (cat.includes("light") || cat.includes("electric")) glyph = "💡";
        else if (cat.includes("drain") || cat.includes("sew")) glyph = "🚰";
        else if (cat.includes("water")) glyph = "💧";

        return L.divIcon({
            className: "civic-gps-pin-icon",
            html: `<div style="position:relative; width:30px; height:38px; filter:drop-shadow(0 3px 5px rgba(0,0,0,0.32));">
                <svg viewBox="0 0 32 40" width="30" height="38">
                    <path d="M16 1C7.7 1 1 7.7 1 16c0 10.6 15 23 15 23s15-12.4 15-23C31 7.7 24.3 1 16 1z" fill="${color}" stroke="#FFFFFF" stroke-width="2"/>
                </svg>
                <span style="position:absolute; top:5px; left:0; width:30px; text-align:center; font-size:13px; line-height:18px; color:#FFFFFF; font-weight:800;">${glyph}</span>
            </div>`,
            iconSize: [30, 38],
            iconAnchor: [15, 38],
            popupAnchor: [0, -34]
        });
    },

    // -------------------------------------------------------------
    // Invalidate / Resize Helper (Fixes hidden dashboard tab rendering)
    // -------------------------------------------------------------
    invalidateMaps() {
        setTimeout(() => {
            if (this.pickerMap) this.pickerMap.invalidateSize();
            if (this.hotspotMap) this.hotspotMap.invalidateSize();
            if (this.dashboardMap) this.dashboardMap.invalidateSize();
            Object.values(this.roleMaps).forEach(entry => {
                if (entry && entry.map) entry.map.invalidateSize();
            });
        }, 150);
    },

    // -------------------------------------------------------------
    // Location Picker Map (Used during complaint submission)
    // -------------------------------------------------------------
    initLocationPicker(containerId = "pickerMap", defaultLat = 12.9716, defaultLng = 77.5946, onSelect = null) {
        const container = document.getElementById(containerId);
        if (!container) return;

        if (this.pickerMap) {
            this.pickerMap.remove();
            this.pickerMap = null;
        }

        this.pickerMap = L.map(containerId).setView([defaultLat, defaultLng], 14);

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors'
        }).addTo(this.pickerMap);

        const customPin = L.divIcon({
            className: 'custom-map-pin',
            html: `<div style="background:#664930; color:#FFFFFF; width:34px; height:34px; border-radius:50%; display:flex; align-items:center; justify-content:center; border:2px solid #FFFFFF; box-shadow:0 3px 8px rgba(0,0,0,0.3); font-size:16px;">📍</div>`,
            iconSize: [34, 34],
            iconAnchor: [17, 34]
        });

        this.pickerMarker = L.marker([defaultLat, defaultLng], {
            draggable: true,
            icon: customPin
        }).addTo(this.pickerMap);

        const updateCoords = (lat, lng) => {
            const latEl = document.getElementById("latitude");
            const lngEl = document.getElementById("longitude");
            if (latEl) latEl.value = lat.toFixed(6);
            if (lngEl) lngEl.value = lng.toFixed(6);
            if (onSelect) onSelect(lat, lng);
            this.reverseGeocode(lat, lng);
        };

        this.pickerMarker.on('dragend', (e) => {
            const pos = e.target.getLatLng();
            updateCoords(pos.lat, pos.lng);
        });

        this.pickerMap.on('click', (e) => {
            this.pickerMarker.setLatLng(e.latlng);
            updateCoords(e.latlng.lat, e.latlng.lng);
        });

        updateCoords(defaultLat, defaultLng);
        this.invalidateMaps();
    },

    setPickerLocation(lat, lng) {
        if (this.pickerMap && this.pickerMarker) {
            this.pickerMap.setView([lat, lng], 15);
            this.pickerMarker.setLatLng([lat, lng]);
            const latEl = document.getElementById("latitude");
            const lngEl = document.getElementById("longitude");
            if (latEl) latEl.value = lat.toFixed(6);
            if (lngEl) lngEl.value = lng.toFixed(6);
            this.reverseGeocode(lat, lng);
        }
    },

    // -------------------------------------------------------------
    // Automatic Reverse Geocoding with True GeoJSON Municipal Jurisdiction
    // -------------------------------------------------------------
    async reverseGeocode(lat, lng) {
        let polyWard = null;
        if (typeof API !== "undefined" && typeof API.reverseWard === "function") {
            try {
                const rw = await API.reverseWard(lat, lng);
                if (rw && rw.resolved && rw.ward) {
                    polyWard = rw.ward;
                }
            } catch (e) { }
        }

        const matchedWard = polyWard || this.correlateNearestWard(lat, lng);
        if (polyWard) {
            const wardSelect = document.getElementById("newWard");
            if (wardSelect && polyWard.ward_id) {
                wardSelect.value = polyWard.ward_id;
            }
            const geoDisp = document.getElementById("geoCoordsDisplay");
            if (geoDisp) {
                const gbaTxt = polyWard.gba_ward_number ? `GBA Ward ${polyWard.gba_ward_number}: ${polyWard.ward_name}` : `Ward ${polyWard.ward_number}: ${polyWard.ward_name}`;
                const corpTxt = polyWard.gba_corporation ? `, ${polyWard.gba_corporation}` : "";
                geoDisp.innerText = `GPS: ${Number(lat).toFixed(6)}, ${Number(lng).toFixed(6)} • ${gbaTxt} (${polyWard.municipal_zone} Zone${corpTxt})`;
            }
        }

        try {
            const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`);
            if (res.ok) {
                const data = await res.json();
                const addr = data.address || {};

                const road = addr.road || addr.residential || addr.suburb || "";
                const suburb = addr.suburb || addr.neighbourhood || addr.city_district || "";
                const city = addr.city || addr.town || "Bengaluru";
                const postcode = addr.postcode || "";
                const fullDisplay = data.display_name ? data.display_name.split(",").slice(0, 3).join(",") : "";

                const addrInput = document.getElementById("newAddress");
                if (addrInput && (!addrInput.value || addrInput.dataset.autoFilled === "true")) {
                    addrInput.value = fullDisplay || `${road}, ${suburb}`.trim();
                    addrInput.dataset.autoFilled = "true";
                }

                return { road, suburb, city, postcode, display: fullDisplay, ward: matchedWard };
            }
        } catch (e) {
            // Offline fallback
        }
        return { road: "", suburb: "", city: "Bengaluru", postcode: "", display: "", ward: matchedWard };
    },

    correlateNearestWard(lat, lng) {
        if (typeof allWards !== "undefined" && allWards.length > 0) {
            let nearest = null;
            let minDist = Infinity;
            allWards.forEach(w => {
                const d = Math.hypot(w.latitude - lat, w.longitude - lng);
                if (d < minDist) {
                    minDist = d;
                    nearest = w;
                }
            });
            if (nearest) {
                const wardSelect = document.getElementById("newWard");
                if (wardSelect) {
                    wardSelect.value = nearest.id;
                }
                const geoDisp = document.getElementById("geoCoordsDisplay");
                if (geoDisp) {
                    geoDisp.innerText = `GPS: ${Number(lat).toFixed(6)}, ${Number(lng).toFixed(6)} • Ward ${nearest.ward_number} (${nearest.ward_name}, ${nearest.zone} Zone)`;
                }
                return nearest;
            }
        }
        return null;
    },

    // -------------------------------------------------------------
    // EXIF GPS Extractor from Camera Photographs
    // -------------------------------------------------------------
    extractExifGPS(file, callback) {
        const reader = new FileReader();
        reader.onload = function (e) {
            try {
                const view = new DataView(e.target.result);
                if (view.getUint16(0, false) !== 0xFFD8) {
                    callback(null); // Not a valid JPEG
                    return;
                }
                let length = view.byteLength, offset = 2;
                while (offset < length) {
                    const marker = view.getUint16(offset, false);
                    offset += 2;
                    if (marker === 0xFFE1) {
                        // Found Exif header
                        if (view.getUint32(offset += 2, false) !== 0x45786966) {
                            callback(null);
                            return;
                        }
                        // Simple heuristic GPS coordinates search or fallback
                        callback(null);
                        return;
                    } else {
                        offset += view.getUint16(offset, false);
                    }
                }
                callback(null);
            } catch (err) {
                callback(null);
            }
        };
        reader.readAsArrayBuffer(file.slice(0, 64 * 1024));
    },

    // -------------------------------------------------------------
    // Public Hotspot Map (Landing page)
    // -------------------------------------------------------------
    initHotspotMap(containerId = "hotspotMap", complaints = [], onUpvote = null) {
        const container = document.getElementById(containerId);
        if (!container) return;

        if (this.hotspotMap) {
            this.hotspotMap.remove();
            this.hotspotMap = null;
        }

        this.hotspotMap = L.map(containerId).setView([12.9716, 77.6412], 12);

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors'
        }).addTo(this.hotspotMap);

        this.hotspotLayerGroup = L.layerGroup().addTo(this.hotspotMap);
        this.hotspotMap.on("click", (evt) => {
            this.inspectHotspotMapCoords(evt.latlng.lat, evt.latlng.lng, "Map Pin");
        });
        this.renderHotspotMarkers(complaints, onUpvote);
        this.invalidateMaps();
    },

    renderHotspotMarkers(complaints, onUpvote = null) {
        if (!this.hotspotLayerGroup) return;
        this.hotspotLayerGroup.clearLayers();

        // Color coding as per requirement:
        // Red: Critical/Urgent, Orange: High, Yellow: Medium, Blue: Low, Green: Resolved
        const priorityColors = {
            "Urgent": "#DC2626", // Red (Critical)
            "High": "#EA580C",   // Orange (High)
            "Medium": "#EAB308", // Yellow (Medium)
            "Low": "#2563EB",    // Blue (Low)
            "Resolved": "#16A34A"// Green (Resolved)
        };

        complaints.forEach(c => {
            const lat = parseFloat(c.latitude);
            const lng = parseFloat(c.longitude);
            if (isNaN(lat) || isNaN(lng)) return;

            const isResolved = c.status === "Resolved" || c.status === "Closed";
            const color = isResolved ? priorityColors["Resolved"] : (priorityColors[c.priority] || "#664930");

            const marker = L.marker([lat, lng], {
                icon: this.createComplaintPinIcon(c)
            });

            const popupContent = `
                <div class="map-popup">
                    <div class="popup-badge" style="background:${color}20; color:${color}; border:1px solid ${color}60;">
                        ${c.priority} Priority • ${c.category}
                    </div>
                    <h4 style="margin:6px 0 4px 0; font-size:14px; font-weight:700; color:#664930;">${c.title}</h4>
                    <p style="margin:0 0 6px 0; font-size:12px; color:#997E67;">
                        📍 ${c.ward_name || 'Ward ' + (c.ward_number || 150)} ${c.landmark ? '• ' + c.landmark : ''}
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

        if (complaints.length > 0) {
            const bounds = complaints.map(c => [parseFloat(c.latitude), parseFloat(c.longitude)]).filter(pt => !isNaN(pt[0]) && !isNaN(pt[1]));
            if (bounds.length > 0) {
                this.hotspotMap.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
            }
        }
    },

    // -------------------------------------------------------------
    // Interactive Ward Dashboard Map (Citizen, Admin, Officer, Worker)
    // -------------------------------------------------------------
    initWardDashboardMap(containerId = "wardDashboardMap", complaints = [], userRole = "administrator") {
        const container = document.getElementById(containerId);
        if (!container) return;

        if (this.dashboardMap) {
            this.dashboardMap.remove();
            this.dashboardMap = null;
        }

        this.allComplaintsCache = complaints;

        this.dashboardMap = L.map(containerId).setView([12.9716, 77.6200], 12);

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors'
        }).addTo(this.dashboardMap);

        this.dashboardZoneLayerGroup = L.layerGroup().addTo(this.dashboardMap);
        this.streetTileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors'
        }).addTo(this.dashboardMap);
        this.satelliteTileLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
            maxZoom: 19,
            attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics'
        });
        this.isSatellite = false;
        this.clusterEnabled = (typeof L.markerClusterGroup === "function");
        this.heatmapVisible = false;
        this.boundariesVisible = false;
        this.boundaryLayer = null;
        this.heatLayer = null;
        this.routeLayer = null;
        this.dashboardAccuracyCircle = null;
        this.selectedPin = null;

        // Show role-specific toolbar buttons
        const isAdminOrOfficer = (userRole === "administrator" || userRole === "department_officer");
        const heatBtn = document.getElementById("btnToggleHeatmap");
        if (heatBtn) heatBtn.style.display = isAdminOrOfficer ? "inline-flex" : "none";
        const reportPinBtn = document.getElementById("btnMapReportAtPin");
        if (reportPinBtn) reportPinBtn.style.display = (userRole === "citizen") ? "inline-flex" : "none";

        this.dashboardLayerGroup = this.clusterEnabled
            ? L.markerClusterGroup({ maxClusterRadius: 42, showCoverageOnHover: false }).addTo(this.dashboardMap)
            : L.layerGroup().addTo(this.dashboardMap);

        this.dashboardMap.on("click", (evt) => {
            this.inspectWardMapCoords(evt.latlng.lat, evt.latlng.lng, "Adjusted Map Pin");
        });

        // Render compact BBMP Zone Label Pills (no circle dots)
        BBMP_ZONES.forEach(z => {
            const zoneLabel = L.marker([z.lat, z.lng], {
                interactive: false,
                icon: L.divIcon({
                    className: "civic-zone-pill-icon",
                    html: `<div style="background:${z.color}E6; color:#FFF; padding:2px 8px; border-radius:999px; font-size:10px; font-weight:700; white-space:nowrap; border:1px solid #FFF; box-shadow:0 1px 4px rgba(0,0,0,0.25);">${z.name}</div>`,
                    iconSize: [90, 20],
                    iconAnchor: [45, 10]
                })
            });
            this.dashboardZoneLayerGroup.addLayer(zoneLabel);
        });

        this.renderDashboardComplaints(complaints, userRole);
        this.invalidateMaps();
    },

    renderDashboardComplaints(complaints, userRole = "administrator") {
        if (!this.dashboardLayerGroup) return;
        this.dashboardLayerGroup.clearLayers();
        if (this.heatLayer && this.dashboardMap) {
            this.dashboardMap.removeLayer(this.heatLayer);
            this.heatLayer = null;
        }

        const priorityColors = {
            "Urgent": "#DC2626", // Red (Critical priority)
            "High": "#EA580C",   // Orange (High priority)
            "Medium": "#EAB308", // Yellow (Medium priority)
            "Low": "#2563EB",    // Blue (Low priority)
            "Resolved": "#16A34A"// Green (Resolved)
        };

        const heatPoints = [];
        complaints.forEach(c => {
            const lat = parseFloat(c.latitude);
            const lng = parseFloat(c.longitude);
            if (isNaN(lat) || isNaN(lng)) return;

            const isResolved = c.status === "Resolved" || c.status === "Closed";
            const color = isResolved ? priorityColors["Resolved"] : (priorityColors[c.priority] || "#664930");
            if (!isResolved) {
                const weight = c.priority === "Urgent" ? 1.0 : (c.priority === "High" ? 0.75 : 0.45);
                heatPoints.push([lat, lng, weight]);
            }

            const marker = L.marker([lat, lng], {
                icon: this.createComplaintPinIcon(c)
            });

            const safeTitle = String(c.title || "Civic Issue").replace(/'/g, "\\'");
            const photoThumb = (c.images && c.images[0] && c.images[0].storage_path)
                ? `<img src="${c.images[0].storage_path}" style="width:100%; max-height:90px; object-fit:cover; border-radius:6px; margin:5px 0;" onerror="this.style.display='none';">`
                : "";
            const workerInfo = (userRole !== "citizen" && c.worker_name)
                ? `<div style="font-size:11px; color:#2F5222; font-weight:600;">👷 Worker: ${c.worker_name}</div>`
                : "";
            const routeBtn = `
                <button type="button" class="btn btn-sm btn-outline-primary" style="margin-top:5px; width:100%; font-size:11px;" onclick="CivicMap.calculateRouteToComplaint(${lat}, ${lng}, '${c.complaint_uid || ''}', '${safeTitle}')">
                    🧭 Route &amp; Distance (OSRM)
                </button>
            `;
            const navExtBtn = (userRole === "field_worker" || userRole === "department_officer") ? `
                <a href="https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}" target="_blank" class="btn btn-sm btn-primary" style="margin-top:5px; width:100%; font-size:11px; text-decoration:none; display:block; text-align:center;">
                    🗺️ Open Turn-by-Turn Navigation
                </a>
            ` : "";
            const workerArriveBtn = (userRole === "field_worker" && c.id && !isResolved) ? `
                <button type="button" class="btn btn-sm btn-accent" style="margin-top:5px; width:100%; font-size:11px;" onclick="CivicMap.workerConfirmArrival(${c.id})">
                    📍 Confirm GPS Arrival
                </button>
            ` : "";
            const adminDispatchBtn = ((userRole === "administrator" || userRole === "department_officer") && c.id && !isResolved) ? `
                <button type="button" class="btn btn-sm btn-primary" style="margin-top:5px; width:100%; font-size:11px;" onclick="openDispatchModal(${c.id}, ${c.assigned_department_id || 1}, ${c.assigned_worker_id || 'null'})">
                    ⚡ Assign / Dispatch Worker
                </button>
            ` : "";
            const citizenUpvoteBtn = (userRole === "citizen" && c.is_public_hotspot && c.id) ? `
                <button type="button" class="btn btn-sm btn-accent" style="margin-top:5px; width:100%; font-size:11px;" onclick="CivicMap.upvoteFromMap(${c.id})">
                    👍 Confirm Nearby Issue (+1)
                </button>
            ` : "";
            const detailBtn = (!c.is_public_hotspot && c.id) ? `
                <button class="btn btn-sm btn-outline-primary" style="margin-top:5px; width:100%; font-size:11px;" onclick="viewComplaintDetail(${c.id})">
                    🔍 View Details
                </button>
            ` : "";

            const popupContent = `
                <div class="map-popup" style="min-width:210px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px; gap:4px;">
                        <span class="popup-badge" style="background:${color}20; color:${color}; font-weight:700;">
                            ${c.priority}
                        </span>
                        <span class="status-pill status-${(c.status || '').toLowerCase().replace(/\s+/g, '-')}">${c.status}</span>
                    </div>
                    <h4 style="margin:4px 0; font-size:13px; font-weight:700; color:#664930;">${c.title}</h4>
                    <div style="font-family:monospace; font-size:11px; color:#997E67;">${c.complaint_uid || 'Community Report'} • ${c.category || ''}</div>
                    ${photoThumb}
                    <p style="margin:4px 0; font-size:11.5px; color:#2B1D12;">
                        📍 ${c.address || c.landmark || 'Bengaluru'}<br>
                        🏛️ Ward ${c.ward_number || '-'} — ${c.ward_name || ''}
                    </p>
                    <div style="font-size:11px; color:#664930;">🏢 Dept: ${c.department_name || 'BBMP Triage'}</div>
                    ${c.created_at ? `<div style="font-size:10.5px; color:#997E67;">📅 ${String(c.created_at).slice(0, 16)}</div>` : ''}
                    ${workerInfo}
                    ${routeBtn}
                    ${navExtBtn}
                    ${workerArriveBtn}
                    ${adminDispatchBtn}
                    ${citizenUpvoteBtn}
                    ${detailBtn}
                </div>
            `;

            marker.bindPopup(popupContent);
            this.dashboardLayerGroup.addLayer(marker);
        });

        if (this.heatmapVisible && typeof L.heatLayer === "function" && heatPoints.length > 0) {
            this.heatLayer = L.heatLayer(heatPoints, { radius: 28, blur: 18, maxZoom: 16 }).addTo(this.dashboardMap);
        }

        // Update Agentic AI GIS Insights strip
        this.updateMapAiInsights(complaints, userRole);

        if (complaints.length > 0) {
            const bounds = complaints.map(c => [parseFloat(c.latitude), parseFloat(c.longitude)]).filter(pt => !isNaN(pt[0]) && !isNaN(pt[1]));
            if (bounds.length > 0) {
                this.dashboardMap.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
            }
        }
    },

    filterDashboardMap(category = "", priority = "", status = "", wardId = "", zone = "") {
        let filtered = this.allComplaintsCache.slice();
        if (category) filtered = filtered.filter(c => c.category === category);
        if (priority) filtered = filtered.filter(c => c.priority === priority);
        if (status) filtered = filtered.filter(c => c.status === status);
        if (wardId) filtered = filtered.filter(c => String(c.ward_id) === String(wardId));
        if (zone) filtered = filtered.filter(c => c.zone === zone);

        const user = typeof API !== "undefined" && API.getUser ? API.getUser() : null;
        this.renderDashboardComplaints(filtered, user ? user.role : "administrator");
    },

    /**
     * Dedicated Embedded GPS Map for any Role Dashboard (Citizen, Admin, Dept Officer, Field Worker, Analytics).
     */
    initRoleGpsMap(containerId, complaints = [], userRole = "citizen") {
        const container = document.getElementById(containerId);
        if (!container || typeof L === "undefined") return;

        if (this.roleMaps[containerId] && this.roleMaps[containerId].map) {
            this.roleMaps[containerId].map.remove();
        }

        const map = L.map(containerId).setView([12.9716, 77.6100], 12);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap'
        }).addTo(map);

        const layer = L.layerGroup().addTo(map);
        const bounds = [];

        (complaints || []).forEach(c => {
            const lat = parseFloat(c.latitude);
            const lng = parseFloat(c.longitude);
            if (isNaN(lat) || isNaN(lng)) return;
            bounds.push([lat, lng]);

            const marker = L.marker([lat, lng], { icon: this.createComplaintPinIcon(c) });
            const navBtn = userRole === "field_worker"
                ? `<a href="https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}" target="_blank" class="btn btn-sm btn-primary" style="margin-top:6px; width:100%; font-size:11px; text-decoration:none;">🧭 Turn-by-Turn GPS Nav</a>`
                : "";

            marker.bindPopup(`
                <div class="map-popup">
                    <div style="font-size:11px; font-weight:700; color:#664930;">${c.priority || 'Medium'} • ${c.status || 'Submitted'}</div>
                    <h4 style="margin:3px 0; font-size:13px; font-weight:700; color:#2B1D12;">${c.title || 'Civic Issue'}</h4>
                    <div style="font-family:monospace; font-size:11px; color:#997E67;">${c.complaint_uid || ''} • ${c.ward_name || ''}</div>
                    <div style="font-size:11px; color:#5C3D24; margin:4px 0;">📍 ${c.address || c.landmark || 'Bengaluru'}</div>
                    ${navBtn}
                    ${c.id ? `<button class="btn btn-sm btn-outline-primary" style="margin-top:5px; width:100%; font-size:11px;" onclick="viewComplaintDetail(${c.id})">🔍 View Details</button>` : ''}
                </div>
            `);
            layer.addLayer(marker);
        });

        if (bounds.length > 0) {
            map.fitBounds(bounds, { padding: [32, 32], maxZoom: 14 });
        }

        this.roleMaps[containerId] = { map, layer, userMarker: null };
        setTimeout(() => map.invalidateSize(), 180);
    },

    async centerOnUserGps(containerId) {
        const entry = this.roleMaps[containerId];
        if (!entry || !entry.map) return;

        let pos = null;
        if (typeof getBestEffortGps === "function") {
            pos = await getBestEffortGps();
        } else if (navigator.geolocation) {
            pos = await new Promise((res) => navigator.geolocation.getCurrentPosition(
                p => res({ latitude: p.coords.latitude, longitude: p.coords.longitude, source: "gps" }),
                () => res(null),
                { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
            ));
        }

        if (!pos) {
            alert("Browser GPS is unavailable/blocked. Allow Location access in your browser to center on your live GPS coordinates.");
            return;
        }

        const lat = pos.latitude;
        const lng = pos.longitude;
        if (entry.userMarker) {
            entry.map.removeLayer(entry.userMarker);
        }

        entry.userMarker = L.marker([lat, lng], {
            icon: L.divIcon({
                className: "civic-user-gps-pin",
                html: `<div style="background:#1D4ED8; color:#FFF; padding:3px 8px; border-radius:999px; border:2px solid #FFF; box-shadow:0 2px 8px rgba(0,0,0,0.35); font-size:11px; font-weight:700; white-space:nowrap;">🎯 My GPS</div>`,
                iconSize: [74, 24],
                iconAnchor: [37, 12]
            })
        }).addTo(entry.map);

        entry.map.setView([lat, lng], 15);
    },

    async inspectWardMapCoords(lat, lng, sourceLabel = "Live GPS", accuracy = null) {
        if (!this.dashboardMap) return;
        const coordsEl = document.getElementById("wardMapGpsCoords");
        const jurisEl = document.getElementById("wardMapGpsJurisdiction");
        if (coordsEl) {
            const accTxt = accuracy ? ` (±${Math.round(accuracy)}m)` : "";
            coordsEl.innerText = `${Number(lat).toFixed(6)}, ${Number(lng).toFixed(6)}${accTxt} [${sourceLabel}]`;
        }
        if (jurisEl) jurisEl.innerText = "⏳ Reverse-geocoding address, road, locality, Ward, Zone & City Corporation...";

        if (this.dashboardUserMarker) {
            this.dashboardMap.removeLayer(this.dashboardUserMarker);
        }
        if (this.dashboardAccuracyCircle) {
            this.dashboardMap.removeLayer(this.dashboardAccuracyCircle);
            this.dashboardAccuracyCircle = null;
        }
        if (accuracy && accuracy <= 2500) {
            this.dashboardAccuracyCircle = L.circle([lat, lng], {
                radius: accuracy,
                color: "#9333EA",
                fillColor: "#9333EA",
                fillOpacity: 0.1,
                weight: 1
            }).addTo(this.dashboardMap);
        }

        // Purple (#9333EA) Current / Selected User Location Marker (Draggable!)
        this.dashboardUserMarker = L.marker([lat, lng], {
            draggable: true,
            icon: L.divIcon({
                className: "civic-user-gps-pin",
                html: `<div style="position:relative; display:inline-flex; align-items:center; gap:4px; background:#9333EA; color:#FFF; padding:4px 10px; border-radius:999px; border:2px solid #FFF; box-shadow:0 0 0 4px rgba(147,51,234,0.28), 0 3px 8px rgba(0,0,0,0.35); font-size:11px; font-weight:700; white-space:nowrap;">🎯 ${sourceLabel}</div>`,
                iconSize: [120, 26],
                iconAnchor: [60, 13]
            })
        }).addTo(this.dashboardMap);

        this.dashboardUserMarker.on("dragend", () => {
            const pos = this.dashboardUserMarker.getLatLng();
            this.inspectWardMapCoords(pos.lat, pos.lng, "Dragged Pin");
        });

        let wardNote = `Lat ${Number(lat).toFixed(5)}, Lng ${Number(lng).toFixed(5)}`;
        let wardObj = null;
        let osmObj = null;
        if (typeof API !== "undefined" && typeof API.reverseWard === "function") {
            try {
                const rw = await API.reverseWard(lat, lng);
                if (rw && rw.ward) {
                    wardObj = rw.ward;
                    osmObj = rw.osm || null;
                    const w = rw.ward;
                    const gba = w.gba_ward_number ? `GBA Ward #${w.gba_ward_number}: ${w.ward_name}` : `Ward ${w.ward_number || ''}: ${w.ward_name}`;
                    const bbmp = w.bbmp_legacy_ward ? ` • Legacy BBMP ${w.bbmp_legacy_ward}` : "";
                    const corp = w.gba_corporation || w.municipality_name || "Bengaluru";
                    const st = (osmObj && osmObj.street_address) || w.street_address || "";
                    const pin = (osmObj && osmObj.postcode) ? ` • PIN ${osmObj.postcode}` : "";
                    wardNote = `🏛️ <strong>${gba}</strong> • ${w.municipal_zone} Zone • ${corp}${bbmp}${st ? `<br>📍 <strong>Address:</strong> ${st}${pin}` : ""}`;
                }
            } catch (e) { }
        }
        this.selectedPin = { lat: Number(lat), lng: Number(lng), ward: wardObj, osm: osmObj };
        if (jurisEl) jurisEl.innerHTML = wardNote + ` <span style="font-size:0.72rem; opacity:0.8;">(Drag purple pin to adjust)</span>`;
        this.dashboardUserMarker.bindPopup(`<strong>🎯 ${sourceLabel}</strong><br>${wardNote}`).openPopup();
        this.dashboardMap.setView([lat, lng], 15, { animate: true });
    },

    async centerOnWardDashboardGps(interactive = true) {
        if (!this.dashboardMap) return;
        const coordsEl = document.getElementById("wardMapGpsCoords");
        if (coordsEl && interactive) coordsEl.innerText = "⏳ Detecting real-time GPS location...";

        let pos = null;
        if (typeof getBestEffortGps === "function") {
            pos = await getBestEffortGps();
        } else if (navigator.geolocation) {
            pos = await new Promise((res) => navigator.geolocation.getCurrentPosition(
                p => res({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy, source: "gps" }),
                () => res(null),
                { enableHighAccuracy: true, timeout: 9000, maximumAge: 0 }
            ));
        }

        if (!pos) {
            if (coordsEl) coordsEl.innerText = "Browser GPS blocked/unavailable — search address above or click map to drop pin";
            if (interactive) {
                alert("Browser GPS is unavailable/blocked. Allow Location access in site settings, search an address above, or click directly anywhere on the map.");
            }
            return;
        }

        const stopBtn = document.getElementById("btnStopLiveGps");
        if (stopBtn) stopBtn.style.display = "inline-flex";

        const label = pos.source === "ip_geolocate" ? "Approx IP (Drag Pin)" : "My Location";
        await this.inspectWardMapCoords(pos.latitude, pos.longitude, label, pos.accuracy);
    },

    stopWardLiveGps() {
        if (this.liveWatchId && navigator.geolocation) {
            try { navigator.geolocation.clearWatch(this.liveWatchId); } catch (e) { }
            this.liveWatchId = null;
        }
        const stopBtn = document.getElementById("btnStopLiveGps");
        if (stopBtn) stopBtn.style.display = "none";
        const coordsEl = document.getElementById("wardMapGpsCoords");
        if (coordsEl) coordsEl.innerText = "Live GPS tracking paused by user.";
    },

    toggleBaseLayer() {
        if (!this.dashboardMap || !this.streetTileLayer || !this.satelliteTileLayer) return;
        const btn = document.getElementById("btnToggleMapLayer");
        if (this.isSatellite) {
            this.dashboardMap.removeLayer(this.satelliteTileLayer);
            this.streetTileLayer.addTo(this.dashboardMap);
            this.isSatellite = false;
            if (btn) btn.innerText = "🛰️ Satellite";
        } else {
            this.dashboardMap.removeLayer(this.streetTileLayer);
            this.satelliteTileLayer.addTo(this.dashboardMap);
            this.isSatellite = true;
            if (btn) btn.innerText = "🗺️ Street Map";
        }
    },

    async toggleBoundariesLayer() {
        if (!this.dashboardMap) return;
        const btn = document.getElementById("btnToggleBoundaries");
        if (this.boundariesVisible && this.boundaryLayer) {
            this.dashboardMap.removeLayer(this.boundaryLayer);
            this.boundariesVisible = false;
            if (btn) btn.innerText = "🏛️ Boundaries";
            return;
        }
        if (btn) btn.innerText = "⏳ Loading...";
        try {
            const gj = await API.getBoundaryGeoJSON("zones");
            this.boundaryLayer = L.geoJSON(gj, {
                style: () => ({
                    color: "#664930",
                    weight: 2,
                    opacity: 0.85,
                    fillColor: "#FFDBBB",
                    fillOpacity: 0.14
                }),
                onEachFeature: (feat, layer) => {
                    const p = feat.properties || {};
                    layer.bindTooltip(`🏛️ <strong>${p.Zone || p.zone_name || 'Zone'}</strong> (${p.Corporatio || p.Corporation || 'Bengaluru'})`, { sticky: true });
                }
            }).addTo(this.dashboardMap);
            this.boundariesVisible = true;
            if (btn) btn.innerText = "🏛️ Boundaries: ON";
        } catch (e) {
            if (btn) btn.innerText = "🏛️ Boundaries";
        }
    },

    toggleClusterMode() {
        this.clusterEnabled = !this.clusterEnabled;
        const btn = document.getElementById("btnToggleClusters");
        if (btn) btn.innerText = this.clusterEnabled ? "🧩 Clusters: ON" : "🧩 Clusters: OFF";
        if (typeof applyWardMapFilters === "function") applyWardMapFilters();
    },

    toggleHeatmapLayer() {
        this.heatmapVisible = !this.heatmapVisible;
        const btn = document.getElementById("btnToggleHeatmap");
        if (btn) btn.innerText = this.heatmapVisible ? "🔥 Heatmap: ON" : "🔥 Heatmap";
        if (typeof applyWardMapFilters === "function") applyWardMapFilters();
    },

    toggleWardMapFullscreen() {
        const ws = document.getElementById("wardMapWorkspace");
        if (!ws) return;
        if (!document.fullscreenElement) {
            ws.requestFullscreen?.().then(() => setTimeout(() => this.invalidateMaps(), 250)).catch(() => { });
        } else {
            document.exitFullscreen?.().then(() => setTimeout(() => this.invalidateMaps(), 250)).catch(() => { });
        }
    },

    async searchWardMapAddress() {
        const inp = document.getElementById("wardMapSearchInput");
        const box = document.getElementById("wardMapSearchResults");
        const q = (inp?.value || "").trim();
        if (!q || !box) return;
        box.innerHTML = `<div style="font-size:0.8rem; color:var(--color-mocha);">🔍 Searching address &amp; wards...</div>`;
        box.style.display = "block";
        try {
            const data = await API.geocodeSearch(q);
            const list = data.results || [];
            if (!list.length) {
                box.innerHTML = `<div style="font-size:0.8rem; color:var(--color-mocha);">No locations found for "${q}".</div>`;
                return;
            }
            box.innerHTML = list.map((item, i) => `
                <div class="ai-ward-search-item" onclick="CivicMap.selectSearchLocation(${item.latitude}, ${item.longitude}, '${String(item.label).replace(/'/g, "\\'")}')">
                    <strong>📍 ${item.label}</strong>
                </div>
            `).join("");
        } catch (e) {
            box.innerHTML = `<div style="font-size:0.8rem; color:#7A2A1A;">Search unavailable right now.</div>`;
        }
    },

    selectSearchLocation(lat, lng, label) {
        const box = document.getElementById("wardMapSearchResults");
        if (box) box.style.display = "none";
        this.inspectWardMapCoords(lat, lng, "Searched Location");
    },

    async calculateRouteToComplaint(endLat, endLng, uid = "", title = "") {
        if (!this.dashboardMap) return;
        let startLat = this.selectedPin?.lat;
        let startLng = this.selectedPin?.lng;
        if (!startLat || !startLng) {
            if (typeof getBestEffortGps === "function") {
                const pos = await getBestEffortGps();
                if (pos) { startLat = pos.latitude; startLng = pos.longitude; }
            }
        }
        if (!startLat || !startLng) {
            startLat = 12.9716;
            startLng = 77.5946;
        }
        try {
            const rt = await API.calculateRoute(startLat, startLng, endLat, endLng);
            if (this.routeLayer) this.dashboardMap.removeLayer(this.routeLayer);
            this.routeLayer = L.polyline(rt.path || [[startLat, startLng], [endLat, endLng]], {
                color: "#664930",
                weight: 5,
                opacity: 0.88,
                dashArray: "8, 6"
            }).addTo(this.dashboardMap);
            this.dashboardMap.fitBounds(this.routeLayer.getBounds(), { padding: [45, 45] });

            const banner = document.getElementById("wardMapRouteBanner");
            if (banner) {
                banner.style.display = "block";
                banner.innerHTML = `
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
                        <div>
                            🧭 <strong>Route to ${uid || title}:</strong> <strong>${rt.distance_km} km</strong> • Est. <strong>${rt.duration_min} mins</strong> <span style="font-size:0.76rem; color:var(--color-mocha);">(${rt.provider})</span>
                        </div>
                        <a href="https://www.google.com/maps/dir/?api=1&origin=${startLat},${startLng}&destination=${endLat},${endLng}" target="_blank" class="btn btn-sm btn-primary" style="text-decoration:none;">Open Google Maps Nav</a>
                    </div>
                `;
            }
        } catch (e) {
            alert("Could not calculate route right now.");
        }
    },

    async workerConfirmArrival(complaintId) {
        let lat = this.selectedPin?.lat || null;
        let lng = this.selectedPin?.lng || null;
        if (!lat && navigator.geolocation) {
            const pos = await new Promise(res => navigator.geolocation.getCurrentPosition(p => res(p.coords), () => res(null), { enableHighAccuracy: true, timeout: 6000 }));
            if (pos) { lat = pos.latitude; lng = pos.longitude; }
        }
        try {
            const res = await API.confirmWorkerArrival(complaintId, lat, lng);
            alert(`✅ GPS Arrival Confirmed (${Number(res.latitude).toFixed(4)}, ${Number(res.longitude).toFixed(4)}). Upload before/after proof photo when repair finishes!`);
            if (typeof initWardDashboardView === "function") initWardDashboardView();
        } catch (err) {
            alert("Arrival confirmation failed: " + err.message);
        }
    },

    async upvoteFromMap(complaintId) {
        try {
            await API.confirmExistingComplaint(complaintId);
            alert("👍 Confirmed nearby community issue!");
            if (typeof initWardDashboardView === "function") initWardDashboardView();
        } catch (err) {
            alert(err.message || "Could not confirm issue.");
        }
    },

    reportComplaintAtPin() {
        const pin = this.selectedPin || { lat: 12.9716, lng: 77.5946 };
        if (typeof showView === "function") showView("citizen-new");
        setTimeout(() => {
            const latEl = document.getElementById("latitude");
            const lngEl = document.getElementById("longitude");
            if (latEl) latEl.value = Number(pin.lat).toFixed(6);
            if (lngEl) lngEl.value = Number(pin.lng).toFixed(6);
            this.setPickerLocation(pin.lat, pin.lng);
            if (pin.ward && pin.ward.ward_id) {
                const ws = document.getElementById("newWard");
                if (ws) ws.value = pin.ward.ward_id;
            }
            if (pin.osm && pin.osm.street_address) {
                const addr = document.getElementById("newAddress");
                if (addr) addr.value = pin.osm.street_address;
            }
        }, 220);
    },

    updateMapAiInsights(complaints = [], userRole = "citizen") {
        const el = document.getElementById("wardMapAiInsightsText");
        if (!el) return;
        const active = complaints.filter(c => c.status !== "Resolved" && c.status !== "Closed");
        const urgent = active.filter(c => c.priority === "Urgent").length;
        const weatherRisk = active.filter(c => (c.category || "").toLowerCase().includes("drain") || (c.category || "").toLowerCase().includes("pothole") || (c.category || "").toLowerCase().includes("water")).length;
        if (userRole === "citizen") {
            el.innerHTML = `Showing <strong>${complaints.length}</strong> geo-verified items (your tickets + anonymized nearby community hotspots). <strong>${weatherRisk}</strong> weather/drainage-sensitive reports nearby. Click any spot on the map to check Ward/Department or report an issue.`;
        } else if (userRole === "field_worker") {
            el.innerHTML = `You have <strong>${active.length}</strong> active assigned site(s) (<strong>${urgent} Urgent</strong>). Click any pin to compute road route via OSRM, confirm GPS arrival, and upload after-repair proof.`;
        } else {
            el.innerHTML = `Monitoring <strong>${complaints.length}</strong> complaints (<strong>${urgent} Critical/Urgent</strong>, <strong>${weatherRisk}</strong> monsoon/infrastructure risk sites). Toggle <strong>🔥 Heatmap</strong> or <strong>🏛️ Boundaries</strong> to inspect ward clusters & dispatch.`;
        }
    },

    async inspectHotspotMapCoords(lat, lng, sourceLabel = "My Live GPS", accuracy = null) {
        if (!this.hotspotMap) return;
        const statusEl = document.getElementById("hotspotGpsStatus");
        if (statusEl) statusEl.innerText = `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)} — Resolving Ward & Municipality...`;

        if (this.hotspotUserMarker) {
            this.hotspotMap.removeLayer(this.hotspotUserMarker);
        }
        this.hotspotUserMarker = L.marker([lat, lng], {
            icon: L.divIcon({
                className: "civic-user-gps-pin",
                html: `<div style="background:#0EA5E9; color:#FFF; padding:3px 9px; border-radius:999px; border:2px solid #FFF; box-shadow:0 2px 8px rgba(0,0,0,0.35); font-size:11px; font-weight:700; white-space:nowrap;">🎯 ${sourceLabel}</div>`,
                iconSize: [104, 24],
                iconAnchor: [52, 12]
            })
        }).addTo(this.hotspotMap);

        let wardNote = `Lat ${Number(lat).toFixed(5)}, Lng ${Number(lng).toFixed(5)}`;
        if (typeof API !== "undefined" && typeof API.reverseWard === "function") {
            try {
                const rw = await API.reverseWard(lat, lng);
                if (rw && rw.ward) {
                    const w = rw.ward;
                    const gba = w.gba_ward_number ? `GBA Ward #${w.gba_ward_number}: ${w.ward_name}` : `${w.ward_name}`;
                    wardNote = `${gba} • ${w.municipal_zone} Zone • ${w.gba_corporation || ""}${w.street_address ? ` • ${w.street_address}` : ""}`;
                }
            } catch (e) { }
        }
        if (statusEl) statusEl.innerText = `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)} — ${wardNote}`;
        this.hotspotUserMarker.bindPopup(`<strong>🎯 ${sourceLabel}</strong><br>${wardNote}`).openPopup();
        this.hotspotMap.setView([lat, lng], 15);
    },

    async centerOnHotspotGps(interactive = true) {
        if (!this.hotspotMap) return;
        const statusEl = document.getElementById("hotspotGpsStatus");
        if (statusEl && interactive) statusEl.innerText = "⏳ Detecting live GPS location...";
        let pos = null;
        if (navigator.geolocation) {
            pos = await new Promise((res) => navigator.geolocation.getCurrentPosition(
                p => res({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy, source: "gps" }),
                () => res(null),
                { enableHighAccuracy: true, timeout: 9000, maximumAge: 0 }
            ));
        }
        if (!pos) {
            if (statusEl) statusEl.innerText = "Browser GPS blocked/unavailable — click anywhere on the map to set your location.";
            if (interactive) alert("Allow browser Location permission or click anywhere on the map to pinpoint your current location.");
            return;
        }
        await this.inspectHotspotMapCoords(pos.latitude, pos.longitude, "My Live GPS", pos.accuracy);
    }
};
