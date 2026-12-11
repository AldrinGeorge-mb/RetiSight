"""End-to-end Track A platform smoke test using Python stdlib (urllib + json) only."""

import argparse
import json
import os
import sys
import time
from typing import Any
from urllib import error, parse, request


def http_json(
    base_url: str,
    method: str,
    path: str,
    body: dict[str, Any] | None = None,
    token: str | None = None,
) -> tuple[int, Any]:
    """Send an HTTP JSON request and return (status_code, parsed_json_or_text)."""
    url = f"{base_url.rstrip('/')}{path}"
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"

    req = request.Request(url=url, data=data, headers=headers, method=method)
    try:
        with request.urlopen(req, timeout=15) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, json.loads(raw) if raw else {}
    except error.HTTPError as exc:
        raw = exc.read().decode("utf-8")
        try:
            parsed = json.loads(raw) if raw else {}
        except json.JSONDecodeError:
            parsed = {"raw": raw}
        return exc.code, parsed


def main() -> int:
    parser = argparse.ArgumentParser(description="RetiSight Track A Platform Smoke Test")
    parser.add_argument(
        "--base-url",
        default=os.environ.get("API_BASE_URL", "http://127.0.0.1:8000/api"),
        help="Backend API base URL including /api prefix",
    )
    parser.add_argument(
        "--password",
        default=os.environ.get("SEED_DEFAULT_PASSWORD", "RetiSight@2026"),
        help="Password for seeded accounts",
    )
    parser.add_argument(
        "--expiry-wait-seconds",
        type=int,
        default=int(os.environ.get("EXPIRY_WAIT_SECONDS", "0")),
        help="Seconds to wait to verify real idle session expiry (e.g. 62 when SESSION_IDLE_MINUTES=1)",
    )
    args = parser.parse_args()
    base = args.base_url
    pw = args.password

    results: list[tuple[str, bool, str]] = []

    def record(name: str, passed: bool, detail: str) -> None:
        results.append((name, passed, detail))
        tag = "PASS" if passed else "FAIL"
        print(f"[{tag}] {name}: {detail}")

    # --- STAGE 1 & 2: AUTHENTICATION & ADMIN USER GOVERNANCE ---
    st, data = http_json(base, "GET", "/health")
    record("Health endpoint", st == 200 and data.get("api") == "ok" and data.get("database") == "ok", f"status={st}, body={data}")

    st, err_404 = http_json(base, "POST", "/auth/register", {"email": "x@y.com", "password": "Password123!"})
    record("No self-registration route (SRS error body)", st == 404 and err_404.get("error_code") == "HTTP_404", f"status={st}, body={err_404}")

    tokens: dict[str, str] = {}
    for label, email in [
        ("Healthcare Worker", "worker@retisight.org"),
        ("Ophthalmologist", "doctor@retisight.org"),
        ("Administrator", "admin@retisight.org"),
        ("Healthcare Worker (CHW)", "kiran.chw@retisight.org"),
    ]:
        st, data = http_json(base, "POST", "/auth/login", {"email": email, "password": pw})
        ok = st == 200 and bool(data.get("access_token")) and data.get("user", {}).get("email") == email
        if ok:
            tokens[email] = data["access_token"]
        record(f"Login ({label})", ok, f"status={st}, role={data.get('user', {}).get('role')}")

    st, data = http_json(base, "POST", "/auth/login", {"email": "worker@retisight.org", "password": "", "isDemoQuickLogin": True})
    record("Quick demo login (worker)", st == 200 and bool(data.get("access_token")), f"status={st}")

    st_bad, data_bad = http_json(base, "POST", "/auth/login", {"email": "worker@retisight.org", "password": "WrongPassword99"})
    st_unk, data_unk = http_json(base, "POST", "/auth/login", {"email": "nobody@retisight.org", "password": "WrongPassword99"})
    record(
        "Wrong password & unknown email -> 401 identical generic message",
        st_bad == 401 and st_unk == 401 and data_bad.get("error_code") == "AUTH_INVALID_CREDENTIALS" and data_bad.get("message") == data_unk.get("message"),
        f"wrong=({st_bad}, {data_bad}), unknown=({st_unk}, {data_unk})",
    )

    st, data = http_json(base, "GET", "/auth/me")
    record("Missing token -> 401", st == 401 and data.get("error_code") == "AUTH_TOKEN_INVALID", f"status={st}, body={data}")

    worker_token = tokens.get("worker@retisight.org", "")
    chw_token = tokens.get("kiran.chw@retisight.org", "")
    doctor_token = tokens.get("doctor@retisight.org", "")
    admin_token = tokens.get("admin@retisight.org", "")

    st, data = http_json(base, "GET", "/admin/users", token=worker_token)
    record("Worker calling /admin/users -> 403", st == 403 and data.get("error_code") == "AUTH_FORBIDDEN", f"status={st}")

    st, data = http_json(
        base,
        "POST",
        "/admin/users",
        {"name": "Short Pw", "email": "shortpw@retisight.org", "password": "short", "role": "Healthcare Worker", "facility": "Clinic"},
        token=admin_token,
    )
    record("Create user short password -> 422", st == 422 and data.get("error_code") == "VALIDATION_ERROR", f"status={st}")

    st, data = http_json(
        base,
        "POST",
        "/admin/users",
        {"name": "Dup", "email": "worker@retisight.org", "password": "ValidPassword@2026", "role": "Healthcare Worker", "facility": "Clinic"},
        token=admin_token,
    )
    record("Create user duplicate email -> 409", st == 409 and data.get("error_code") == "EMAIL_EXISTS", f"status={st}")

    test_email = f"smoke_{int(time.time())}@retisight.org"
    test_pw = "SmokeTest@2026"
    st, created_user = http_json(
        base,
        "POST",
        "/admin/users",
        {"name": "Smoke User", "email": test_email, "password": test_pw, "role": "Healthcare Worker", "facility": "Wardha"},
        token=admin_token,
    )
    created_uid = created_user.get("id", "")
    record("Admin creates new user", st == 200 and bool(created_uid), f"status={st}, id={created_uid}")

    st, edited_user = http_json(
        base,
        "PATCH",
        f"/admin/users/{created_uid}",
        {"name": "Smoke Specialist", "role": "Ophthalmologist", "facility": "Tele-Hub"},
        token=admin_token,
    )
    record("Admin edits user & role", st == 200 and edited_user.get("role") == "Ophthalmologist", f"status={st}, role={edited_user.get('role')}")

    for _ in range(5):
        http_json(base, "POST", "/auth/login", {"email": test_email, "password": "BadPassword123"})
    st_locked, data_locked = http_json(base, "POST", "/auth/login", {"email": test_email, "password": test_pw})
    record("Five bad logins -> account locked", st_locked == 423 and data_locked.get("error_code") == "ACCOUNT_LOCKED", f"status={st_locked}")

    deact_email = f"deact_{int(time.time())}@retisight.org"
    _, deact_user = http_json(
        base,
        "POST",
        "/admin/users",
        {"name": "Deact User", "email": deact_email, "password": test_pw, "role": "Healthcare Worker", "facility": "Wardha"},
        token=admin_token,
    )
    deact_id = deact_user.get("id", "")
    _, deact_login = http_json(base, "POST", "/auth/login", {"email": deact_email, "password": test_pw})
    deact_token = deact_login.get("access_token", "")
    st_before, _ = http_json(base, "GET", "/auth/me", token=deact_token)
    st_patch, _ = http_json(base, "PATCH", f"/admin/users/{deact_id}", {"active": False}, token=admin_token)
    st_after, _ = http_json(base, "GET", "/auth/me", token=deact_token)
    st_relogin, data_relogin = http_json(base, "POST", "/auth/login", {"email": deact_email, "password": test_pw})
    record(
        "Deactivated user's next request & login rejected",
        st_before == 200 and st_patch == 200 and st_after in (401, 403) and st_relogin == 403 and data_relogin.get("error_code") == "ACCOUNT_DEACTIVATED",
        f"before={st_before}, after={st_after}, relogin=({st_relogin}, {data_relogin.get('error_code')})",
    )
    http_json(base, "PATCH", f"/admin/users/{deact_id}", {"active": True}, token=admin_token)

    _, me_admin = http_json(base, "GET", "/auth/me", token=admin_token)
    admin_id = me_admin.get("user", {}).get("id", "")
    st_self, data_self = http_json(base, "PATCH", f"/admin/users/{admin_id}", {"active": False}, token=admin_token)
    record("Admin self-deactivate rejected", st_self == 400 and data_self.get("error_code") == "CANNOT_MODIFY_SELF", f"status={st_self}")

    _, tmp_login = http_json(base, "POST", "/auth/login", {"email": "doctor@retisight.org", "password": pw})
    tmp_token = tmp_login.get("access_token", "")
    st_out, _ = http_json(base, "POST", "/auth/logout", token=tmp_token)
    st_post_out, _ = http_json(base, "GET", "/auth/me", token=tmp_token)
    record("Logout invalidates token", st_out == 200 and st_post_out == 401, f"logout={st_out}, post={st_post_out}")

    # --- STAGE 4: PATIENTS & CONSENT ---
    st_doc_pt, _ = http_json(base, "GET", "/patients", token=doctor_token)
    record("Ophthalmologist calling /patients -> 403", st_doc_pt == 403, f"status={st_doc_pt}")

    st_pt_bad, data_pt_bad = http_json(
        base,
        "POST",
        "/patients",
        {"full_name": "X", "dob": "2099-01-01", "gender": "Invalid", "phone": "123"},
        token=worker_token,
    )
    record(
        "Patient validation -> 422 with field_errors",
        st_pt_bad == 422 and data_pt_bad.get("error_code") == "VALIDATION_ERROR" and bool(data_pt_bad.get("field_errors")),
        f"status={st_pt_bad}, fields={list((data_pt_bad.get('field_errors') or {}).keys())}",
    )

    unique_name = f"Kavita Smoke {int(time.time())}"
    st_pt_ok, pt_created = http_json(
        base,
        "POST",
        "/patients",
        {
            "full_name": unique_name,
            "dob": "1975-05-10",
            "gender": "Female",
            "phone": "+91 98230 12345",
            "address": "Wardha",
            "medical_history": "Type 2 DM",
        },
        token=worker_token,
    )
    pt_id = pt_created.get("id", "")
    id_has_no_name = pt_id.startswith("RS-PT-") and "kavita" not in pt_id.lower() and "smoke" not in pt_id.lower()
    record(
        "Register patient generates RS-PT-XXXXXX & derives age",
        st_pt_ok == 200 and id_has_no_name and isinstance(pt_created.get("age"), int),
        f"status={st_pt_ok}, id={pt_id}, age={pt_created.get('age')}",
    )

    st_pt_search, pt_list = http_json(base, "GET", f"/patients?search={parse.quote(pt_id)}", token=worker_token)
    record(
        "Search patient by RS-PT ID",
        st_pt_search == 200 and isinstance(pt_list, list) and any(p.get("id") == pt_id for p in pt_list),
        f"status={st_pt_search}, matches={len(pt_list) if isinstance(pt_list, list) else 0}",
    )

    st_pt_get, _ = http_json(base, "GET", f"/patients/{pt_id}", token=worker_token)
    st_pt_edit, pt_updated = http_json(
        base,
        "PUT",
        f"/patients/{pt_id}",
        {
            "full_name": unique_name,
            "dob": "1975-05-10",
            "gender": "Female",
            "phone": "+91 98230 99999",
            "address": "Sevagram",
            "medical_history": "Type 2 DM, HTN",
        },
        token=worker_token,
    )
    record(
        "Get & update patient",
        st_pt_get == 200 and st_pt_edit == 200 and pt_updated.get("phone") == "+91 98230 99999",
        f"get={st_pt_get}, edit={st_pt_edit}",
    )

    st_chw_other, _ = http_json(base, "GET", f"/patients/{pt_id}", token=chw_token)
    st_admin_all, admin_pts = http_json(base, "GET", "/patients", token=admin_token)
    record(
        "Patient role scoping (CHW blocked on Priya's patient, Admin sees all)",
        st_chw_other == 403 and st_admin_all == 200 and any(p.get("id") == pt_id for p in admin_pts),
        f"chw_other={st_chw_other}, admin_all={st_admin_all}",
    )

    # --- STAGE 5: SCREENING HISTORY, REVIEW QUEUE, OVERRIDES ---
    st_wh, worker_hist = http_json(base, "GET", "/screenings", token=worker_token)
    st_dh, doc_hist = http_json(base, "GET", "/screenings", token=doctor_token)
    worker_sees_kiran = any(s.get("id") == "SCR-83855" for s in worker_hist) if isinstance(worker_hist, list) else True
    doc_sees_kiran = any(s.get("id") == "SCR-83855" for s in doc_hist) if isinstance(doc_hist, list) else False
    record(
        "History role scoping (Worker sees own only, Doctor sees all)",
        st_wh == 200 and st_dh == 200 and not worker_sees_kiran and doc_sees_kiran,
        f"worker_count={len(worker_hist) if isinstance(worker_hist, list) else 0}, doc_count={len(doc_hist) if isinstance(doc_hist, list) else 0}",
    )

    st_wq, _ = http_json(base, "GET", "/screenings?queueOnly=true", token=worker_token)
    st_dq, doc_queue = http_json(base, "GET", "/screenings?queueOnly=true&reviewStatus=ALL", token=doctor_token)
    rejected_in_queue = any(s.get("id") == "SCR-83920" for s in doc_queue) if isinstance(doc_queue, list) else True
    st_rej, rej_detail = http_json(base, "GET", "/screenings/SCR-83920", token=worker_token)
    record(
        "Queue blocks worker, excludes Not Assessable, rejected never Low risk",
        st_wq == 403 and st_dq == 200 and not rejected_in_queue and st_rej == 200 and rej_detail.get("triage", {}).get("effective_tier") == "Not Assessable",
        f"worker_q={st_wq}, doc_q={st_dq}, rejected_tier={rej_detail.get('triage', {}).get('effective_tier')}",
    )

    st_rep_404, rep_404 = http_json(base, "GET", "/screenings/SCR-84012/report", token=doctor_token)
    st_rep_aud, _ = http_json(base, "POST", "/screenings/SCR-84012/report-audit", {"filename": "RetiSight_Report_RS-PT-104821_OD.pdf"}, token=doctor_token)
    record("Report 404 when ungenerated & report-audit logged", st_rep_404 == 404 and rep_404.get("error_code") == "REPORT_NOT_FOUND" and st_rep_aud == 200, f"report={st_rep_404}, audit={st_rep_aud}")

    st_adm_rev, _ = http_json(
        base,
        "POST",
        "/screenings/SCR-84011/review",
        {"clinical_notes": "Admin attempt", "override_tier": "High", "close_case": False},
        token=admin_token,
    )
    record("Administrator write attempt on review -> 403", st_adm_rev == 403, f"status={st_adm_rev}")

    _, cur_scr = http_json(base, "GET", "/screenings/SCR-84011", token=doctor_token)
    cur_tier = cur_scr.get("triage", {}).get("effective_tier", "Moderate")
    target_tier = "High" if cur_tier != "High" else "Low"
    st_rev_ok, rev_updated = http_json(
        base,
        "POST",
        "/screenings/SCR-84011/review",
        {
            "clinical_notes": "Smoke specialist review note",
            "override_tier": target_tier,
            "override_reason": "Smoke test clinical override verification",
            "final_referral_decision": "Refer Retina Clinic",
            "close_case": True,
        },
        token=doctor_token,
    )
    ov_details = rev_updated.get("triage", {}).get("override_details") or {}
    record(
        "Ophthalmologist saves review, overrides triage, and closes case",
        st_rev_ok == 200
        and rev_updated.get("triage", {}).get("overridden") is True
        and ov_details.get("original_status") == "Moderate Risk - Monitor"
        and rev_updated.get("review", {}).get("status") == "Closed",
        f"status={st_rev_ok}, overridden={rev_updated.get('triage', {}).get('overridden')}, review_status={rev_updated.get('review', {}).get('status')}",
    )

    # --- STAGE 6: ADMIN STATS, SETTINGS, MONITORING, AUDIT ---
    st_w_stat, _ = http_json(base, "GET", "/admin/stats", token=worker_token)
    st_d_set, _ = http_json(base, "GET", "/admin/settings", token=doctor_token)
    st_w_hlth, _ = http_json(base, "GET", "/admin/health", token=worker_token)
    record("Non-admin blocked on stats/settings/health -> 403", st_w_stat == 403 and st_d_set == 403 and st_w_hlth == 403, f"stats={st_w_stat}, settings={st_d_set}, health={st_w_hlth}")

    st_stats, stats_body = http_json(base, "GET", "/admin/stats", token=admin_token)
    record("Admin stats computed from screenings", st_stats == 200 and stats_body.get("totalScreenings", 0) >= 11 and stats_body.get("totalPatients", 0) >= 6, f"status={st_stats}, stats={stats_body}")

    st_set_get, cur_settings = http_json(base, "GET", "/admin/settings", token=admin_token)
    st_set_bad, _ = http_json(base, "PUT", "/admin/settings", {"iqaThreshold": 150}, token=admin_token)
    new_iqa = 68 if cur_settings.get("iqaThreshold") != 68 else 65
    st_set_put, updated_settings = http_json(base, "PUT", "/admin/settings", {"iqaThreshold": new_iqa}, token=admin_token)
    record("Admin settings GET/PUT validation and persistence", st_set_get == 200 and st_set_bad == 422 and st_set_put == 200 and updated_settings.get("iqaThreshold") == new_iqa, f"get={st_set_get}, bad={st_set_bad}, put={st_set_put}")

    st_hlth, hlth_body = http_json(base, "GET", "/admin/health", token=admin_token)
    svc_map = {s["id"]: s for s in hlth_body.get("services", [])} if isinstance(hlth_body, dict) else {}
    record(
        "System monitoring reports DB Healthy and missing models unavailable",
        st_hlth == 200
        and svc_map.get("mongodb", {}).get("status") == "Healthy"
        and svc_map.get("unet_iqa", {}).get("status") == "unavailable"
        and svc_map.get("effnet_cnn", {}).get("status") == "unavailable",
        f"status={st_hlth}, services={ {k: v.get('status') for k, v in svc_map.items()} }",
    )

    # --- STAGE 2: IDLE SESSION EXPIRY ---
    if args.expiry_wait_seconds > 0:
        _, exp_login = http_json(base, "POST", "/auth/login", {"email": "worker@retisight.org", "password": pw})
        exp_token = exp_login.get("access_token", "")
        print(f"Waiting {args.expiry_wait_seconds}s for idle session expiry...")
        time.sleep(args.expiry_wait_seconds)
        st_exp, data_exp = http_json(base, "GET", "/auth/me", token=exp_token)
        record("Expired session -> 401", st_exp == 401 and data_exp.get("error_code") in ("AUTH_TOKEN_EXPIRED", "AUTH_TOKEN_INVALID"), f"status={st_exp}, body={data_exp}")
    else:
        record("Expired session -> 401 (skipped without --expiry-wait-seconds)", False, "Re-run with --expiry-wait-seconds 62 against SESSION_IDLE_MINUTES=1")

    # Refresh admin token after wait, then verify audit log events & immutability
    if args.expiry_wait_seconds > 0:
        _, fresh_admin = http_json(base, "POST", "/auth/login", {"email": "admin@retisight.org", "password": pw})
        admin_token = fresh_admin.get("access_token", admin_token)

    st_aud, logs = http_json(base, "GET", "/admin/audit-logs?limit=250", token=admin_token)
    actions_seen = {entry.get("action") for entry in logs} if isinstance(logs, list) else set()
    expected_actions = {
        "AUTH_LOGIN",
        "AUTH_LOGIN_FAILED",
        "AUTH_ACCOUNT_LOCKED",
        "AUTH_LOGIN_BLOCKED",
        "AUTH_LOGOUT",
        "AUTH_TOKEN_INVALID",
        "RBAC_FORBIDDEN",
        "ACCOUNT_CREATED",
        "ACCOUNT_EDITED",
        "ROLE_CHANGED",
        "ACCOUNT_DEACTIVATED",
        "ACCOUNT_ACTIVATED",
        "PATIENT_CREATED",
        "PATIENT_VIEWED",
        "PATIENT_UPDATED",
        "SCREENING_VIEWED",
        "REPORT_DOWNLOAD_MISSING",
        "REPORT_DOWNLOADED",
        "TRIAGE_OVERRIDE",
        "CASE_CLOSED",
        "SETTINGS_UPDATED",
    }
    missing_actions = sorted(expected_actions - actions_seen)

    sample_id = logs[0]["id"] if isinstance(logs, list) and logs else "AUD-NONE"
    st_put, _ = http_json(base, "PUT", f"/admin/audit-logs/{parse.quote(sample_id)}", {"details": "tamper"}, token=admin_token)
    st_del, _ = http_json(base, "DELETE", f"/admin/audit-logs/{parse.quote(sample_id)}", token=admin_token)
    record(
        "Audit entries exist for all stages and cannot be edited/deleted",
        st_aud == 200 and not missing_actions and st_put in (404, 405) and st_del in (404, 405),
        f"missing={missing_actions}, put={st_put}, delete={st_del}, total_logs={len(logs) if isinstance(logs, list) else 0}",
    )

    passed_count = sum(1 for _, ok, _ in results if ok)
    total_count = len(results)
    print(f"\nSummary: {passed_count}/{total_count} checks passed.")
    return 0 if passed_count == total_count else 1


if __name__ == "__main__":
    sys.exit(main())
