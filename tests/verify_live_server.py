"""
Live End-to-End Server Verification.
Tests full lifecycle against the running FastAPI instance on port 8000:
1. Citizen Login & Live AI Inference (English & Kannada)
2. Grievance Registration
3. Administrator Login & Smart Dispatch
4. Field Worker Execution (In Progress -> Resolved)
5. Citizen Verification & 5-Star Rating (Closed)
6. Public Transparency & Tracking Lookup
"""
import urllib.request
import json
import sys

BASE = 'http://127.0.0.1:8000'

def req(path, method='GET', data=None, token=None):
    url = f'{BASE}{path}'
    headers = {'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = f'Bearer {token}'
    encoded_data = json.dumps(data).encode('utf-8') if data else None
    request = urllib.request.Request(url, data=encoded_data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request) as response:
            return json.loads(response.read().decode('utf-8'))
    except urllib.error.HTTPError as e:
        error_body = e.read().decode('utf-8')
        print(f"HTTPError on {path}: {e.code} - {error_body}")
        raise

def main():
    print("==================================================")
    print("1. TEST CITIZEN LOGIN & LIVE AI INFERENCE")
    print("==================================================")
    citizen_auth = req('/api/auth/login', 'POST', {'email': 'citizen@bengaluru.in', 'password': 'citizen123'})
    cit_token = citizen_auth['access_token']
    print(f"✓ Citizen Logged in: {citizen_auth['user']['name']}")

    # Test English AI Classification
    ai_en = req('/api/ai/classify', 'POST', {
        'title': 'Dangerous deep crater pothole near metro station',
        'description': 'Major road collapse and deep pothole causing vehicle accidents on arterial road',
        'latitude': 12.9125,
        'longitude': 77.6442,
        'ward_id': 2
    })
    print(f"✓ English AI Classification: '{ai_en['category']}' ({ai_en['confidence']*100:.0f}% confidence)")
    print(f"  Priority: {ai_en['suggested_priority']} (SLA: {ai_en['sla_target_hours']}h)")
    print(f"  Suggested Dept: {ai_en['suggested_department_name']}")

    # Test Kannada AI Classification
    ai_kn = req('/api/ai/classify', 'POST', {
        'title': 'ಕಸದ ತೊಟ್ಟಿ ತುಂಬಿ ರಸ್ತೆಗೆ ಚೆಲ್ಲಾಪಿಲ್ಲಿಯಾಗಿದೆ',
        'description': 'ಕಸ ವಿಲೇವಾರಿ ಆಗಿಲ್ಲ ಮತ್ತು ದುರ್ನಾತ, ಸೊಳ್ಳೆಗಳ ಕಾಟ ಹೆಚ್ಚಾಗಿದೆ',
        'latitude': 12.9304,
        'longitude': 77.6784,
        'ward_id': 1
    })
    print(f"✓ Kannada AI Classification: '{ai_kn['category']}' ({ai_kn['confidence']*100:.0f}% confidence)")

    print("\n==================================================")
    print("2. TEST COMPLAINT CREATION")
    print("==================================================")
    new_complaint = req('/api/complaints', 'POST', {
        'title': 'Dangerous deep crater pothole near metro station',
        'description': 'Major road collapse and deep pothole causing vehicle accidents on arterial road',
        'category': ai_en['category'],
        'priority': ai_en['suggested_priority'],
        'ward_id': 2,
        'latitude': 12.9125,
        'longitude': 77.6442,
        'address': '80ft Road, Sector 1, HSR Layout',
        'landmark': 'Near Metro Pillar 245'
    }, token=cit_token)
    cmp_id = new_complaint['id']
    cmp_uid = new_complaint['complaint_uid']
    print(f"✓ Complaint Created: {cmp_uid} (ID: {cmp_id}, Status: {new_complaint['status']})")

    print("\n==================================================")
    print("3. TEST ADMIN TRIAGE & SMART DISPATCH")
    print("==================================================")
    admin_auth = req('/api/auth/login', 'POST', {'email': 'admin@bbmp.gov.in', 'password': 'admin123'})
    admin_token = admin_auth['access_token']
    print(f"✓ Administrator Logged in: {admin_auth['user']['name']}")

    assigned = req(f'/api/complaints/{cmp_id}/assign', 'PATCH', {
        'department_id': 2, # Road Infrastructure
        'worker_id': 4,     # Rajesh
        'remarks': 'Triaged by Chief Administrator. Allocated to Ward 174 emergency road repair crew.'
    }, token=admin_token)
    print(f"✓ Complaint Dispatched: Status is now '{assigned['status']}' assigned to {assigned.get('worker_name')}")

    print("\n==================================================")
    print("4. TEST FIELD WORKER EXECUTION")
    print("==================================================")
    worker_auth = req('/api/auth/login', 'POST', {'email': 'worker.rajesh@bbmp.gov.in', 'password': 'worker123'})
    worker_token = worker_auth['access_token']
    print(f"✓ Field Worker Logged in: {worker_auth['user']['name']}")

    in_progress = req(f'/api/complaints/{cmp_id}/status', 'PATCH', {
        'status': 'In Progress',
        'remarks': 'Asphalt patch crew and compactor deployed on-site.'
    }, token=worker_token)
    print(f"✓ Worker started repair: Status is now '{in_progress['status']}'")

    resolved = req(f'/api/complaints/{cmp_id}/status', 'PATCH', {
        'status': 'Resolved',
        'remarks': 'Crater filled, asphalt leveled and rolled, road opened for normal traffic.'
    }, token=worker_token)
    print(f"✓ Worker marked complete: Status is now '{resolved['status']}'")

    print("\n==================================================")
    print("5. TEST CITIZEN VERIFICATION & 5-STAR RATING")
    print("==================================================")
    rated = req(f'/api/complaints/{cmp_id}/feedback', 'POST', {
        'rating': 5,
        'comments': 'Superb resolution by BBMP road crew! Pothole completely repaired in less than 24 hours.',
        'reopen_requested': False
    }, token=cit_token)
    print(f"✓ Citizen verified & rated: Status is now '{rated['status']}'")

    print("\n==================================================")
    print("6. TEST PUBLIC TRACKER & TRANSPARENCY SCORECARD")
    print("==================================================")
    tracker = req(f'/api/public/track/{cmp_uid}')
    print(f"✓ Public Tracking lookup for {cmp_uid}:")
    print(f"  Title: {tracker['title']}")
    print(f"  Status: {tracker['status']}")
    print(f"  Department: {tracker['department_name']}")
    print(f"  Timeline Steps: {len(tracker.get('timeline', []))}")

    transparency = req('/api/public/transparency')
    print("✓ Public Transparency Metrics:")
    print(f"  Total Grievances: {transparency['total_complaints']}")
    print(f"  Resolved: {transparency['resolved_complaints']}")
    print(f"  Completion Rate: {transparency['resolution_rate_percent']}%")

    print("\n==================================================")
    print("ALL 6 LIFECYCLE WORKFLOWS VERIFIED LIVE & WORKING!")
    print("==================================================")

if __name__ == '__main__':
    main()

