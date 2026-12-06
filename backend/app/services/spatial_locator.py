"""
True Point-in-Polygon Spatial GIS Locator for Bengaluru (GBA 369 Wards + 10 Zones + 5 Corporations + Legacy BBMP Wards).
Loaded from Bharatlas & DataMeet/KGIS GeoJSON spatial files.
Zero C-library dependencies (pure-Python bounding-box indexed ray-casting).
"""
import json
import math
from pathlib import Path
from typing import Optional, Dict, Any, List, Tuple

GEOJSON_DIR = Path(__file__).resolve().parent.parent / "data" / "geojson"


def _extract_rings(geometry: dict) -> List[List[List[float]]]:
    """Extracts outer rings from Polygon or MultiPolygon GeoJSON geometry."""
    if not geometry:
        return []
    gtype = geometry.get("type")
    coords = geometry.get("coordinates") or []
    rings = []
    if gtype == "Polygon" and coords:
        rings.append(coords[0])
    elif gtype == "MultiPolygon":
        for poly in coords:
            if poly:
                rings.append(poly[0])
    return rings


def _compute_bbox_and_centroid(rings: List[List[List[float]]]) -> Tuple[Tuple[float, float, float, float], float, float]:
    min_lng, min_lat = float("inf"), float("inf")
    max_lng, max_lat = float("-inf"), float("-inf")
    sum_lat, sum_lng, count = 0.0, 0.0, 0
    for ring in rings:
        for pt in ring:
            lng, lat = float(pt[0]), float(pt[1])
            if lng < min_lng:
                min_lng = lng
            if lng > max_lng:
                max_lng = lng
            if lat < min_lat:
                min_lat = lat
            if lat > max_lat:
                max_lat = lat
            sum_lat += lat
            sum_lng += lng
            count += 1
    if count == 0:
        return (0.0, 0.0, 0.0, 0.0), 12.9716, 77.5946
    return (min_lng, min_lat, max_lng, max_lat), (sum_lat / count), (sum_lng / count)


def _point_in_ring(lng: float, lat: float, ring: List[List[float]]) -> bool:
    """Ray-casting point-in-polygon algorithm."""
    inside = False
    n = len(ring)
    if n < 3:
        return False
    j = n - 1
    for i in range(n):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if ((yi > lat) != (yj > lat)):
            denom = (yj - yi) or 1e-12
            if lng < (xj - xi) * (lat - yi) / denom + xi:
                inside = not inside
        j = i
    return inside


class BengaluruSpatialLocator:
    def __init__(self):
        self.gba_wards: List[Dict[str, Any]] = []
        self.bbmp_wards: List[Dict[str, Any]] = []
        self.gba_zones: List[Dict[str, Any]] = []
        self.gba_corps: List[Dict[str, Any]] = []
        self._load_all()

    def _load_geojson_index(self, filename: str, mapper) -> List[Dict[str, Any]]:
        path = GEOJSON_DIR / filename
        if not path.exists():
            return []
        try:
            with open(path, "r", encoding="utf-8") as f:
                gj = json.load(f)
            indexed = []
            for feat in gj.get("features", []):
                rings = _extract_rings(feat.get("geometry"))
                if not rings:
                    continue
                bbox, clat, clng = _compute_bbox_and_centroid(rings)
                props = feat.get("properties") or {}
                item = mapper(props)
                item.update({
                    "bbox": bbox,
                    "rings": rings,
                    "centroid_lat": round(clat, 6),
                    "centroid_lng": round(clng, 6)
                })
                indexed.append(item)
            return indexed
        except Exception as e:
            print(f"[SPATIAL LOCATOR] Failed loading {filename}: {e}")
            return []

    def _load_all(self):
        self.gba_wards = self._load_geojson_index("wards_gba_369.geojson", lambda p: {
            "ward_id": p.get("ward_id"),
            "ward_name": p.get("ward_name"),
            "ward_name_kn": p.get("ward_name_kn"),
            "corporation": p.get("Corporation"),
            "corporation_kn": p.get("corporation_kn"),
            "zone": p.get("zone"),
            "zone_name": p.get("zone_name"),
            "ac": p.get("ac"),
            "ac_kn": p.get("ac_kn"),
            "assembly": p.get("Assembly"),
            "ro_division": p.get("RO_Division"),
            "aro_subdivision": p.get("ARO_ Sub Division") or p.get("ARO_Sub Division"),
        })
        self.bbmp_wards = self._load_geojson_index("bbmp_198_wards.geojson", lambda p: {
            "ward_number": int(p["KGISWardNo"]) if str(p.get("KGISWardNo", "")).isdigit() else None,
            "ward_name": p.get("KGISWardName"),
            "lgd_code": p.get("LGD_WardCode"),
        })
        self.gba_zones = self._load_geojson_index("zones_gba_10.geojson", lambda p: {
            "corporation": p.get("Corporatio"),
            "zone": p.get("Zone"),
        })
        self.gba_corps = self._load_geojson_index("corporations_gba_5.geojson", lambda p: {
            "corporation_name": p.get("namecol"),
        })

    def _find_containing(self, items: List[Dict[str, Any]], lat: float, lng: float) -> Optional[Dict[str, Any]]:
        for item in items:
            min_lng, min_lat, max_lng, max_lat = item["bbox"]
            if min_lng <= lng <= max_lng and min_lat <= lat <= max_lat:
                for ring in item["rings"]:
                    if _point_in_ring(lng, lat, ring):
                        return item
        return None

    def locate_point(self, lat: float, lng: float) -> Optional[Dict[str, Any]]:
        """Resolves exact GPS (lat, lng) using Point-in-Polygon across GBA 369 & BBMP GeoJSONs."""
        gba_w = self._find_containing(self.gba_wards, lat, lng)
        bbmp_w = self._find_containing(self.bbmp_wards, lat, lng)
        gba_z = self._find_containing(self.gba_zones, lat, lng)
        gba_c = self._find_containing(self.gba_corps, lat, lng)

        if not (gba_w or bbmp_w or gba_z or gba_c):
            return None

        return {
            "gba_ward": {
                "ward_number": gba_w.get("ward_id"),
                "ward_name": gba_w.get("ward_name"),
                "ward_name_kn": gba_w.get("ward_name_kn"),
                "zone": gba_w.get("zone"),
                "zone_name": gba_w.get("zone_name"),
                "corporation": gba_w.get("corporation"),
                "corporation_kn": gba_w.get("corporation_kn"),
                "assembly": gba_w.get("assembly") or gba_w.get("ac"),
                "ro_division": gba_w.get("ro_division"),
                "aro_subdivision": gba_w.get("aro_subdivision"),
            } if gba_w else None,
            "bbmp_ward": {
                "ward_number": bbmp_w.get("ward_number"),
                "ward_name": bbmp_w.get("ward_name"),
            } if bbmp_w else None,
            "gba_zone": gba_z.get("zone") if gba_z else (gba_w.get("zone") if gba_w else None),
            "gba_corporation": (
                gba_c.get("corporation_name") if gba_c
                else (f"Bengaluru {gba_w['corporation']} City Corporation" if gba_w and gba_w.get("corporation") else None)
            ),
        }

    def search(self, query: str, limit: int = 20) -> List[Dict[str, Any]]:
        """Searches across GBA 369 Wards, Legacy BBMP Wards, Zones, Corporations, and Constituencies."""
        q = (query or "").strip().lower()
        results: List[Dict[str, Any]] = []
        seen = set()

        # Search GBA 369 Wards (highest spatial & administrative richness)
        for w in self.gba_wards:
            wname = (w.get("ward_name") or "").lower()
            wnum = str(w.get("ward_id") or "")
            zname = (w.get("zone_name") or "").lower()
            corp = (w.get("corporation") or "").lower()
            ac = (w.get("ac") or "").lower()
            ro = (w.get("ro_division") or "").lower()
            if not q or q in wname or q == wnum or f"ward {wnum}" == q or q in zname or q in corp or q in ac or q in ro:
                key = ("gba", wnum, wname)
                if key not in seen:
                    seen.add(key)
                    results.append({
                        "type": "GBA 369 Ward",
                        "ward_number": w.get("ward_id"),
                        "ward_name": w.get("ward_name"),
                        "ward_name_kn": w.get("ward_name_kn"),
                        "zone": f"{w.get('zone_name')} ({w.get('zone')})" if w.get("zone_name") else w.get("zone"),
                        "zone_name": w.get("zone_name"),
                        "corporation": f"Bengaluru {w.get('corporation')} City Corporation" if w.get("corporation") else "",
                        "assembly_constituency": w.get("assembly") or w.get("ac"),
                        "ro_division": w.get("ro_division"),
                        "aro_subdivision": w.get("aro_subdivision"),
                        "latitude": w["centroid_lat"],
                        "longitude": w["centroid_lng"],
                    })
                    if len(results) >= limit:
                        break
        return results


spatial_locator = BengaluruSpatialLocator()
