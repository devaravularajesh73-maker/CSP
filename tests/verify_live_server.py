"""
Live Server Smoke Verification.
Run while `python backend/run_backend.py` is listening on http://127.0.0.1:8000.
"""
import httpx

BASE = "http://127.0.0.1:8000"


def main():
    with httpx.Client(base_url=BASE, timeout=10.0) as client:
        for path in ["/", "/login.html", "/portal.html", "/api/public/summary", "/api/admin/wards", "/api/admin/departments"]:
            r = client.get(path)
            assert r.status_code == 200, f"{path} returned {r.status_code}"
            print(f"[PASS] GET {path} -> 200")

        # Citizen login
        r = client.post("/api/auth/login", json={"email": "citizen@bengaluru.in", "password": "citizen123"})
        assert r.status_code == 200, r.text
        h_cit = {"Authorization": f"Bearer {r.json()['access_token']}"}
        r = client.get("/api/complaints/summary", headers=h_cit)
        assert r.status_code == 200
        print(f"[PASS] Citizen summary -> {r.json()}")

        # AI classify
        r = client.post("/api/ai/classify", json={
            "title": "Garbage pile near park",
            "description": "Uncollected trash and overflowing dustbin for 3 days",
            "is_emergency": False,
        })
        assert r.status_code == 200
        print(f"[PASS] AI classify -> {r.json()['category']} ({r.json()['suggested_priority']})")

        # Admin login & dashboard
        r = client.post("/api/auth/login", json={"email": "admin@bbmp.gov.in", "password": "admin123"})
        assert r.status_code == 200, r.text
        h_adm = {"Authorization": f"Bearer {r.json()['access_token']}"}
        r = client.get("/api/admin/dashboard", headers=h_adm)
        assert r.status_code == 200
        print(f"[PASS] Admin dashboard -> {r.json()}")

        print("\n=== LIVE SERVER CHECKS PASSED ===")


if __name__ == "__main__":
    main()
