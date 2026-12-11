# RetiSight Complete Platform Frontend Contract (Track A)

Generated from read-only inspection of all files in `e:\RetiSight\src\`.

## 0. Current Data Source & Read-Only Findings

1. **Mock mode hardcoded on**:
   - `src/services/api.js:5`: `export const USE_MOCK_API = true;` (not read from `import.meta.env`).
   - `src/services/api.js:30-145`: Every API method short-circuits to `mockBackend` (`localStorage` key `'retisight_mock_db_v1'` in `src/services/mockBackend.js:5`) before calling `httpClient`.
   - `src/services/api.js:146-148`: `resetDemoDatabase()` unconditionally calls `mockBackend.resetDemoDatabase()` with no `httpClient` path.
2. **Base URL & Environment**:
   - `src/services/api.js:8-14`: `httpClient = axios.create({ baseURL: import.meta.env.VITE_API_BASE_URL || 'https://api.retisight.local/v1', timeout: 30000, headers: { 'Content-Type': 'application/json' } })`.
   - No `.env` or `.env.local` exists in the repository root.
3. **No Axios 401 Response Interceptor**:
   - `src/services/api.js:16-22` registers a request interceptor only.
   - `src/context/AuthContext.jsx:43-60` clears `'retisight_access_token'` and sets `user = null` on `getMe()` error at initial mount; mid-session `401` responses are not globally intercepted to force immediate logout without a reload.
4. **Existing Backend / Auth Provider**:
   - None existed in the original repo; `src/services/mockBackend.js` simulates FastAPI + MongoDB in browser `localStorage`.

---

## 1. Token Storage, Header Format & Role Strings

- **Token storage**: `localStorage`, key `'retisight_access_token'` (`src/services/api.js:6,17,25`, `src/context/AuthContext.jsx:44,55,68,87`).
- **Header format**: `Authorization: Bearer <token>` (`src/services/api.js:18-20`).
- **Exact role strings** (`src/services/mockBackend.js:7-11`):
  - `'Healthcare Worker'` (`ROLES.WORKER`)
  - `'Ophthalmologist'` (`ROLES.OPHTHALMOLOGIST`)
  - `'Administrator'` (`ROLES.ADMIN`)
- **Route & Navigation Guards** (`src/context/AuthContext.jsx:8-22`, `src/components/Layout.jsx:20-51`):
  - `patients`: `['Healthcare Worker', 'Administrator']` (default for `'Healthcare Worker'`)
  - `screening`: `['Healthcare Worker']`
  - `results`: `['Healthcare Worker', 'Ophthalmologist', 'Administrator']`
  - `queue`: `['Ophthalmologist', 'Administrator']` (default for `'Ophthalmologist'`)
  - `history`: `['Healthcare Worker', 'Ophthalmologist', 'Administrator']`
  - `admin`: `['Administrator']` (default for `'Administrator'`)

---

## 2. Authentication & Session Timer

- **`POST /auth/login`** (`src/services/api.js:32`, `src/pages/LoginPage.jsx:60,75`):
  - Manual login body: `{ email, password, isDemoQuickLogin: false }`
  - Quick Demo Login buttons (`worker@retisight.org`, `doctor@retisight.org`, `admin@retisight.org` in `LoginPage.jsx:17-45,75`): `{ email: demoEmail, password: '', isDemoQuickLogin: true }`
  - Reset Demo Data (`LoginPage.jsx:86-90`, `api.js:146-148`): client-only `mockBackend.resetDemoDatabase()`.
  - Visible demo password (`LoginPage.jsx:252`): `RetiSight@2026` (seeded on all 4 accounts in `mockBackend.js:107-152`, including `kiran.chw@retisight.org` / `Primary Health Center - Hingna`).
  - Response (`200`, `AuthContext.jsx:67-70`, `mockBackend.js:1177-1185`): `{ access_token, token_type: 'bearer', user: <User>, session_timeout_minutes }`.
  - Error shape (`LoginPage.jsx:62-64`, `mockBackend.js:53-64`): `err.response.status` + `err.response.data: { error_code, message }` (`401 INVALID_CREDENTIALS`, `403 ACCOUNT_DEACTIVATED`).
- **`POST /auth/logout`** (`src/services/api.js:38`, `src/context/AuthContext.jsx:83`): no body -> `200 { message: 'Logged out' }`.
- **`GET /auth/me`** (`src/services/api.js:44`, `src/context/AuthContext.jsx:51,73`): returns `{ user: <User>, settings: <Settings> }`.
- **Sidebar Session Timer** (`src/components/Layout.jsx:153-161`, `src/context/AuthContext.jsx:33,108-144`): reads `settings.sessionTimeoutMinutes` (default `15`), updated from `getMe()` (`AuthContext.jsx:53,74`) and `getSettings()` (`AuthContext.jsx:94-95`, `AdminPage.jsx:65-66`).

---

## 3. Admin Console Endpoints (`src/pages/AdminPage.jsx`, `src/services/api.js`)

`AdminPage.jsx:56-62` loads all 5 calls via `Promise.all([...])`:
1. **`GET /admin/users`** (`api.js:101`): returns `[<User>, ...]`, where `<User>` has `{ id, name, email, role, facility, active, created_at, last_login }` (`AdminPage.jsx:226-267`, `Layout.jsx:147`).
2. **`POST /admin/users`** (`api.js:107`, `AdminPage.jsx:32-38,115`): sends `{ name, email, password, role, facility }` -> returns `<User>` (`422 VALIDATION_ERROR` with `field_errors`).
3. **`PATCH /admin/users/{userId}`** (`api.js:113`, `AdminPage.jsx:109-113,126`):
   - Edit User & Role modal: `{ name, role, facility }`
   - Activate / Deactivate button: `{ active: !u.active }` (self-toggle disabled in UI at line 257; backend returns `400` on self-deactivation).
4. **`GET /admin/stats`** (`api.js:131`, `AdminPage.jsx:283-312`, `mockBackend.js:1991-2004`):
   - Response: `{ totalScreenings, acceptedCount, rejectedCount, rejectionBreakdown, referralsCount, pendingReviewsCount, totalPatients, activeUsers }`.
5. **`GET /admin/settings`** (`api.js:119`) & **`PUT /admin/settings`** (`api.js:125`, `AdminPage.jsx:137,151`):
   - Shape (`AuthContext.jsx:26-36`, `AdminPage.jsx:346-484,500`, `mockBackend.js:968-986`):
     `{ iqaThreshold, claheEnabled, claheClipLimit, claheTileSize, diseaseThresholds: { DR, Glaucoma, AMD, HR }, tierCutoffs: { moderate, high }, sessionTimeoutMinutes, modelFaultSimulated, maxFileSizeMb }`.
   - Note: `handleToggleModelFault` (`AdminPage.jsx:151`) sends partial `{ modelFaultSimulated: nextFault }`.
6. **`GET /admin/health`** (`api.js:137`, `AdminPage.jsx:491-585`, `mockBackend.js:2013-2059`):
   - Response: `{ timestamp, faultSimulated, services: [{ id, name, status, latencyMs, version, detail }], resources: { cpuPercent, ramUsedGb, ramTotalGb, gpuMode } }`.
7. **`GET /admin/audit-logs`** (`api.js:143`, `AdminPage.jsx:61,68,642-666`):
   - Params: `{ search, role }` (`role` defaults to `'ALL'`).
   - Response array of `{ id, timestamp, user_email, user_name, role, action, target_id, status, details }`. (`AdminPage.jsx:657` checks `log.status.startsWith('200')`).

---

## 4. Patients & Consent Endpoints (`src/pages/PatientsPage.jsx`, `src/services/api.js`)

1. **`GET /patients`** (`api.js:51`, `PatientsPage.jsx:55`):
   - Query params: `{ search, dateFrom, dateTo }`.
   - Worker sees only own registered patients (`created_by === user.id`); Admin sees all (`mockBackend.js:1228-1231`).
   - Response array of `<Patient>`: `{ id ("RS-PT-XXXXXX"), full_name, dob, age (derived), gender, phone, address, medical_history, created_by, created_by_name, created_at, updated_at, screening_count }`.
2. **`POST /patients`** (`api.js:57`, `PatientsPage.jsx:101`):
   - Request: `{ full_name, dob, gender, phone, address, medical_history }`.
   - Response (`200`): `<Patient>` with `screening_count: 0`.
   - Error (`422`): `{ error_code: 'VALIDATION_ERROR', message, field_errors: { full_name?, dob?, gender?, phone? } }` (`PatientsPage.jsx:108-113`).
3. **`PUT /patients/{patientId}`** (`api.js:63`, `PatientsPage.jsx:98`):
   - Request: `{ full_name, dob, gender, phone, address, medical_history }`.
   - Response (`200`): updated `<Patient>`.
   - Errors: `404 PATIENT_NOT_FOUND`, `403 FORBIDDEN_PATIENT_SCOPE`, `422 VALIDATION_ERROR`.
4. **Consent Modal** (`PatientsPage.jsx:126-140, 529-639`):
   - Captures `{ confirmed: true, confirmed_by, confirmed_by_id, confirmed_at }` and `eyeSide` (`'OD'|'OS'`) locally before navigating to `ScreeningPage`.

---

## 5. Screening History, Review Queue & Results (`HistoryPage.jsx`, `ReviewQueuePage.jsx`, `ResultsPage.jsx`, `ReportModal.jsx`)

1. **`GET /screenings`** (`api.js:76`):
   - From `HistoryPage.jsx:36-42`: params `{ search, dateFrom, dateTo, eyeSide, triageTier }`.
   - From `ReviewQueuePage.jsx:28-34`: params `{ queueOnly: true, reviewStatus, dateFrom, dateTo, search }` (`reviewStatus`: `'Pending Specialist Review'`, `'Reviewed'`, `'Closed'`, `'ALL'`).
   - Returns array of enriched `<Screening>` sorted newest-first:
     ```json
     {
       "id": "SCR-84012",
       "patient_id": "RS-PT-104821",
       "patient_name": "Rameshwar Patil",
       "patient_dob": "1962-04-18",
       "patient_age": 64,
       "patient_gender": "Male",
       "patient_phone": "+91 98230 41120",
       "patient_medical_history": "...",
       "eye_side": "OD",
       "created_at": "2026-...",
       "created_by": "usr_worker_01",
       "created_by_name": "Priya Nair, RN",
       "consent": { "confirmed": true, "confirmed_by": "...", "confirmed_by_id": "...", "confirmed_at": "..." },
       "iqa": { "score": 88, "accepted": true, "code": "IQA_PASS", "reason": "...", "instruction": null, "metrics": { "vessel_visibility": 89, "blur_score": 91, "brightness": 82, "contrast": 86, "glare_ratio": 4 } },
       "probabilities": { "DR": 87.4, "Glaucoma": 76.2, "AMD": 14.8, "HR": 42.1 },
       "triage": { "ai_status": "Referral Recommended", "risk_tier": "High", "effective_status": "Referral Recommended", "effective_tier": "High", "overridden": false, "override_details": null },
       "review": { "status": "Pending Specialist Review", "reviewer_id": null, "reviewer_name": null, "reviewed_at": null, "clinical_notes": "", "final_referral_decision": "", "closed_at": null, "closed_by": null },
       "model_versions": { "iqa": "U-Net v1.0.4", "classifier": "EfficientNet-B3 v1.2.0" },
       "image_meta": { "filename": "...", "size_bytes": 1842300, "mime_type": "image/jpeg", "source_type": "Smartphone 20D Capture", "visual_seed": 101 }
     }
     ```
   - Rejected/failed screenings have `iqa.accepted: false`, `probabilities: null`, `triage.*: "Not Assessable"`, `review.status: "Not Assessable"`, and are excluded when `queueOnly=true`.
2. **`GET /screenings/{screeningId}`** (`api.js:82`): returns enriched `<Screening>`.
3. **`POST /screenings/{screeningId}/review`** (`api.js:88`, `ResultsPage.jsx:101-107`):
   - Ophthalmologist-only (`403` for Admin/Worker).
   - Body: `{ clinical_notes, override_tier ("High"|"Moderate"|"Low"), override_reason, final_referral_decision, close_case: boolean }`.
   - Returns updated enriched `<Screening>`.
4. **`POST /screenings/{screeningId}/report-audit`** (`api.js:94`, `ReportModal.jsx:21`):
   - Body: `{ filename }` -> logs `REPORT_DOWNLOADED` audit entry and returns `200 { logged: true }`.
