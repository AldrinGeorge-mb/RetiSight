// Simulated FastAPI + MongoDB Backend backed by localStorage
// Simulates HTTP status codes: 200, 400, 401, 403, 413, 415, 422, 500, 504
// Never exposes password fields in any API response.

const DB_KEY = 'retisight_mock_db_v1';

export const ROLES = {
  WORKER: 'Healthcare Worker',
  OPHTHALMOLOGIST: 'Ophthalmologist',
  ADMIN: 'Administrator',
};

export const IQA_ERRORS = {
  IQA_BLUR: {
    code: 'IQA_BLUR',
    reason: 'Insufficient sharpness / motion blur detected',
    instruction:
      'Image is blurred. Stabilize the smartphone adapter at ~50 mm working distance from the 20D lens and recapture.',
  },
  IQA_GLARE: {
    code: 'IQA_GLARE',
    reason: 'Severe corneal or 20D lens specular glare obscures retinal structures',
    instruction:
      'Excessive glare detected. Tilt the 20D lens slightly (~5-10 deg) off-axis, dim ambient room light, and recapture.',
  },
  IQA_LOW_LIGHT: {
    code: 'IQA_LOW_LIGHT',
    reason: 'Insufficient fundus illumination for vessel & disc evaluation',
    instruction:
      'Image is underexposed. Increase coaxial smartphone torch intensity within ISO 15004-2 limits and align with pupil.',
  },
  IQA_FOV_NOT_FOUND: {
    code: 'IQA_FOV_NOT_FOUND',
    reason: 'Circular retinal field of view (FOV) could not be localized',
    instruction:
      'Retinal FOV not centered. Center the 20D lens aperture coaxially with the dilated pupil at ~50 mm and recapture.',
  },
};

export function calculateAgeFromDOB(dobStr) {
  if (!dobStr) return null;
  const dob = new Date(dobStr);
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age -= 1;
  }
  return Math.max(0, age);
}

function createHttpError(status, error_code, message, extra = {}) {
  const err = new Error(message);
  err.response = {
    status,
    data: {
      error_code,
      message,
      ...extra,
    },
  };
  return err;
}

function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash, password, ...safe } = user;
  return safe;
}

function hashPassword(pw) {
  // Deterministic demo hash (not stored/returned in API responses)
  let h = 2166136261;
  for (let i = 0; i < pw.length; i += 1) {
    h ^= pw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `sha256_sim_${(h >>> 0).toString(16)}`;
}

function generatePseudonymousPatientId(existingPatients) {
  const used = new Set(existingPatients.map((p) => p.id));
  let id = '';
  do {
    const num = Math.floor(100000 + Math.random() * 899999);
    id = `RS-PT-${num}`;
  } while (used.has(id));
  return id;
}

function generateScreeningId(existingScreenings) {
  const used = new Set(existingScreenings.map((s) => s.id));
  let id = '';
  do {
    const num = Math.floor(10000 + Math.random() * 89999);
    id = `SCR-${num}`;
  } while (used.has(id));
  return id;
}

function buildInitialSeed() {
  const now = Date.now();
  const hoursAgo = (h) => new Date(now - h * 3600 * 1000).toISOString();
  const daysAgo = (d) => new Date(now - d * 86400 * 1000).toISOString();

  const users = [
    {
      id: 'usr_worker_01',
      name: 'Priya Nair, RN',
      email: 'worker@retisight.org',
      passwordHash: hashPassword('RetiSight@2026'),
      role: ROLES.WORKER,
      facility: 'Rural Community Clinic - Wardha',
      active: true,
      created_at: daysAgo(90),
      last_login: hoursAgo(2),
    },
    {
      id: 'usr_doctor_01',
      name: 'Dr. Arvind Menon, MD',
      email: 'doctor@retisight.org',
      passwordHash: hashPassword('RetiSight@2026'),
      role: ROLES.OPHTHALMOLOGIST,
      facility: 'Regional Eye Institute Tele-Hub',
      active: true,
      created_at: daysAgo(90),
      last_login: hoursAgo(1),
    },
    {
      id: 'usr_admin_01',
      name: 'Sanjay Kulkarni',
      email: 'admin@retisight.org',
      passwordHash: hashPassword('RetiSight@2026'),
      role: ROLES.ADMIN,
      facility: 'RetiSight Central Operations',
      active: true,
      created_at: daysAgo(120),
      last_login: hoursAgo(3),
    },
    {
      id: 'usr_worker_02',
      name: 'Kiran Deshmukh, CHW',
      email: 'kiran.chw@retisight.org',
      passwordHash: hashPassword('RetiSight@2026'),
      role: ROLES.WORKER,
      facility: 'Primary Health Center - Hingna',
      active: true,
      created_at: daysAgo(45),
      last_login: daysAgo(1),
    },
  ];

  const patients = [
    {
      id: 'RS-PT-104821',
      full_name: 'Rameshwar Patil',
      dob: '1962-04-18',
      gender: 'Male',
      phone: '+91 98230 41120',
      address: '14 Gandhi Nagar, Wardha, MH 442001',
      medical_history: 'Type 2 Diabetes Mellitus (12 yrs), Hypertension, blurred vision in OD',
      created_by: 'usr_worker_01',
      created_by_name: 'Priya Nair, RN',
      created_at: daysAgo(14),
      updated_at: daysAgo(2),
    },
    {
      id: 'RS-PT-209347',
      full_name: 'Meenakshi Iyer',
      dob: '1954-11-05',
      gender: 'Female',
      phone: '+91 97654 88210',
      address: '28 Temple Road, Sevagram, MH 442102',
      medical_history: 'Age-related central visual distortion, mild hyperlipidemia',
      created_by: 'usr_worker_01',
      created_by_name: 'Priya Nair, RN',
      created_at: daysAgo(12),
      updated_at: daysAgo(3),
    },
    {
      id: 'RS-PT-318504',
      full_name: 'Suresh Verma',
      dob: '1978-08-22',
      gender: 'Male',
      phone: '+91 94221 67004',
      address: '9 Station Colony, Wardha, MH 442001',
      medical_history: 'Annual preventive diabetes screening; no ocular complaints',
      created_by: 'usr_worker_01',
      created_by_name: 'Priya Nair, RN',
      created_at: daysAgo(10),
      updated_at: daysAgo(1),
    },
    {
      id: 'RS-PT-447192',
      full_name: 'Lakshmi Devi',
      dob: '1967-01-30',
      gender: 'Female',
      phone: '+91 99214 55391',
      address: '52 Krishi Bazar, Deoli, MH 442101',
      medical_history: 'Systemic hypertension (8 yrs), occasional morning headaches',
      created_by: 'usr_worker_01',
      created_by_name: 'Priya Nair, RN',
      created_at: daysAgo(8),
      updated_at: daysAgo(1),
    },
    {
      id: 'RS-PT-592038',
      full_name: 'Abdul Rahman Shaikh',
      dob: '1959-06-14',
      gender: 'Male',
      phone: '+91 98902 33418',
      address: '7 Azad Chowk, Arvi, MH 442201',
      medical_history: 'Family history of primary open-angle glaucoma, Type 2 DM',
      created_by: 'usr_worker_01',
      created_by_name: 'Priya Nair, RN',
      created_at: daysAgo(5),
      updated_at: hoursAgo(8),
    },
    {
      id: 'RS-PT-673915',
      full_name: 'Sunita Joshi',
      dob: '1971-09-09',
      gender: 'Female',
      phone: '+91 93710 74205',
      address: '31 Civil Lines, Hingna, MH 441110',
      medical_history: 'Gestational diabetes history, routine annual checkup',
      created_by: 'usr_worker_02',
      created_by_name: 'Kiran Deshmukh, CHW',
      created_at: daysAgo(4),
      updated_at: daysAgo(2),
    },
  ];

  const screenings = [
    {
      id: 'SCR-84012',
      patient_id: 'RS-PT-104821',
      eye_side: 'OD',
      created_at: hoursAgo(3),
      created_by: 'usr_worker_01',
      created_by_name: 'Priya Nair, RN',
      consent: {
        confirmed: true,
        confirmed_by: 'Priya Nair, RN',
        confirmed_by_id: 'usr_worker_01',
        confirmed_at: hoursAgo(3.05),
      },
      iqa: {
        score: 88,
        accepted: true,
        code: 'IQA_PASS',
        reason: 'Diagnostic retinal field, optic disc, and macular arcade clearly visible',
        instruction: null,
        metrics: {
          vessel_visibility: 89,
          blur_score: 91,
          brightness: 82,
          contrast: 86,
          glare_ratio: 4,
        },
      },
      probabilities: { DR: 87.4, Glaucoma: 76.2, AMD: 14.8, HR: 42.1 },
      triage: {
        ai_status: 'Referral Recommended',
        risk_tier: 'High',
        effective_status: 'Referral Recommended',
        effective_tier: 'High',
        overridden: false,
        override_details: null,
      },
      review: {
        status: 'Pending Specialist Review',
        reviewer_id: null,
        reviewer_name: null,
        reviewed_at: null,
        clinical_notes: '',
        final_referral_decision: '',
        closed_at: null,
        closed_by: null,
      },
      model_versions: { iqa: 'U-Net v1.0.4', classifier: 'EfficientNet-B3 v1.2.0' },
      image_meta: {
        filename: 'RS-PT-104821_OD_fundus.jpg',
        size_bytes: 1842300,
        mime_type: 'image/jpeg',
        source_type: 'Smartphone 20D Capture',
        visual_seed: 101,
      },
    },
    {
      id: 'SCR-84011',
      patient_id: 'RS-PT-104821',
      eye_side: 'OS',
      created_at: hoursAgo(3.2),
      created_by: 'usr_worker_01',
      created_by_name: 'Priya Nair, RN',
      consent: {
        confirmed: true,
        confirmed_by: 'Priya Nair, RN',
        confirmed_by_id: 'usr_worker_01',
        confirmed_at: hoursAgo(3.25),
      },
      iqa: {
        score: 84,
        accepted: true,
        code: 'IQA_PASS',
        reason: 'Adequate illumination and vessel contrast',
        instruction: null,
        metrics: {
          vessel_visibility: 85,
          blur_score: 86,
          brightness: 79,
          contrast: 84,
          glare_ratio: 6,
        },
      },
      probabilities: { DR: 64.5, Glaucoma: 28.0, AMD: 11.2, HR: 38.4 },
      triage: {
        ai_status: 'Moderate Risk - Monitor',
        risk_tier: 'Moderate',
        effective_status: 'Moderate Risk - Monitor',
        effective_tier: 'Moderate',
        overridden: false,
        override_details: null,
      },
      review: {
        status: 'Pending Specialist Review',
        reviewer_id: null,
        reviewer_name: null,
        reviewed_at: null,
        clinical_notes: '',
        final_referral_decision: '',
        closed_at: null,
        closed_by: null,
      },
      model_versions: { iqa: 'U-Net v1.0.4', classifier: 'EfficientNet-B3 v1.2.0' },
      image_meta: {
        filename: 'RS-PT-104821_OS_fundus.jpg',
        size_bytes: 1731900,
        mime_type: 'image/jpeg',
        source_type: 'Smartphone 20D Capture',
        visual_seed: 102,
      },
    },
    {
      id: 'SCR-83988',
      patient_id: 'RS-PT-209347',
      eye_side: 'OD',
      created_at: daysAgo(1),
      created_by: 'usr_worker_01',
      created_by_name: 'Priya Nair, RN',
      consent: {
        confirmed: true,
        confirmed_by: 'Priya Nair, RN',
        confirmed_by_id: 'usr_worker_01',
        confirmed_at: daysAgo(1),
      },
      iqa: {
        score: 91,
        accepted: true,
        code: 'IQA_PASS',
        reason: 'Clear macular and optic nerve visualization',
        instruction: null,
        metrics: {
          vessel_visibility: 92,
          blur_score: 94,
          brightness: 88,
          contrast: 90,
          glare_ratio: 3,
        },
      },
      probabilities: { DR: 12.4, Glaucoma: 19.3, AMD: 61.8, HR: 16.5 },
      triage: {
        ai_status: 'Moderate Risk - Monitor',
        risk_tier: 'Moderate',
        effective_status: 'Referral Recommended',
        effective_tier: 'High',
        overridden: true,
        override_details: {
          original_status: 'Moderate Risk - Monitor',
          new_status: 'Referral Recommended',
          original_tier: 'Moderate',
          new_tier: 'High',
          overridden_by: 'usr_doctor_01',
          overridden_by_name: 'Dr. Arvind Menon, MD',
          overridden_at: hoursAgo(14),
          reason: 'Confluent soft macular drusen with pigmentary change warrants OCT evaluation.',
        },
      },
      review: {
        status: 'Reviewed',
        reviewer_id: 'usr_doctor_01',
        reviewer_name: 'Dr. Arvind Menon, MD',
        reviewed_at: hoursAgo(14),
        clinical_notes:
          'Macular drusen cluster noted centrally; upgraded to Referral Recommended for macula OCT and Amsler follow-up within 2 weeks.',
        final_referral_decision: 'Refer to Retina Specialist (OCT within 14 days)',
        closed_at: null,
        closed_by: null,
      },
      model_versions: { iqa: 'U-Net v1.0.4', classifier: 'EfficientNet-B3 v1.2.0' },
      image_meta: {
        filename: 'RS-PT-209347_OD_amd.jpg',
        size_bytes: 2048100,
        mime_type: 'image/jpeg',
        source_type: 'Smartphone 20D Capture',
        visual_seed: 201,
      },
    },
    {
      id: 'SCR-83952',
      patient_id: 'RS-PT-318504',
      eye_side: 'OD',
      created_at: daysAgo(2),
      created_by: 'usr_worker_01',
      created_by_name: 'Priya Nair, RN',
      consent: {
        confirmed: true,
        confirmed_by: 'Priya Nair, RN',
        confirmed_by_id: 'usr_worker_01',
        confirmed_at: daysAgo(2),
      },
      iqa: {
        score: 93,
        accepted: true,
        code: 'IQA_PASS',
        reason: 'Optimal quality fundus capture',
        instruction: null,
        metrics: {
          vessel_visibility: 94,
          blur_score: 95,
          brightness: 90,
          contrast: 91,
          glare_ratio: 2,
        },
      },
      probabilities: { DR: 8.2, Glaucoma: 11.4, AMD: 6.5, HR: 9.7 },
      triage: {
        ai_status: 'Low Risk - No Significant Finding',
        risk_tier: 'Low',
        effective_status: 'Low Risk - No Significant Finding',
        effective_tier: 'Low',
        overridden: false,
        override_details: null,
      },
      review: {
        status: 'Closed',
        reviewer_id: 'usr_doctor_01',
        reviewer_name: 'Dr. Arvind Menon, MD',
        reviewed_at: daysAgo(1.5),
        clinical_notes:
          'Normal optic disc margins, intact foveal reflex, no hemorrhages or exudates. Routine annual rescreening advised.',
        final_referral_decision: 'Routine Annual Screening (No Referral Needed)',
        closed_at: daysAgo(1.5),
        closed_by: 'Dr. Arvind Menon, MD',
      },
      model_versions: { iqa: 'U-Net v1.0.4', classifier: 'EfficientNet-B3 v1.2.0' },
      image_meta: {
        filename: 'RS-PT-318504_OD_normal.jpg',
        size_bytes: 1624000,
        mime_type: 'image/jpeg',
        source_type: 'Smartphone 20D Capture',
        visual_seed: 301,
      },
    },
    {
      id: 'SCR-83951',
      patient_id: 'RS-PT-318504',
      eye_side: 'OS',
      created_at: daysAgo(2.1),
      created_by: 'usr_worker_01',
      created_by_name: 'Priya Nair, RN',
      consent: {
        confirmed: true,
        confirmed_by: 'Priya Nair, RN',
        confirmed_by_id: 'usr_worker_01',
        confirmed_at: daysAgo(2.1),
      },
      iqa: {
        score: 89,
        accepted: true,
        code: 'IQA_PASS',
        reason: 'Optimal quality fundus capture',
        instruction: null,
        metrics: {
          vessel_visibility: 90,
          blur_score: 91,
          brightness: 86,
          contrast: 88,
          glare_ratio: 4,
        },
      },
      probabilities: { DR: 10.1, Glaucoma: 9.8, AMD: 7.4, HR: 11.2 },
      triage: {
        ai_status: 'Low Risk - No Significant Finding',
        risk_tier: 'Low',
        effective_status: 'Low Risk - No Significant Finding',
        effective_tier: 'Low',
        overridden: false,
        override_details: null,
      },
      review: {
        status: 'Closed',
        reviewer_id: 'usr_doctor_01',
        reviewer_name: 'Dr. Arvind Menon, MD',
        reviewed_at: daysAgo(1.5),
        clinical_notes: 'Unremarkable left eye fundus. Continue glycemic control.',
        final_referral_decision: 'Routine Annual Screening (No Referral Needed)',
        closed_at: daysAgo(1.5),
        closed_by: 'Dr. Arvind Menon, MD',
      },
      model_versions: { iqa: 'U-Net v1.0.4', classifier: 'EfficientNet-B3 v1.2.0' },
      image_meta: {
        filename: 'RS-PT-318504_OS_normal.jpg',
        size_bytes: 1598400,
        mime_type: 'image/jpeg',
        source_type: 'Smartphone 20D Capture',
        visual_seed: 302,
      },
    },
    {
      id: 'SCR-83920',
      patient_id: 'RS-PT-447192',
      eye_side: 'OS',
      created_at: daysAgo(3),
      created_by: 'usr_worker_01',
      created_by_name: 'Priya Nair, RN',
      consent: {
        confirmed: true,
        confirmed_by: 'Priya Nair, RN',
        confirmed_by_id: 'usr_worker_01',
        confirmed_at: daysAgo(3),
      },
      iqa: {
        score: 41,
        accepted: false,
        code: 'IQA_BLUR',
        reason: IQA_ERRORS.IQA_BLUR.reason,
        instruction: IQA_ERRORS.IQA_BLUR.instruction,
        metrics: {
          vessel_visibility: 38,
          blur_score: 29,
          brightness: 72,
          contrast: 48,
          glare_ratio: 7,
        },
      },
      probabilities: null,
      triage: {
        ai_status: 'Not Assessable',
        risk_tier: 'Not Assessable',
        effective_status: 'Not Assessable',
        effective_tier: 'Not Assessable',
        overridden: false,
        override_details: null,
      },
      review: {
        status: 'Not Assessable',
        reviewer_id: null,
        reviewer_name: null,
        reviewed_at: null,
        clinical_notes: '',
        final_referral_decision: '',
        closed_at: null,
        closed_by: null,
      },
      model_versions: { iqa: 'U-Net v1.0.4', classifier: 'EfficientNet-B3 v1.2.0' },
      image_meta: {
        filename: 'RS-PT-447192_OS_blur.jpg',
        size_bytes: 1124000,
        mime_type: 'image/jpeg',
        source_type: 'Smartphone 20D Capture',
        visual_seed: 401,
      },
    },
    {
      id: 'SCR-83921',
      patient_id: 'RS-PT-447192',
      eye_side: 'OS',
      created_at: daysAgo(2.9),
      created_by: 'usr_worker_01',
      created_by_name: 'Priya Nair, RN',
      consent: {
        confirmed: true,
        confirmed_by: 'Priya Nair, RN',
        confirmed_by_id: 'usr_worker_01',
        confirmed_at: daysAgo(2.9),
      },
      iqa: {
        score: 86,
        accepted: true,
        code: 'IQA_PASS',
        reason: 'Recaptured frame passed IQA gatekeeper',
        instruction: null,
        metrics: {
          vessel_visibility: 88,
          blur_score: 87,
          brightness: 84,
          contrast: 85,
          glare_ratio: 5,
        },
      },
      probabilities: { DR: 19.6, Glaucoma: 18.2, AMD: 12.1, HR: 78.9 },
      triage: {
        ai_status: 'Referral Recommended',
        risk_tier: 'High',
        effective_status: 'Referral Recommended',
        effective_tier: 'High',
        overridden: false,
        override_details: null,
      },
      review: {
        status: 'Reviewed',
        reviewer_id: 'usr_doctor_01',
        reviewer_name: 'Dr. Arvind Menon, MD',
        reviewed_at: daysAgo(1.8),
        clinical_notes:
          'Marked arteriolar narrowing and AV nicking consistent with Hypertensive Retinopathy; coordinate BP check.',
        final_referral_decision: 'Refer to Ophthalmology + Physician BP Optimization',
        closed_at: null,
        closed_by: null,
      },
      model_versions: { iqa: 'U-Net v1.0.4', classifier: 'EfficientNet-B3 v1.2.0' },
      image_meta: {
        filename: 'RS-PT-447192_OS_retake.jpg',
        size_bytes: 1914000,
        mime_type: 'image/jpeg',
        source_type: 'Burst Best-Frame (Beta)',
        visual_seed: 402,
      },
    },
    {
      id: 'SCR-83899',
      patient_id: 'RS-PT-592038',
      eye_side: 'OD',
      created_at: daysAgo(4),
      created_by: 'usr_worker_01',
      created_by_name: 'Priya Nair, RN',
      consent: {
        confirmed: true,
        confirmed_by: 'Priya Nair, RN',
        confirmed_by_id: 'usr_worker_01',
        confirmed_at: daysAgo(4),
      },
      iqa: {
        score: 48,
        accepted: false,
        code: 'IQA_GLARE',
        reason: IQA_ERRORS.IQA_GLARE.reason,
        instruction: IQA_ERRORS.IQA_GLARE.instruction,
        metrics: {
          vessel_visibility: 55,
          blur_score: 76,
          brightness: 95,
          contrast: 51,
          glare_ratio: 38,
        },
      },
      probabilities: null,
      triage: {
        ai_status: 'Not Assessable',
        risk_tier: 'Not Assessable',
        effective_status: 'Not Assessable',
        effective_tier: 'Not Assessable',
        overridden: false,
        override_details: null,
      },
      review: {
        status: 'Not Assessable',
        reviewer_id: null,
        reviewer_name: null,
        reviewed_at: null,
        clinical_notes: '',
        final_referral_decision: '',
        closed_at: null,
        closed_by: null,
      },
      model_versions: { iqa: 'U-Net v1.0.4', classifier: 'EfficientNet-B3 v1.2.0' },
      image_meta: {
        filename: 'RS-PT-592038_OD_glare.png',
        size_bytes: 2310000,
        mime_type: 'image/png',
        source_type: 'Smartphone 20D Capture',
        visual_seed: 501,
      },
    },
    {
      id: 'SCR-83900',
      patient_id: 'RS-PT-592038',
      eye_side: 'OD',
      created_at: daysAgo(3.9),
      created_by: 'usr_worker_01',
      created_by_name: 'Priya Nair, RN',
      consent: {
        confirmed: true,
        confirmed_by: 'Priya Nair, RN',
        confirmed_by_id: 'usr_worker_01',
        confirmed_at: daysAgo(3.9),
      },
      iqa: {
        score: 82,
        accepted: true,
        code: 'IQA_PASS',
        reason: 'Diagnostic optic nerve head image',
        instruction: null,
        metrics: {
          vessel_visibility: 84,
          blur_score: 85,
          brightness: 78,
          contrast: 83,
          glare_ratio: 6,
        },
      },
      probabilities: { DR: 24.1, Glaucoma: 81.5, AMD: 15.0, HR: 22.8 },
      triage: {
        ai_status: 'Referral Recommended',
        risk_tier: 'High',
        effective_status: 'Referral Recommended',
        effective_tier: 'High',
        overridden: false,
        override_details: null,
      },
      review: {
        status: 'Pending Specialist Review',
        reviewer_id: null,
        reviewer_name: null,
        reviewed_at: null,
        clinical_notes: '',
        final_referral_decision: '',
        closed_at: null,
        closed_by: null,
      },
      model_versions: { iqa: 'U-Net v1.0.4', classifier: 'EfficientNet-B3 v1.2.0' },
      image_meta: {
        filename: 'RS-PT-592038_OD_glaucoma.jpg',
        size_bytes: 1882000,
        mime_type: 'image/jpeg',
        source_type: 'Smartphone 20D Capture',
        visual_seed: 502,
      },
    },
    {
      id: 'SCR-83855',
      patient_id: 'RS-PT-673915',
      eye_side: 'OD',
      created_at: daysAgo(3.5),
      created_by: 'usr_worker_02',
      created_by_name: 'Kiran Deshmukh, CHW',
      consent: {
        confirmed: true,
        confirmed_by: 'Kiran Deshmukh, CHW',
        confirmed_by_id: 'usr_worker_02',
        confirmed_at: daysAgo(3.5),
      },
      iqa: {
        score: 90,
        accepted: true,
        code: 'IQA_PASS',
        reason: 'Clear fundus image',
        instruction: null,
        metrics: {
          vessel_visibility: 91,
          blur_score: 90,
          brightness: 88,
          contrast: 89,
          glare_ratio: 3,
        },
      },
      probabilities: { DR: 72.6, Glaucoma: 21.4, AMD: 10.9, HR: 31.2 },
      triage: {
        ai_status: 'Referral Recommended',
        risk_tier: 'High',
        effective_status: 'Referral Recommended',
        effective_tier: 'High',
        overridden: false,
        override_details: null,
      },
      review: {
        status: 'Pending Specialist Review',
        reviewer_id: null,
        reviewer_name: null,
        reviewed_at: null,
        clinical_notes: '',
        final_referral_decision: '',
        closed_at: null,
        closed_by: null,
      },
      model_versions: { iqa: 'U-Net v1.0.4', classifier: 'EfficientNet-B3 v1.2.0' },
      image_meta: {
        filename: 'RS-PT-673915_OD_dr.jpg',
        size_bytes: 1756000,
        mime_type: 'image/jpeg',
        source_type: 'Smartphone 20D Capture',
        visual_seed: 601,
      },
    },
    {
      id: 'SCR-83842',
      patient_id: 'RS-PT-673915',
      eye_side: 'OS',
      created_at: daysAgo(3.6),
      created_by: 'usr_worker_02',
      created_by_name: 'Kiran Deshmukh, CHW',
      consent: {
        confirmed: true,
        confirmed_by: 'Kiran Deshmukh, CHW',
        confirmed_by_id: 'usr_worker_02',
        confirmed_at: daysAgo(3.6),
      },
      iqa: {
        score: 87,
        accepted: true,
        code: 'IQA_PASS',
        reason: 'Clear fundus image',
        instruction: null,
        metrics: {
          vessel_visibility: 88,
          blur_score: 89,
          brightness: 85,
          contrast: 87,
          glare_ratio: 4,
        },
      },
      probabilities: { DR: 14.2, Glaucoma: 15.8, AMD: 8.1, HR: 19.0 },
      triage: {
        ai_status: 'Low Risk - No Significant Finding',
        risk_tier: 'Low',
        effective_status: 'Low Risk - No Significant Finding',
        effective_tier: 'Low',
        overridden: false,
        override_details: null,
      },
      review: {
        status: 'Closed',
        reviewer_id: 'usr_doctor_01',
        reviewer_name: 'Dr. Arvind Menon, MD',
        reviewed_at: daysAgo(2.5),
        clinical_notes: 'Left eye normal; right eye referred for NPDR confirmation.',
        final_referral_decision: 'Monitor OS while treating OD',
        closed_at: daysAgo(2.5),
        closed_by: 'Dr. Arvind Menon, MD',
      },
      model_versions: { iqa: 'U-Net v1.0.4', classifier: 'EfficientNet-B3 v1.2.0' },
      image_meta: {
        filename: 'RS-PT-673915_OS_normal.jpg',
        size_bytes: 1689000,
        mime_type: 'image/jpeg',
        source_type: 'Smartphone 20D Capture',
        visual_seed: 602,
      },
    },
  ];

  const auditLogs = [
    {
      id: 'AUD-1001',
      timestamp: daysAgo(4),
      user_email: 'admin@retisight.org',
      user_name: 'Sanjay Kulkarni',
      role: ROLES.ADMIN,
      action: 'AUTH_LOGIN',
      target_id: 'usr_admin_01',
      status: '200 OK',
      details: 'Administrator authenticated via JWT',
    },
    {
      id: 'AUD-1002',
      timestamp: daysAgo(3.9),
      user_email: 'unknown.user@clinic.org',
      user_name: 'Unauthenticated',
      role: 'Anonymous',
      action: 'AUTH_LOGIN_FAILED',
      target_id: 'unknown.user@clinic.org',
      status: '401 Unauthorized',
      details: 'Invalid credentials attempt blocked',
    },
    {
      id: 'AUD-1003',
      timestamp: daysAgo(3.5),
      user_email: 'kiran.chw@retisight.org',
      user_name: 'Kiran Deshmukh, CHW',
      role: ROLES.WORKER,
      action: 'SCREENING_CREATED',
      target_id: 'SCR-83855',
      status: '200 OK',
      details: 'OD screening accepted by IQA (90/100); High Risk DR queued',
    },
    {
      id: 'AUD-1004',
      timestamp: daysAgo(3),
      user_email: 'worker@retisight.org',
      user_name: 'Priya Nair, RN',
      role: ROLES.WORKER,
      action: 'SCREENING_IQA_REJECTED',
      target_id: 'SCR-83920',
      status: '400 Bad Request',
      details: 'IQA Gatekeeper halted OS capture (IQA_BLUR, score 41)',
    },
    {
      id: 'AUD-1005',
      timestamp: daysAgo(2.9),
      user_email: 'worker@retisight.org',
      user_name: 'Priya Nair, RN',
      role: ROLES.WORKER,
      action: 'PATIENT_UPDATED',
      target_id: 'RS-PT-447192',
      status: '200 OK',
      details: 'Updated hypertension history before recapture',
    },
    {
      id: 'AUD-1006',
      timestamp: daysAgo(1.5),
      user_email: 'doctor@retisight.org',
      user_name: 'Dr. Arvind Menon, MD',
      role: ROLES.OPHTHALMOLOGIST,
      action: 'CASE_CLOSED',
      target_id: 'SCR-83952',
      status: '200 OK',
      details: 'Closed RS-PT-318504 OD low-risk screening',
    },
    {
      id: 'AUD-1007',
      timestamp: hoursAgo(14),
      user_email: 'doctor@retisight.org',
      user_name: 'Dr. Arvind Menon, MD',
      role: ROLES.OPHTHALMOLOGIST,
      action: 'TRIAGE_OVERRIDE',
      target_id: 'SCR-83988',
      status: '200 OK',
      details: 'Moderate Risk - Monitor -> Referral Recommended (macular drusen)',
    },
    {
      id: 'AUD-1008',
      timestamp: hoursAgo(10),
      user_email: 'worker@retisight.org',
      user_name: 'Priya Nair, RN',
      role: ROLES.WORKER,
      action: 'REPORT_DOWNLOADED',
      target_id: 'SCR-83988',
      status: '200 OK',
      details: 'Generated PDF report RetiSight_Report_RS-PT-209347_OD.pdf',
    },
    {
      id: 'AUD-1009',
      timestamp: hoursAgo(5),
      user_email: 'admin@retisight.org',
      user_name: 'Sanjay Kulkarni',
      role: ROLES.ADMIN,
      action: 'ACCOUNT_VERIFIED',
      target_id: 'usr_worker_02',
      status: '200 OK',
      details: 'Verified active clinic assignment for Kiran Deshmukh, CHW',
    },
    {
      id: 'AUD-1010',
      timestamp: hoursAgo(3),
      user_email: 'worker@retisight.org',
      user_name: 'Priya Nair, RN',
      role: ROLES.WORKER,
      action: 'SCREENING_CREATED',
      target_id: 'SCR-84012',
      status: '200 OK',
      details: 'High Risk DR+Glaucoma co-occurring queued for teleophthalmology review',
    },
  ];

  const settings = {
    iqaThreshold: 65,
    claheEnabled: true,
    claheClipLimit: 2.0,
    claheTileSize: '8x8',
    diseaseThresholds: {
      DR: 50,
      Glaucoma: 50,
      AMD: 50,
      HR: 50,
    },
    tierCutoffs: {
      moderate: 35,
      high: 70,
    },
    sessionTimeoutMinutes: 15,
    modelFaultSimulated: false,
    maxFileSizeMb: 10,
  };

  return {
    users,
    patients,
    screenings,
    auditLogs,
    settings,
    sessions: {},
  };
}

function loadDB() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (!raw) {
      const seed = buildInitialSeed();
      localStorage.setItem(DB_KEY, JSON.stringify(seed));
      return seed;
    }
    return JSON.parse(raw);
  } catch {
    const seed = buildInitialSeed();
    localStorage.setItem(DB_KEY, JSON.stringify(seed));
    return seed;
  }
}

function saveDB(db) {
  localStorage.setItem(DB_KEY, JSON.stringify(db));
}

function appendAudit(db, { user, action, target_id, status = '200 OK', details = '' }) {
  const entry = {
    id: `AUD-${Math.floor(1000 + Math.random() * 90000)}`,
    timestamp: new Date().toISOString(),
    user_email: user?.email || 'anonymous',
    user_name: user?.name || 'Unauthenticated',
    role: user?.role || 'Anonymous',
    action,
    target_id: String(target_id || '-'),
    status,
    details,
  };
  db.auditLogs.unshift(entry);
  return entry;
}

function authenticateRequest(db, token) {
  if (!token) {
    throw createHttpError(401, 'AUTH_TOKEN_MISSING', 'Authentication token is required.');
  }
  const session = db.sessions[token];
  if (!session) {
    throw createHttpError(401, 'AUTH_TOKEN_INVALID', 'Session expired or invalid token. Please log in again.');
  }
  const user = db.users.find((u) => u.id === session.userId);
  if (!user || !user.active) {
    throw createHttpError(401, 'AUTH_ACCOUNT_INACTIVE', 'User account is inactive or no longer exists.');
  }
  return user;
}

function requireRole(db, user, allowedRoles, actionLabel, targetId = '-') {
  if (!allowedRoles.includes(user.role)) {
    appendAudit(db, {
      user,
      action: 'RBAC_FORBIDDEN',
      target_id: targetId,
      status: '403 Forbidden',
      details: `${user.role} attempted restricted action: ${actionLabel}`,
    });
    saveDB(db);
    throw createHttpError(
      403,
      'FORBIDDEN_ROLE',
      `HTTP 403 Forbidden: ${user.role} is not authorized to perform "${actionLabel}".`
    );
  }
}

function computeTriageFromProbs(probs, settings) {
  const { diseaseThresholds, tierCutoffs } = settings;
  const maxProb = Math.max(probs.DR, probs.Glaucoma, probs.AMD, probs.HR);
  const anyHigh =
    probs.DR >= tierCutoffs.high ||
    probs.Glaucoma >= tierCutoffs.high ||
    probs.AMD >= tierCutoffs.high ||
    probs.HR >= tierCutoffs.high;

  const anyExceededDiseaseThreshold =
    probs.DR >= diseaseThresholds.DR ||
    probs.Glaucoma >= diseaseThresholds.Glaucoma ||
    probs.AMD >= diseaseThresholds.AMD ||
    probs.HR >= diseaseThresholds.HR;

  if (anyHigh) {
    return {
      ai_status: 'Referral Recommended',
      risk_tier: 'High',
    };
  }
  if (anyExceededDiseaseThreshold || maxProb >= tierCutoffs.moderate) {
    return {
      ai_status: 'Moderate Risk - Monitor',
      risk_tier: 'Moderate',
    };
  }
  return {
    ai_status: 'Low Risk - No Significant Finding',
    risk_tier: 'Low',
  };
}

function enrichScreening(db, s) {
  const patient = db.patients.find((p) => p.id === s.patient_id);
  return {
    ...s,
    patient_name: patient?.full_name || 'Unknown Patient',
    patient_dob: patient?.dob || null,
    patient_age: calculateAgeFromDOB(patient?.dob),
    patient_gender: patient?.gender || 'Unknown',
    patient_phone: patient?.phone || '',
    patient_medical_history: patient?.medical_history || '',
  };
}

// Simulated network latency
const delay = (ms = 120) => new Promise((resolve) => setTimeout(resolve, ms));

export const mockBackend = {
  resetDemoDatabase() {
    const seed = buildInitialSeed();
    saveDB(seed);
    return { message: 'Demo database reset to initial state.' };
  },

  async login({ email, password, isDemoQuickLogin = false }) {
    await delay(140);
    const db = loadDB();
    const normalizedEmail = (email || '').trim().toLowerCase();
    const user = db.users.find((u) => u.email.toLowerCase() === normalizedEmail);

    if (!user) {
      appendAudit(db, {
        user: { email: normalizedEmail, name: 'Unknown', role: 'Anonymous' },
        action: 'AUTH_LOGIN_FAILED',
        target_id: normalizedEmail || '-',
        status: '401 Unauthorized',
        details: 'Account not found',
      });
      saveDB(db);
      throw createHttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    if (!user.active) {
      appendAudit(db, {
        user,
        action: 'AUTH_LOGIN_BLOCKED',
        target_id: user.id,
        status: '403 Forbidden',
        details: 'Deactivated account attempted sign-in',
      });
      saveDB(db);
      throw createHttpError(403, 'ACCOUNT_DEACTIVATED', 'This account has been deactivated by an Administrator.');
    }

    if (!isDemoQuickLogin && hashPassword(password || '') !== user.passwordHash) {
      appendAudit(db, {
        user,
        action: 'AUTH_LOGIN_FAILED',
        target_id: user.id,
        status: '401 Unauthorized',
        details: 'Incorrect password supplied',
      });
      saveDB(db);
      throw createHttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    const token = `jwt_sim_${user.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    db.sessions[token] = { userId: user.id, createdAt: new Date().toISOString() };
    user.last_login = new Date().toISOString();
    appendAudit(db, {
      user,
      action: isDemoQuickLogin ? 'AUTH_DEMO_LOGIN' : 'AUTH_LOGIN',
      target_id: user.id,
      status: '200 OK',
      details: `${user.role} signed in`,
    });
    saveDB(db);

    return {
      status: 200,
      data: {
        access_token: token,
        token_type: 'bearer',
        user: sanitizeUser(user),
        session_timeout_minutes: db.settings.sessionTimeoutMinutes,
      },
    };
  },

  async logout(token) {
    await delay(60);
    const db = loadDB();
    const session = db.sessions[token];
    if (session) {
      const user = db.users.find((u) => u.id === session.userId);
      appendAudit(db, {
        user,
        action: 'AUTH_LOGOUT',
        target_id: user?.id || '-',
        status: '200 OK',
        details: 'User logged out cleanly',
      });
      delete db.sessions[token];
      saveDB(db);
    }
    return { status: 200, data: { message: 'Logged out' } };
  },

  async getMe(token) {
    await delay(50);
    const db = loadDB();
    const user = authenticateRequest(db, token);
    return {
      status: 200,
      data: {
        user: sanitizeUser(user),
        settings: db.settings,
      },
    };
  },

  // --- PATIENTS ---
  async getPatients(token, query = {}) {
    await delay(100);
    const db = loadDB();
    const user = authenticateRequest(db, token);
    requireRole(db, user, [ROLES.WORKER, ROLES.ADMIN], 'List Patients');

    let list = [...db.patients];
    // Strict RBAC: Healthcare Worker sees ONLY own patients
    if (user.role === ROLES.WORKER) {
      list = list.filter((p) => p.created_by === user.id);
    }

    if (query.search) {
      const q = query.search.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.id.toLowerCase().includes(q) ||
          p.full_name.toLowerCase().includes(q) ||
          (p.phone || '').toLowerCase().includes(q)
      );
    }
    if (query.dateFrom) {
      const from = new Date(query.dateFrom).getTime();
      list = list.filter((p) => new Date(p.created_at).getTime() >= from);
    }
    if (query.dateTo) {
      const to = new Date(query.dateTo).getTime() + 86400000;
      list = list.filter((p) => new Date(p.created_at).getTime() <= to);
    }

    const enriched = list
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map((p) => ({
        ...p,
        age: calculateAgeFromDOB(p.dob),
        screening_count: db.screenings.filter((s) => s.patient_id === p.id).length,
      }));

    return { status: 200, data: enriched };
  },

  async createPatient(token, payload) {
    await delay(120);
    const db = loadDB();
    const user = authenticateRequest(db, token);
    requireRole(db, user, [ROLES.WORKER], 'Register Patient');

    const errors = {};
    if (!payload.full_name || payload.full_name.trim().length < 2) {
      errors.full_name = 'Full name is required (min 2 characters).';
    }
    if (!payload.dob) {
      errors.dob = 'Date of birth is required.';
    } else {
      const dobDate = new Date(payload.dob);
      if (Number.isNaN(dobDate.getTime()) || dobDate > new Date()) {
        errors.dob = 'Date of birth cannot be in the future.';
      }
    }
    if (!payload.gender) {
      errors.gender = 'Gender selection is required.';
    }
    if (!payload.phone || payload.phone.trim().length < 7) {
      errors.phone = 'Valid contact phone number is required.';
    }

    if (Object.keys(errors).length > 0) {
      throw createHttpError(422, 'VALIDATION_ERROR', 'Patient registration failed validation.', {
        field_errors: errors,
      });
    }

    const now = new Date().toISOString();
    const newPatient = {
      id: generatePseudonymousPatientId(db.patients),
      full_name: payload.full_name.trim(),
      dob: payload.dob,
      gender: payload.gender,
      phone: payload.phone.trim(),
      address: (payload.address || '').trim(),
      medical_history: (payload.medical_history || '').trim(),
      created_by: user.id,
      created_by_name: user.name,
      created_at: now,
      updated_at: now,
    };

    db.patients.unshift(newPatient);
    appendAudit(db, {
      user,
      action: 'PATIENT_CREATED',
      target_id: newPatient.id,
      status: '200 OK',
      details: `Registered pseudonymous patient ${newPatient.id}`,
    });
    saveDB(db);

    return {
      status: 200,
      data: { ...newPatient, age: calculateAgeFromDOB(newPatient.dob), screening_count: 0 },
    };
  },

  async updatePatient(token, patientId, payload) {
    await delay(120);
    const db = loadDB();
    const user = authenticateRequest(db, token);
    requireRole(db, user, [ROLES.WORKER, ROLES.ADMIN], 'Update Patient', patientId);

    const idx = db.patients.findIndex((p) => p.id === patientId);
    if (idx === -1) {
      throw createHttpError(404, 'PATIENT_NOT_FOUND', `Patient ${patientId} not found.`);
    }
    const existing = db.patients[idx];
    if (user.role === ROLES.WORKER && existing.created_by !== user.id) {
      appendAudit(db, {
        user,
        action: 'RBAC_FORBIDDEN',
        target_id: patientId,
        status: '403 Forbidden',
        details: 'Attempted to modify another healthcare worker patient record',
      });
      saveDB(db);
      throw createHttpError(403, 'FORBIDDEN_PATIENT_SCOPE', 'You can only update your own registered patients.');
    }

    const errors = {};
    if (!payload.full_name || payload.full_name.trim().length < 2) {
      errors.full_name = 'Full name is required (min 2 characters).';
    }
    if (!payload.dob || new Date(payload.dob) > new Date()) {
      errors.dob = 'Valid past Date of Birth is required.';
    }
    if (!payload.phone || payload.phone.trim().length < 7) {
      errors.phone = 'Valid contact phone number is required.';
    }
    if (Object.keys(errors).length > 0) {
      throw createHttpError(422, 'VALIDATION_ERROR', 'Patient update failed validation.', {
        field_errors: errors,
      });
    }

    const updated = {
      ...existing,
      full_name: payload.full_name.trim(),
      dob: payload.dob,
      gender: payload.gender || existing.gender,
      phone: payload.phone.trim(),
      address: (payload.address || '').trim(),
      medical_history: (payload.medical_history || '').trim(),
      updated_at: new Date().toISOString(),
    };
    db.patients[idx] = updated;
    appendAudit(db, {
      user,
      action: 'PATIENT_UPDATED',
      target_id: patientId,
      status: '200 OK',
      details: `Updated demographic/clinical profile for ${patientId}`,
    });
    saveDB(db);

    return {
      status: 200,
      data: {
        ...updated,
        age: calculateAgeFromDOB(updated.dob),
        screening_count: db.screenings.filter((s) => s.patient_id === updated.id).length,
      },
    };
  },

  // --- SCREENINGS ---
  async validateAndRunScreening(token, payload) {
    await delay(180);
    const db = loadDB();
    const user = authenticateRequest(db, token);
    requireRole(db, user, [ROLES.WORKER], 'Run Screening', payload?.patient_id || '-');

    if (db.settings.modelFaultSimulated) {
      appendAudit(db, {
        user,
        action: 'SCREENING_BLOCKED_MODEL_OFFLINE',
        target_id: payload?.patient_id || '-',
        status: '500 Internal Server Error',
        details: 'Attempted screening while AI model offline fault active',
      });
      saveDB(db);
      throw createHttpError(
        500,
        'MODEL_OFFLINE',
        'Screening is temporarily unavailable because an AI model is offline.'
      );
    }

    const patient = db.patients.find((p) => p.id === payload.patient_id);
    if (!patient) {
      throw createHttpError(422, 'INVALID_PATIENT', 'Selected patient record does not exist.');
    }
    if (patient.created_by !== user.id) {
      throw createHttpError(403, 'FORBIDDEN_PATIENT_SCOPE', 'You may only screen your own registered patients.');
    }
    if (!payload.consent_confirmed) {
      throw createHttpError(
        422,
        'CONSENT_REQUIRED',
        'Mandatory patient informed consent must be confirmed prior to image capture or screening.'
      );
    }
    if (!['OD', 'OS'].includes(payload.eye_side)) {
      throw createHttpError(422, 'INVALID_EYE_SIDE', 'Eye side must be OD (Right Eye) or OS (Left Eye).');
    }

    // File type & size validation (HTTP 415 / HTTP 413)
    const file = payload.fileMeta;
    if (!file) {
      throw createHttpError(422, 'IMAGE_REQUIRED', 'Fundus image is required.');
    }
    const ext = (file.name || '').split('.').pop().toLowerCase();
    const mime = (file.type || '').toLowerCase();
    const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png'];
    const allowedExts = ['jpg', 'jpeg', 'png'];
    if (!allowedMimes.includes(mime) && !allowedExts.includes(ext)) {
      const isHeic = ext === 'heic' || ext === 'heif' || mime.includes('heic');
      appendAudit(db, {
        user,
        action: 'SCREENING_UPLOAD_REJECTED',
        target_id: patient.id,
        status: '415 Unsupported Media Type',
        details: `Rejected unsupported format: ${file.name}`,
      });
      saveDB(db);
      throw createHttpError(
        415,
        'UNSUPPORTED_MEDIA_TYPE',
        isHeic
          ? 'Unsupported file type (.HEIC). Apple HEIC/HEIF images are not supported. Please convert or capture as JPEG or PNG.'
          : `Unsupported media type (${file.type || ext || 'unknown'}). Only JPEG and PNG retinal fundus images are accepted.`
      );
    }

    const maxBytes = (db.settings.maxFileSizeMb || 10) * 1024 * 1024;
    if (file.size > maxBytes) {
      appendAudit(db, {
        user,
        action: 'SCREENING_UPLOAD_REJECTED',
        target_id: patient.id,
        status: '413 Payload Too Large',
        details: `Rejected oversized file (${(file.size / (1024 * 1024)).toFixed(2)} MB)`,
      });
      saveDB(db);
      throw createHttpError(
        413,
        'PAYLOAD_TOO_LARGE',
        `Image file exceeds the maximum limit of ${db.settings.maxFileSizeMb} MB.`
      );
    }

    // Simulated Timeout (HTTP 504)
    if (payload.simulation_mode === 'TIMEOUT_504') {
      appendAudit(db, {
        user,
        action: 'SCREENING_TIMEOUT',
        target_id: patient.id,
        status: '504 Gateway Timeout',
        details: 'Inference pipeline timed out before completion; not marked complete',
      });
      saveDB(db);
      throw createHttpError(
        504,
        'GATEWAY_TIMEOUT',
        'Processing timed out while running CNN inference. No incomplete result was saved. Please retry.'
      );
    }

    const now = new Date().toISOString();
    const screeningId = generateScreeningId(db.screenings);

    // Determine IQA outcome based on simulation_mode or realistic evaluation
    const sim = payload.simulation_mode || 'AUTO';
    let iqa = null;
    if (['IQA_BLUR', 'IQA_GLARE', 'IQA_LOW_LIGHT', 'IQA_FOV_NOT_FOUND'].includes(sim)) {
      const errMeta = IQA_ERRORS[sim];
      const metricsByType = {
        IQA_BLUR: { vessel_visibility: 36, blur_score: 26, brightness: 76, contrast: 44, glare_ratio: 6 },
        IQA_GLARE: { vessel_visibility: 52, blur_score: 74, brightness: 94, contrast: 49, glare_ratio: 41 },
        IQA_LOW_LIGHT: { vessel_visibility: 31, blur_score: 68, brightness: 22, contrast: 35, glare_ratio: 2 },
        IQA_FOV_NOT_FOUND: { vessel_visibility: 18, blur_score: 54, brightness: 48, contrast: 32, glare_ratio: 15 },
      };
      iqa = {
        score: sim === 'IQA_BLUR' ? 39 : sim === 'IQA_GLARE' ? 46 : sim === 'IQA_LOW_LIGHT' ? 34 : 27,
        accepted: false,
        code: errMeta.code,
        reason: errMeta.reason,
        instruction: errMeta.instruction,
        metrics: metricsByType[sim],
      };
    } else {
      const score = sim === 'HIGH_RISK_DR_GLAUCOMA' ? 88 : sim === 'LOW_RISK_NSF' ? 92 : 85;
      const accepted = score >= db.settings.iqaThreshold;
      if (!accepted) {
        iqa = {
          score,
          accepted: false,
          code: 'IQA_BLUR',
          reason: `IQA score (${score}) fell below configured threshold (${db.settings.iqaThreshold}).`,
          instruction: IQA_ERRORS.IQA_BLUR.instruction,
          metrics: { vessel_visibility: 56, blur_score: 52, brightness: 68, contrast: 58, glare_ratio: 9 },
        };
      } else {
        iqa = {
          score,
          accepted: true,
          code: 'IQA_PASS',
          reason: 'Retinal FOV, vessel visibility, and illumination meet diagnostic threshold.',
          instruction: null,
          metrics: { vessel_visibility: 89, blur_score: 90, brightness: 83, contrast: 87, glare_ratio: 4 },
        };
      }
    }

    // If IQA Rejected: halt before CNN, mark strictly "Not Assessable", return HTTP 400 with record
    if (!iqa.accepted) {
      const rejectedRecord = {
        id: screeningId,
        patient_id: patient.id,
        eye_side: payload.eye_side,
        created_at: now,
        created_by: user.id,
        created_by_name: user.name,
        consent: {
          confirmed: true,
          confirmed_by: user.name,
          confirmed_by_id: user.id,
          confirmed_at: payload.consent_timestamp || now,
        },
        iqa,
        probabilities: null,
        triage: {
          ai_status: 'Not Assessable',
          risk_tier: 'Not Assessable',
          effective_status: 'Not Assessable',
          effective_tier: 'Not Assessable',
          overridden: false,
          override_details: null,
        },
        review: {
          status: 'Not Assessable',
          reviewer_id: null,
          reviewer_name: null,
          reviewed_at: null,
          clinical_notes: '',
          final_referral_decision: '',
          closed_at: null,
          closed_by: null,
        },
        model_versions: { iqa: 'U-Net v1.0.4', classifier: 'EfficientNet-B3 v1.2.0' },
        image_meta: {
          filename: file.name,
          size_bytes: file.size,
          mime_type: file.type || 'image/jpeg',
          source_type: payload.source_type || 'Smartphone 20D Capture',
          visual_seed: Math.floor(100 + Math.random() * 800),
          custom_data_url: payload.custom_data_url || null,
        },
      };

      db.screenings.unshift(rejectedRecord);
      appendAudit(db, {
        user,
        action: 'SCREENING_IQA_REJECTED',
        target_id: screeningId,
        status: '400 Bad Request',
        details: `IQA Gatekeeper halted ${patient.id} (${payload.eye_side}): ${iqa.code}`,
      });
      saveDB(db);

      throw createHttpError(400, iqa.code, iqa.instruction, {
        screening: enrichScreening(db, rejectedRecord),
      });
    }

    // Accepted -> Run CNN inference
    let probabilities;
    if (sim === 'HIGH_RISK_DR_GLAUCOMA') {
      probabilities = { DR: 86.8, Glaucoma: 78.4, AMD: 16.2, HR: 44.5 };
    } else if (sim === 'LOW_RISK_NSF') {
      probabilities = { DR: 9.4, Glaucoma: 11.2, AMD: 6.8, HR: 10.5 };
    } else {
      // Deterministic yet varied based on patient + eye
      const hashBase = (patient.id.charCodeAt(7) + (payload.eye_side === 'OS' ? 17 : 3)) % 100;
      probabilities = {
        DR: Number((18 + (hashBase % 68)).toFixed(1)),
        Glaucoma: Number((14 + ((hashBase * 3) % 62)).toFixed(1)),
        AMD: Number((8 + ((hashBase * 7) % 45)).toFixed(1)),
        HR: Number((12 + ((hashBase * 5) % 58)).toFixed(1)),
      };
    }

    const triageCalc = computeTriageFromProbs(probabilities, db.settings);
    const screening = {
      id: screeningId,
      patient_id: patient.id,
      eye_side: payload.eye_side,
      created_at: now,
      created_by: user.id,
      created_by_name: user.name,
      consent: {
        confirmed: true,
        confirmed_by: user.name,
        confirmed_by_id: user.id,
        confirmed_at: payload.consent_timestamp || now,
      },
      iqa,
      probabilities,
      triage: {
        ai_status: triageCalc.ai_status,
        risk_tier: triageCalc.risk_tier,
        effective_status: triageCalc.ai_status,
        effective_tier: triageCalc.risk_tier,
        overridden: false,
        override_details: null,
      },
      review: {
        status: 'Pending Specialist Review',
        reviewer_id: null,
        reviewer_name: null,
        reviewed_at: null,
        clinical_notes: '',
        final_referral_decision: '',
        closed_at: null,
        closed_by: null,
      },
      model_versions: { iqa: 'U-Net v1.0.4', classifier: 'EfficientNet-B3 v1.2.0' },
      image_meta: {
        filename: file.name,
        size_bytes: file.size,
        mime_type: file.type || 'image/jpeg',
        source_type: payload.source_type || 'Smartphone 20D Capture',
        visual_seed:
          sim === 'HIGH_RISK_DR_GLAUCOMA' ? 101 : sim === 'LOW_RISK_NSF' ? 301 : Math.floor(150 + Math.random() * 600),
        custom_data_url: payload.custom_data_url || null,
      },
    };

    db.screenings.unshift(screening);
    appendAudit(db, {
      user,
      action: 'SCREENING_CREATED',
      target_id: screeningId,
      status: '200 OK',
      details: `${patient.id} (${payload.eye_side}) IQA=${iqa.score}, Triage=${triageCalc.ai_status}`,
    });
    saveDB(db);

    return {
      status: 200,
      data: enrichScreening(db, screening),
    };
  },

  async getScreenings(token, filters = {}) {
    await delay(100);
    const db = loadDB();
    const user = authenticateRequest(db, token);

    let list = [...db.screenings];
    // Strict RBAC: Healthcare Worker sees ONLY own screenings
    if (user.role === ROLES.WORKER) {
      list = list.filter((s) => s.created_by === user.id);
    }

    let enriched = list.map((s) => enrichScreening(db, s));

    if (filters.queueOnly) {
      enriched = enriched.filter((s) => s.iqa.accepted && s.review.status !== 'Not Assessable');
    }
    if (filters.reviewStatus && filters.reviewStatus !== 'ALL') {
      enriched = enriched.filter((s) => s.review.status === filters.reviewStatus);
    }
    if (filters.eyeSide && filters.eyeSide !== 'ALL') {
      enriched = enriched.filter((s) => s.eye_side === filters.eyeSide);
    }
    if (filters.triageTier && filters.triageTier !== 'ALL') {
      enriched = enriched.filter((s) => s.triage.effective_tier === filters.triageTier);
    }
    if (filters.search) {
      const q = filters.search.trim().toLowerCase();
      enriched = enriched.filter(
        (s) =>
          s.patient_id.toLowerCase().includes(q) ||
          s.patient_name.toLowerCase().includes(q) ||
          s.id.toLowerCase().includes(q)
      );
    }
    if (filters.dateFrom) {
      const from = new Date(filters.dateFrom).getTime();
      enriched = enriched.filter((s) => new Date(s.created_at).getTime() >= from);
    }
    if (filters.dateTo) {
      const to = new Date(filters.dateTo).getTime() + 86400000;
      enriched = enriched.filter((s) => new Date(s.created_at).getTime() <= to);
    }

    enriched.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return { status: 200, data: enriched };
  },

  async getScreeningById(token, screeningId) {
    await delay(80);
    const db = loadDB();
    const user = authenticateRequest(db, token);
    const s = db.screenings.find((item) => item.id === screeningId);
    if (!s) {
      throw createHttpError(404, 'SCREENING_NOT_FOUND', `Screening ${screeningId} not found.`);
    }
    if (user.role === ROLES.WORKER && s.created_by !== user.id) {
      appendAudit(db, {
        user,
        action: 'RBAC_FORBIDDEN',
        target_id: screeningId,
        status: '403 Forbidden',
        details: 'Healthcare Worker attempted to view another worker screening',
      });
      saveDB(db);
      throw createHttpError(403, 'FORBIDDEN_SCREENING_SCOPE', 'You can only view screenings for your own patients.');
    }
    return {
      status: 200,
      data: enrichScreening(db, s),
    };
  },

  async submitSpecialistReview(token, screeningId, payload) {
    await delay(120);
    const db = loadDB();
    const user = authenticateRequest(db, token);
    requireRole(db, user, [ROLES.OPHTHALMOLOGIST], 'Submit Specialist Review / Override Triage', screeningId);

    const idx = db.screenings.findIndex((s) => s.id === screeningId);
    if (idx === -1) {
      throw createHttpError(404, 'SCREENING_NOT_FOUND', `Screening ${screeningId} not found.`);
    }
    const s = db.screenings[idx];
    if (!s.iqa.accepted) {
      throw createHttpError(400, 'NOT_ASSESSABLE_CASE', 'Cannot clinically review an IQA-rejected screening.');
    }

    const now = new Date().toISOString();
    let updatedTriage = { ...s.triage };

    if (payload.override_tier && payload.override_tier !== s.triage.effective_tier) {
      const statusMap = {
        High: 'Referral Recommended',
        Moderate: 'Moderate Risk - Monitor',
        Low: 'Low Risk - No Significant Finding',
      };
      const newStatus = statusMap[payload.override_tier] || payload.override_tier;
      updatedTriage = {
        ...s.triage,
        effective_status: newStatus,
        effective_tier: payload.override_tier,
        overridden: newStatus !== s.triage.ai_status,
        override_details: {
          original_status: s.triage.ai_status,
          new_status: newStatus,
          original_tier: s.triage.risk_tier,
          new_tier: payload.override_tier,
          overridden_by: user.id,
          overridden_by_name: user.name,
          overridden_at: now,
          reason: (payload.override_reason || payload.clinical_notes || 'Specialist clinical judgment').trim(),
        },
      };
      appendAudit(db, {
        user,
        action: 'TRIAGE_OVERRIDE',
        target_id: screeningId,
        status: '200 OK',
        details: `${s.triage.ai_status} -> ${newStatus}`,
      });
    }

    const closeCase = Boolean(payload.close_case);
    const updatedReview = {
      ...s.review,
      status: closeCase ? 'Closed' : 'Reviewed',
      reviewer_id: user.id,
      reviewer_name: user.name,
      reviewed_at: now,
      clinical_notes: (payload.clinical_notes ?? s.review.clinical_notes).trim(),
      final_referral_decision: (payload.final_referral_decision ?? s.review.final_referral_decision).trim(),
      closed_at: closeCase ? now : s.review.closed_at,
      closed_by: closeCase ? user.name : s.review.closed_by,
    };

    db.screenings[idx] = {
      ...s,
      triage: updatedTriage,
      review: updatedReview,
    };

    appendAudit(db, {
      user,
      action: closeCase ? 'CASE_CLOSED' : 'SPECIALIST_REVIEWED',
      target_id: screeningId,
      status: '200 OK',
      details: `${user.name} saved review (${updatedReview.status})`,
    });
    saveDB(db);

    return {
      status: 200,
      data: enrichScreening(db, db.screenings[idx]),
    };
  },

  async logReportDownload(token, screeningId, filename) {
    await delay(40);
    const db = loadDB();
    const user = authenticateRequest(db, token);
    appendAudit(db, {
      user,
      action: 'REPORT_DOWNLOADED',
      target_id: screeningId,
      status: '200 OK',
      details: `Exported standardized report ${filename}`,
    });
    saveDB(db);
    return { status: 200, data: { logged: true } };
  },

  // --- ADMIN ENDPOINTS ---
  async getUsers(token) {
    await delay(80);
    const db = loadDB();
    const user = authenticateRequest(db, token);
    requireRole(db, user, [ROLES.ADMIN], 'List Users');
    return { status: 200, data: db.users.map(sanitizeUser) };
  },

  async createUser(token, payload) {
    await delay(120);
    const db = loadDB();
    const admin = authenticateRequest(db, token);
    requireRole(db, admin, [ROLES.ADMIN], 'Create User Account');

    const errors = {};
    if (!payload.name || payload.name.trim().length < 2) errors.name = 'Full name is required.';
    if (!payload.email || !payload.email.includes('@')) errors.email = 'Valid email is required.';
    if (!payload.password || payload.password.length < 8) errors.password = 'Password must be at least 8 characters.';
    if (!Object.values(ROLES).includes(payload.role)) errors.role = 'Valid role is required.';
    if (db.users.some((u) => u.email.toLowerCase() === (payload.email || '').trim().toLowerCase())) {
      errors.email = 'An account with this email already exists.';
    }
    if (Object.keys(errors).length > 0) {
      throw createHttpError(422, 'VALIDATION_ERROR', 'User creation validation failed.', { field_errors: errors });
    }

    const newUser = {
      id: `usr_${Date.now().toString(36)}`,
      name: payload.name.trim(),
      email: payload.email.trim().toLowerCase(),
      passwordHash: hashPassword(payload.password),
      role: payload.role,
      facility: (payload.facility || 'RetiSight Clinic').trim(),
      active: true,
      created_at: new Date().toISOString(),
      last_login: null,
    };
    db.users.unshift(newUser);
    appendAudit(db, {
      user: admin,
      action: 'ACCOUNT_CREATED',
      target_id: newUser.id,
      status: '200 OK',
      details: `Created ${newUser.role} account for ${newUser.email}`,
    });
    saveDB(db);
    return { status: 200, data: sanitizeUser(newUser) };
  },

  async updateUser(token, userId, payload) {
    await delay(100);
    const db = loadDB();
    const admin = authenticateRequest(db, token);
    requireRole(db, admin, [ROLES.ADMIN], 'Update User Account', userId);

    const idx = db.users.findIndex((u) => u.id === userId);
    if (idx === -1) {
      throw createHttpError(404, 'USER_NOT_FOUND', 'User not found.');
    }
    const existing = db.users[idx];
    if (existing.id === admin.id && payload.active === false) {
      throw createHttpError(400, 'SELF_DEACTIVATE', 'Administrator cannot deactivate their own active account.');
    }

    const updated = {
      ...existing,
      name: payload.name !== undefined ? payload.name.trim() : existing.name,
      role: payload.role !== undefined ? payload.role : existing.role,
      facility: payload.facility !== undefined ? payload.facility.trim() : existing.facility,
      active: payload.active !== undefined ? Boolean(payload.active) : existing.active,
    };
    db.users[idx] = updated;
    appendAudit(db, {
      user: admin,
      action: 'ACCOUNT_UPDATED',
      target_id: userId,
      status: '200 OK',
      details: `Updated user ${updated.email} (Role: ${updated.role}, Active: ${updated.active})`,
    });
    saveDB(db);
    return { status: 200, data: sanitizeUser(updated) };
  },

  async getSettings(token) {
    await delay(60);
    const db = loadDB();
    authenticateRequest(db, token);
    return { status: 200, data: db.settings };
  },

  async updateSettings(token, newSettings) {
    await delay(100);
    const db = loadDB();
    const admin = authenticateRequest(db, token);
    requireRole(db, admin, [ROLES.ADMIN], 'Update System Settings');

    db.settings = {
      ...db.settings,
      ...newSettings,
      diseaseThresholds: {
        ...db.settings.diseaseThresholds,
        ...(newSettings.diseaseThresholds || {}),
      },
      tierCutoffs: {
        ...db.settings.tierCutoffs,
        ...(newSettings.tierCutoffs || {}),
      },
    };
    appendAudit(db, {
      user: admin,
      action: 'SETTINGS_UPDATED',
      target_id: 'SYSTEM_CONFIG',
      status: '200 OK',
      details: `Updated config (IQA>=${db.settings.iqaThreshold}, CLAHE=${db.settings.claheEnabled}, Fault=${db.settings.modelFaultSimulated})`,
    });
    saveDB(db);
    return { status: 200, data: db.settings };
  },

  async getAdminStats(token) {
    await delay(90);
    const db = loadDB();
    const admin = authenticateRequest(db, token);
    requireRole(db, admin, [ROLES.ADMIN], 'View System Statistics');

    const totalScreenings = db.screenings.length;
    const accepted = db.screenings.filter((s) => s.iqa.accepted);
    const rejected = db.screenings.filter((s) => !s.iqa.accepted);
    const referrals = accepted.filter((s) => s.triage.effective_tier === 'High');
    const pendingReviews = accepted.filter((s) => s.review.status === 'Pending Specialist Review');

    const rejectionBreakdown = {};
    rejected.forEach((r) => {
      const code = r.iqa.code || 'IQA_OTHER';
      rejectionBreakdown[code] = (rejectionBreakdown[code] || 0) + 1;
    });

    return {
      status: 200,
      data: {
        totalScreenings,
        acceptedCount: accepted.length,
        rejectedCount: rejected.length,
        rejectionBreakdown,
        referralsCount: referrals.length,
        pendingReviewsCount: pendingReviews.length,
        totalPatients: db.patients.length,
        activeUsers: db.users.filter((u) => u.active).length,
      },
    };
  },

  async getSystemHealth(token) {
    await delay(70);
    const db = loadDB();
    const admin = authenticateRequest(db, token);
    requireRole(db, admin, [ROLES.ADMIN], 'View System Monitoring');

    const fault = db.settings.modelFaultSimulated;
    return {
      status: 200,
      data: {
        timestamp: new Date().toISOString(),
        faultSimulated: fault,
        services: [
          {
            id: 'fastapi',
            name: 'FastAPI Gateway',
            status: 'Healthy',
            latencyMs: 24,
            version: 'FastAPI 0.115.0 / Uvicorn',
            detail: 'TLS 1.3 enforced, JWT middleware active',
          },
          {
            id: 'mongodb',
            name: 'MongoDB Clinical Store',
            status: 'Healthy',
            latencyMs: 11,
            version: 'MongoDB 7.0',
            detail: `${db.patients.length} patients, ${db.screenings.length} screenings indexed`,
          },
          {
            id: 'unet_iqa',
            name: 'U-Net IQA Gatekeeper',
            status: fault ? 'Offline' : 'Online',
            latencyMs: fault ? null : 142,
            version: 'U-Net v1.0.4',
            detail: fault ? 'Simulated model weight load fault active' : 'FOV localization & sharpness check ready',
          },
          {
            id: 'effnet_cnn',
            name: 'EfficientNet-B3 Multi-Label CNN',
            status: fault ? 'Offline' : 'Online',
            latencyMs: fault ? null : 318,
            version: 'EfficientNet-B3 v1.2.0',
            detail: fault ? 'Inference worker disconnected' : '4-head sigmoid + Grad-CAM engine ready',
          },
        ],
        resources: {
          cpuPercent: fault ? 12 : 34,
          ramUsedGb: fault ? 2.1 : 4.8,
          ramTotalGb: 8.0,
          gpuMode: 'CPU/ONNX Runtime Quantized FP16',
        },
      },
    };
  },

  async getAuditLogs(token, filters = {}) {
    await delay(80);
    const db = loadDB();
    const admin = authenticateRequest(db, token);
    requireRole(db, admin, [ROLES.ADMIN], 'View Immutable Audit Logs');

    let logs = [...db.auditLogs];
    if (filters.action && filters.action !== 'ALL') {
      logs = logs.filter((l) => l.action === filters.action);
    }
    if (filters.role && filters.role !== 'ALL') {
      logs = logs.filter((l) => l.role === filters.role);
    }
    if (filters.search) {
      const q = filters.search.trim().toLowerCase();
      logs = logs.filter(
        (l) =>
          l.user_email.toLowerCase().includes(q) ||
          l.user_name.toLowerCase().includes(q) ||
          l.target_id.toLowerCase().includes(q) ||
          l.details.toLowerCase().includes(q)
      );
    }
    return { status: 200, data: logs };
  },
};
