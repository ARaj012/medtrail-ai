"""Builds the MedTrail Postman collection and environments (Member 2, integration lead).
Run from backend/postman:  python build_collection.py
Writes medtrail.postman_collection.json, medtrail-local.postman_environment.json,
medtrail-online.postman_environment.json. Environments hold PLACEHOLDERS only, never keys.
"""
import json

USER_HEADERS = [
    {"key": "apikey", "value": "{{anon_key}}"},
    {"key": "Authorization", "value": "Bearer {{access_token}}"},
    {"key": "Content-Type", "value": "application/json"},
]
SERVICE_HEADERS = [
    {"key": "X-Service-Key", "value": "{{service_key}}"},
    {"key": "Content-Type", "value": "application/json"},
]


def tests(*lines):
    return [{"listen": "test", "script": {"type": "text/javascript", "exec": list(lines)}}]


def request(name, method, url, body=None, headers=USER_HEADERS, events=None, description="", raw_body=None):
    req = {"method": method, "header": headers, "url": url, "description": description}
    if body is not None:
        req["body"] = {"mode": "raw", "raw": raw_body or json.dumps(body, indent=2),
                       "options": {"raw": {"language": "json"}}}
    item = {"name": name, "request": req}
    if events:
        item["event"] = events
    return item


def fn(name):
    return "{{supabase_url}}/functions/v1/" + name


status = lambda code: f"pm.test('HTTP {code}', () => pm.response.to.have.status({code}));"

auth = {"name": "1. Login (email OTP)", "item": [
    request("Request login code", "POST", "{{supabase_url}}/auth/v1/otp",
            {"email": "{{email}}", "create_user": True},
            headers=[{"key": "apikey", "value": "{{anon_key}}"}, {"key": "Content-Type", "value": "application/json"}],
            events=[{"listen": "prerequest", "script": {"type": "text/javascript", "exec": [
                "// Local runs make a fresh synthetic address; online, put YOUR email in the 'email' variable.",
                "if (!pm.environment.get('email') || pm.environment.get('email').startsWith('syn-')) {",
                "  pm.environment.set('email', `syn-postman-${Date.now()}@example.test`);",
                "}"]}}] + tests(status(200)),
            description="Sends a 6-digit code to {{email}}. Website: supabase.auth.signInWithOtp({ email }). "
                        "For a doctor add \"data\": {\"role\": \"doctor\", \"registration_number\": \"...\"}."),
    request("LOCAL ONLY: read the code from Mailpit", "GET",
            "{{mailpit_url}}/api/v1/search?query=to:\"{{email}}\"", headers=[],
            events=tests(
                "const list = pm.response.json();",
                "pm.test('an email arrived', () => pm.expect(list.messages.length).to.be.above(0));",
                "pm.sendRequest(pm.environment.get('mailpit_url') + '/api/v1/message/' + list.messages[0].ID, (err, res) => {",
                "  const code = (res.json().HTML.match(/>\\s*(\\d{6})\\s*</) || [])[1];",
                "  pm.test('6-digit code found', () => pm.expect(code).to.match(/^\\d{6}$/));",
                "  pm.environment.set('otp_code', code);",
                "});"),
            description="Local only. Online, read the code in your inbox and put it in the 'otp_code' variable."),
    request("Verify code -> session", "POST", "{{supabase_url}}/auth/v1/verify",
            {"type": "email", "email": "{{email}}", "token": "{{otp_code}}"},
            headers=[{"key": "apikey", "value": "{{anon_key}}"}, {"key": "Content-Type", "value": "application/json"}],
            events=tests(status(200),
                         "const s = pm.response.json();",
                         "pm.environment.set('access_token', s.access_token);",
                         "pm.environment.set('user_id', s.user.id);"),
            description="Website: supabase.auth.verifyOtp({ email, token, type: 'email' }). Saves access_token."),
]}

upload = {"name": "2. Upload pipeline", "item": [
    request("create-upload", "POST", fn("create-upload"),
            {"content_type": "application/pdf", "facility": "City Diagnostics"},
            events=tests(status(200), "const b = pm.response.json();",
                         "['report_id','file_path','upload_token'].forEach(k => pm.environment.set(k, b[k]));")),
    {"name": "Upload the file (signed upload)", "request": {
        "method": "PUT",
        "header": [{"key": "apikey", "value": "{{anon_key}}"}, {"key": "Content-Type", "value": "application/pdf"}],
        "url": "{{supabase_url}}/storage/v1/object/upload/sign/reports/{{file_path}}?token={{upload_token}}",
        "body": {"mode": "file", "file": {"src": "sample-synthetic-report.pdf"}},
        "description": "Website: supabase.storage.from('reports').uploadToSignedUrl(file_path, upload_token, file). "
                       "In Postman, pick sample-synthetic-report.pdf if the file is not found."},
     "event": tests(status(200))},
    request("process-report (OCR)", "POST", fn("process-report"), {"report_id": "{{report_id}}"},
            events=tests(status(200), "const b = pm.response.json();",
                         "pm.test('values extracted', () => pm.expect(b.test_results.length).to.be.above(0));",
                         "pm.environment.set('extracted_results', JSON.stringify(b.test_results));"),
            description="Rows with needs_review=true must be highlighted on the confirm screen."),
    request("confirm-values", "POST", fn("confirm-values"), body={},
            raw_body='{\n  "report_id": "{{report_id}}",\n  "test_results": {{extracted_results}}\n}',
            events=tests(status(200), "pm.test('saved', () => pm.expect(pm.response.json().status).to.eql('confirmed'));"),
            description="Sends the (possibly corrected) values; report_id/patient_id per row are ignored."),
    request("get-report-file (5-minute link)", "POST", fn("get-report-file"), {"report_id": "{{report_id}}"},
            events=tests(status(200), "pm.test('expires in 300 s', () => pm.expect(pm.response.json().expires_in).to.eql(300));")),
]}

analysis = {"name": "3. Analysis and summaries", "item": [
    request("update-profile", "POST", fn("update-profile"),
            {"age": 51, "sex": "male", "height_cm": 173.1, "weight_kg": 101.4, "systolic_bp": 145, "diastolic_bp": 101,
             "bp_date": "2026-10-20"},
            events=tests(status(200), "pm.test('saved', () => pm.expect(pm.response.json().profile.age).to.eql(51));"),
            description="Send {} to only read the profile. null clears a field."),
    request("add-visit-record", "POST", fn("add-visit-record"),
            {"report_date": "2026-10-20", "facility": "City Clinic", "description": "Follow-up visit",
             "conditions": [{"name": "Type 2 diabetes", "onset_date": "2020-05-01", "end_date": None, "status": "active"}],
             "medications": [{"name": "Metformin 500 mg", "start_date": "2020-05-01", "stop_date": None, "status": "ongoing"}],
             "allergies": [], "bp_readings": [{"systolic": 138, "diastolic": 88, "date": "2026-10-20"}]},
            events=tests(status(200))),
    request("check-duplicates", "POST", fn("check-duplicates"), {"planned_tests": ["HbA1c", "Serum Creatinine"]},
            events=tests(status(200),
                         "pm.test('doctor decides', () => pm.expect(pm.response.json().note).to.eql('The doctor decides whether to reuse a result.'));"),
            description="Doctors also send patient_id; they need the patient's consent (Member 3)."),
    request("analyze-record (fast)", "POST", fn("analyze-record"), {"language": "en"},
            events=tests(status(200), "pm.environment.set('summary_id', pm.response.json().summary_id);")),
    request("summarize-record (Gemini, up to ~2 min)", "POST", fn("summarize-record"), body={},
            raw_body='{\n  "summary_id": {{summary_id}}\n}',
            events=tests(status(200), "pm.test('done', () => pm.expect(pm.response.json().summary_status).to.eql('done'));")),
    request("get-records (dashboard)", "POST", fn("get-records"), {},
            events=tests(status(200), "pm.test('has the summary', () => pm.expect(pm.response.json().latest_summary.summary_status).to.eql('done'));"),
            description="Doctors send {\"patient_id\": \"...\"} and need consent (Member 3)."),
]}

locked = {"name": "4. Locked doors (must fail)", "item": [
    request("No login -> 401", "POST", fn("create-upload"), {"content_type": "application/pdf"},
            headers=[{"key": "apikey", "value": "{{anon_key}}"}, {"key": "Content-Type", "value": "application/json"}],
            events=tests(status(401))),
    request("Direct table read -> empty (RLS)", "GET", "{{supabase_url}}/rest/v1/test_results?select=*", headers=USER_HEADERS[:2],
            events=tests(status(200), "pm.test('RLS returns nothing', () => pm.expect(pm.response.json()).to.eql([]));")),
    request("ML without service key -> 401", "POST", "{{ml_url}}/ml/trends", {"test_results": []},
            headers=[{"key": "Content-Type", "value": "application/json"}], events=tests(status(401)),
            description="Only meaningful when the ML service has MEDTRAIL_SERVICE_KEY set (always online)."),
]}

services = {"name": "5. Python services (backend only, need service_key)", "item": [
    request("OCR health", "GET", "{{ocr_url}}/health", headers=[], events=tests(status(200))),
    request("ML health", "GET", "{{ml_url}}/health", headers=[], events=tests(status(200))),
    request("OCR /duplicates/check", "POST", "{{ocr_url}}/duplicates/check",
            {"planned_tests": ["HbA1c"], "check_date": "2026-11-30", "test_results": [
                {"report_id": "R101", "patient_id": "P001", "test_name": "HbA1c", "value": 6.8, "unit": "%",
                 "ref_low": 4.0, "ref_high": 5.6, "test_date": "2026-11-09", "lab_name": "City Diagnostics"}]},
            headers=SERVICE_HEADERS, events=tests(status(200))),
    request("ML /ml/trends", "POST", "{{ml_url}}/ml/trends", {"test_results": [
        {"report_id": "R1", "test_name": "HbA1c", "value": 6.5, "unit": "%", "ref_low": 4.0, "ref_high": 5.6, "test_date": "2026-03-01"},
        {"report_id": "R2", "test_name": "HbA1c", "value": 6.8, "unit": "%", "ref_low": 4.0, "ref_high": 5.6, "test_date": "2026-11-09"}]},
            headers=SERVICE_HEADERS, events=tests(status(200))),
]}

collection = {
    "info": {"name": "MedTrail API", "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
             "description": "MedTrail backend (Supabase Edge Functions) and Python services. Synthetic data only. "
                            "Run folders 1 -> 4 in order; each request saves what the next one needs. "
                            "See README.md in this folder."},
    "item": [auth, upload, analysis, locked, services],
}

common = [("anon_key", "<publishable/anon key from Supabase: Project Settings -> API Keys>", "default"),
          ("service_key", "<only for folder 5; never share>", "secret"),
          ("email", "", "default"), ("otp_code", "", "default"), ("access_token", "", "secret")]
envs = {
    "medtrail-local": [("supabase_url", "http://127.0.0.1:54321"), ("mailpit_url", "http://127.0.0.1:54324"),
                       ("ocr_url", "http://127.0.0.1:8001"), ("ml_url", "http://127.0.0.1:8000")],
    "medtrail-online": [("supabase_url", "https://kmotcjgskbwdovseyzcz.supabase.co"), ("mailpit_url", ""),
                        ("ocr_url", "https://medtrail-ocr.onrender.com"), ("ml_url", "https://medtrail-ml.onrender.com")],
}

with open("medtrail.postman_collection.json", "w", encoding="utf-8") as f:
    json.dump(collection, f, indent=2)
for name, values in envs.items():
    env = {"name": name, "values": [{"key": k, "value": v, "type": "default", "enabled": True} for k, v in values]
           + [{"key": k, "value": v, "type": t, "enabled": True} for k, v, t in common],
           "_postman_variable_scope": "environment"}
    with open(f"{name}.postman_environment.json", "w", encoding="utf-8") as f:
        json.dump(env, f, indent=2)
print("written: collection + 2 environments")
