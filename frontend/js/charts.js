/**
 * CIVIX.AI — Interactive Bar Graph & Donut Graph Renderer
 * Zero-dependency high-DPI SVG graphs matching the Neutral Elegance civic palette.
 */
const CivicCharts = {
    STATUS_COLORS: {
        "Submitted": "#997E67",
        "Under Review": "#D97706",
        "Assigned": "#2563EB",
        "In Progress": "#EA580C",
        "Delayed": "#DC2626",
        "Resolved": "#2F5222",
        "Closed": "#166534",
        "Reopened": "#9333EA"
    },

    PRIORITY_COLORS: {
        "Urgent": "#DC2626",
        "High": "#EA580C",
        "Medium": "#EAB308",
        "Low": "#2563EB"
    },

    PALETTE: [
        "#664930", "#2F5222", "#C94A29", "#2563EB", "#D97706",
        "#997E67", "#24485A", "#7A2A1A", "#0D9488", "#7C3AED"
    ],

    esc(s) {
        return String(s ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    },

    /**
     * Summarize a list of complaint objects into Bar/Donut series.
     */
    summarizeComplaints(complaints = []) {
        const statusCounts = {};
        const categoryCounts = {};
        const priorityCounts = {};
        const wardCounts = {};

        complaints.forEach(c => {
            const st = c.status || "Submitted";
            statusCounts[st] = (statusCounts[st] || 0) + 1;

            const cat = (c.category || "Other").replace(" & ", " / ");
            categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;

            const pr = c.priority || "Medium";
            priorityCounts[pr] = (priorityCounts[pr] || 0) + 1;

            const wName = c.ward_name ? `${c.ward_name}` : `Ward ${c.ward_number || 1}`;
            wardCounts[wName] = (wardCounts[wName] || 0) + 1;
        });

        const toSeries = (mapObj, colorMap = null) =>
            Object.entries(mapObj)
                .map(([label, value], idx) => ({
                    label,
                    value,
                    color: (colorMap && colorMap[label]) || this.PALETTE[idx % this.PALETTE.length]
                }))
                .sort((a, b) => b.value - a.value);

        return {
            byStatus: toSeries(statusCounts, this.STATUS_COLORS),
            byCategory: toSeries(categoryCounts),
            byPriority: ["Urgent", "High", "Medium", "Low"]
                .filter(k => priorityCounts[k] > 0)
                .map(k => ({ label: k, value: priorityCounts[k], color: this.PRIORITY_COLORS[k] })),
            byWard: toSeries(wardCounts).slice(0, 8)
        };
    },

    /**
     * Render an interactive SVG Donut Chart + swatch legend.
     * items: [{ label, value, color? }]
     */
    renderDonut(containerId, items = [], options = {}) {
        const el = document.getElementById(containerId);
        if (!el) return;

        const cleanItems = (items || []).filter(i => Number(i.value) > 0);
        const total = cleanItems.reduce((sum, i) => sum + Number(i.value), 0);
        const centerLabel = options.centerLabel || "Total";

        if (total === 0) {
            el.innerHTML = `<div class="civic-chart-empty">No data available yet for Donut Chart.</div>`;
            return;
        }

        const size = 180;
        const cx = size / 2;
        const cy = size / 2;
        const r = 64;
        const circumference = 2 * Math.PI * r;
        let cumulativeLen = 0;

        const arcs = cleanItems.map((item, idx) => {
            const val = Number(item.value);
            const pct = (val / total) * 100;
            const segLen = (val / total) * circumference;
            const color = item.color || this.PALETTE[idx % this.PALETTE.length];
            const dashOffset = -cumulativeLen;
            cumulativeLen += segLen;
            const safeLabel = this.esc(item.label);

            return `
                <circle
                    cx="${cx}" cy="${cy}" r="${r}"
                    fill="transparent"
                    stroke="${color}"
                    stroke-width="26"
                    stroke-dasharray="${segLen.toFixed(2)} ${(circumference - segLen).toFixed(2)}"
                    stroke-dashoffset="${dashOffset.toFixed(2)}"
                    class="civic-donut-slice"
                >
                    <title>${safeLabel}: ${val} (${pct.toFixed(1)}%)</title>
                </circle>
            `;
        }).join("");

        const legendHtml = cleanItems.map((item, idx) => {
            const val = Number(item.value);
            const pct = Math.round((val / total) * 100);
            const color = item.color || this.PALETTE[idx % this.PALETTE.length];
            return `
                <div class="civic-chart-legend-row" title="${this.esc(item.label)}: ${val} (${pct}%)">
                    <span class="civic-legend-bar-swatch" style="background:${color};"></span>
                    <span class="civic-legend-name">${this.esc(item.label)}</span>
                    <span class="civic-legend-val">${val} (${pct}%)</span>
                </div>
            `;
        }).join("");

        el.innerHTML = `
            <div class="civic-donut-wrap">
                <div class="civic-donut-svg-box">
                    <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-label="Donut Chart">
                        <circle cx="${cx}" cy="${cy}" r="${r}" fill="transparent" stroke="#F0E7DE" stroke-width="26"></circle>
                        <g transform="rotate(-90 ${cx} ${cy})">${arcs}</g>
                    </svg>
                    <div class="civic-donut-center">
                        <div class="civic-donut-total">${total}</div>
                        <div class="civic-donut-sub">${this.esc(centerLabel)}</div>
                    </div>
                </div>
                <div class="civic-chart-legend">${legendHtml}</div>
            </div>
        `;
    },

    /**
     * Render a crisp Vertical Column Bar Graph in SVG with axis, gridlines, and counts.
     * items: [{ label, value, color? }]
     */
    renderBar(containerId, items = [], options = {}) {
        const el = document.getElementById(containerId);
        if (!el) return;

        const cleanItems = (items || []).slice(0, options.maxBars || 8);
        const total = cleanItems.reduce((sum, i) => sum + Number(i.value || 0), 0);

        if (cleanItems.length === 0 || total === 0) {
            el.innerHTML = `<div class="civic-chart-empty">No data available yet for Bar Graph.</div>`;
            return;
        }

        const width = 420;
        const height = 225;
        const padLeft = 34;
        const padRight = 14;
        const padTop = 24;
        const padBottom = 56;
        const chartW = width - padLeft - padRight;
        const chartH = height - padTop - padBottom;
        const maxVal = Math.max(1, ...cleanItems.map(i => Number(i.value || 0)));

        // Gridlines (4 levels)
        const gridLines = [0, 0.25, 0.5, 0.75, 1].map(frac => {
            const y = padTop + chartH - frac * chartH;
            const tickVal = Math.round(maxVal * frac);
            return `
                <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${width - padRight}" y2="${y.toFixed(1)}"
                    stroke="${frac === 0 ? '#997E67' : '#EFE6DD'}" stroke-width="${frac === 0 ? 1.5 : 1}" />
                <text x="${padLeft - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end"
                    fill="#997E67" font-size="10" font-weight="600">${tickVal}</text>
            `;
        }).join("");

        const slotW = chartW / cleanItems.length;
        const barW = Math.min(44, Math.max(18, slotW * 0.62));

        const barsSvg = cleanItems.map((item, idx) => {
            const val = Number(item.value || 0);
            const h = (val / maxVal) * chartH;
            const x = padLeft + idx * slotW + (slotW - barW) / 2;
            const y = padTop + chartH - h;
            const color = item.color || this.PALETTE[idx % this.PALETTE.length];
            const shortLbl = item.label.length > 13 ? item.label.slice(0, 12) + "…" : item.label;

            return `
                <g class="civic-bar-group">
                    <title>${this.esc(item.label)}: ${val}</title>
                    <rect
                        x="${x.toFixed(1)}" y="${y.toFixed(1)}"
                        width="${barW.toFixed(1)}" height="${Math.max(2, h).toFixed(1)}"
                        rx="5" ry="5" fill="${color}" class="civic-bar-rect"
                    />
                    <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}"
                        text-anchor="middle" fill="#2B1D12" font-size="11" font-weight="700">${val}</text>
                    <text x="${(x + barW / 2).toFixed(1)}" y="${height - padBottom + 15}"
                        text-anchor="end" fill="#664930" font-size="10" font-weight="600"
                        transform="rotate(-24 ${(x + barW / 2).toFixed(1)} ${height - padBottom + 15})">${this.esc(shortLbl)}</text>
                </g>
            `;
        }).join("");

        el.innerHTML = `
            <div class="civic-bar-wrap">
                <svg viewBox="0 0 ${width} ${height}" class="civic-bar-svg" aria-label="Bar Graph">
                    ${gridLines}
                    ${barsSvg}
                </svg>
            </div>
        `;
    }
};
