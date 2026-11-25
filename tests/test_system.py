"""
End-to-End System Test Suite.
Validates database seeding, authentication, AI classification (EN & KN),
complaint lifecycle, and public transparency endpoints.
"""
import os
import sys

# Add project root to sys.path
root_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if root_dir not in sys.path:
    sys.path.insert(0, root_dir)

from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.database import init_db, fetch_one
from backend.app.ml.classifier_service import predict_category, assess_priority

client = TestClient(app)

def test_system():
    print("==================================================")
    print("Running Agentic AI Civic System Test Suite")
    print("==================================================")

    # 1. Initialize & verify database
    init_db()
    c_count = fetch_one("SELECT COUNT(*) as cnt FROM complaints;")["cnt"]
    assert c_count >= 6, f"Expected at least 6 seed complaints, found {c_count}"
    print(f"✓ Database Initialized & Seeded successfully ({c_count} complaints).")

    # 2. Test Bilingual AI Classifier
    res_en = predict_category("Overflowing garbage bin and plastic waste piled up on footpath")
    assert res_en["category"] == "Garbage Accumulation", f"Unexpected EN category: {res_en}"
    print(f"✓ English AI Classification: '{res_en['category']}' (Confidence: {res_en['confidence']*100:.1f}%)")

    res_kn = predict_category("ರಸ್ತೆಯಲ್ಲಿ ದೊಡ್ಡ ಗುಂಡಿ ಬಿದ್ದಿದೆ, ವಾಹನ ಸವಾರರು ಬೀಳುತ್ತಿದ್ದಾರೆ")
    assert res_kn["category"] == "Potholes & Road Damage", f"Unexpected KN category: {res_kn}"
    print(f"✓ Kannada AI Classification: '{res_kn['category']}' (Confidence: {res_kn['confidence']*100:.1f}%)")

    # 3. Test Priority Assessment
    prio_res = assess_priority("Live snapped electrical wire touching ground near school gate", "Broken Streetlights & Electrical")
    assert prio_res["priority"] in ["Urgent", "High"], f"Expected Urgent/High, got {prio_res}"
    print(f"✓ Priority Assessment: '{prio_res['priority']}' (SLA Target: {prio_res['sla_target_hours']}h)")

    # 4. Test Authentication
    login_resp = client.post("/api/auth/login", json={"email": "admin@bbmp.gov.in", "password": "admin123"})
    assert login_resp.status_code == 200, f"Login failed: {login_resp.text}"
    admin_token = login_resp.json()["access_token"]
    print("✓ Administrator Login & JWT Issuance verified.")

    login_cit = client.post("/api/auth/login", json={"email": "citizen@bengaluru.in", "password": "citizen123"})
    assert login_cit.status_code == 200
    cit_token = login_cit.json()["access_token"]
    print("✓ Citizen Login verified.")

    # 5. Test Complaint Creation with AI
    headers_cit = {"Authorization": f"Bearer {cit_token}"}
    create_payload = {
        "title": "Severe drainage blockage near hospital gate",
        "description": "ಕೊಳಚೆ ನೀರು ರಸ್ತೆಯ ಮೇಲೆ ಹರಿಯುತ್ತಿದೆ, ವಾಸನೆ ಹೆಚ್ಚಾಗಿದೆ",
        "category": "Blocked Drainage & Sewage",
        "priority": "High",
        "ward_id": 1,
        "latitude": 12.9304,
        "longitude": 77.6784,
        "address": "Bellandur Main Road",
        "landmark": "Near Sakra World Hospital"
    }
    create_resp = client.post("/api/complaints", json=create_payload, headers=headers_cit)
    assert create_resp.status_code == 200, f"Complaint creation failed: {create_resp.text}"
    new_cmp = create_resp.json()
    new_id = new_cmp["id"]
    print(f"✓ Complaint Created: UID {new_cmp['complaint_uid']} - Status: {new_cmp['status']}")

    # 6. Test Admin Assignment
    headers_admin = {"Authorization": f"Bearer {admin_token}"}
    assign_resp = client.patch(f"/api/complaints/{new_id}/assign", json={
        "department_id": 4, # BWSSB
        "worker_id": 4,     # Rajesh
        "remarks": "Dispatched emergency drain clearance truck."
    }, headers=headers_admin)
    assert assign_resp.status_code == 200
    assigned_cmp = assign_resp.json()
    assert assigned_cmp["status"] == "Assigned"
    print(f"✓ Complaint Assigned to Dept & Field Specialist: Status: {assigned_cmp['status']}")

    # 7. Test Field Worker Status Transition to In Progress & Resolved
    login_worker = client.post("/api/auth/login", json={"email": "worker.rajesh@bbmp.gov.in", "password": "worker123"})
    assert login_worker.status_code == 200
    worker_token = login_worker.json()["access_token"]
    headers_worker = {"Authorization": f"Bearer {worker_token}"}

    progress_resp = client.patch(f"/api/complaints/{new_id}/status", json={"status": "In Progress", "remarks": "De-silting machine on-site."}, headers=headers_worker)
    assert progress_resp.status_code == 200

    resolved_resp = client.patch(f"/api/complaints/{new_id}/status", json={"status": "Resolved", "remarks": "Drain blockage cleared."}, headers=headers_worker)
    assert resolved_resp.status_code == 200
    assert resolved_resp.json()["status"] == "Resolved"
    print(f"✓ Field Worker completed task: Status '{resolved_resp.json()['status']}'")

    # 8. Test Citizen Feedback & Rating
    feedback_resp = client.post(f"/api/complaints/{new_id}/feedback", json={
        "rating": 5,
        "comments": "Problem solved within hours! Cleaned road.",
        "reopen_requested": False
    }, headers=headers_cit)
    assert feedback_resp.status_code == 200
    assert feedback_resp.json()["status"] == "Closed"
    print(f"✓ Citizen verified resolution with 5-star rating: Complaint '{feedback_resp.json()['status']}'")

    # 9. Test Public Endpoints
    trans_resp = client.get("/api/public/transparency")
    assert trans_resp.status_code == 200
    print(f"✓ Public Transparency Scorecard: {trans_resp.json()['total_complaints']} total, {trans_resp.json()['resolved_complaints']} resolved.")

    hotspot_resp = client.get("/api/public/hotspots")
    assert hotspot_resp.status_code == 200
    print(f"✓ Hotspots API returned {len(hotspot_resp.json())} active map points.")

    track_resp = client.get(f"/api/public/track/{new_cmp['complaint_uid']}")
    assert track_resp.status_code == 200
    print(f"✓ Public Tracking lookup successful for {new_cmp['complaint_uid']}.")

    print("==================================================")
    print("ALL TESTS PASSED WITH 100% SUCCESS!")
    print("==================================================")

if __name__ == "__main__":
    test_system()

