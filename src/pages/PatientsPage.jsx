import React, { useCallback, useEffect, useState } from 'react';
import {
  UserPlus,
  Search,
  Edit3,
  Camera,
  ShieldCheck,
  Info,
  AlertTriangle,
  Calendar,
  Phone,
  FileText,
  X,
  CheckCircle2,
} from 'lucide-react';
import { api } from '../services/api';
import { calculateAgeFromDOB } from '../utils/clinical';
import { useAuth } from '../context/AuthContext';

const EMPTY_FORM = {
  full_name: '',
  dob: '',
  gender: 'Female',
  phone: '',
  address: '',
  medical_history: '',
};

export default function PatientsPage({ onStartScreening }) {
  const { isWorker, isAdmin, user } = useAuth();
  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Modal state for Create / Edit
  const [formOpen, setFormOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [apiError, setApiError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');

  // Mandatory Informed Consent Gate Modal
  const [consentPatient, setConsentPatient] = useState(null);
  const [consentChecked, setConsentChecked] = useState(false);
  const [consentEye, setConsentEye] = useState('OD');
  const [consentTimestamp, setConsentTimestamp] = useState('');

  const loadPatients = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getPatients({ search, dateFrom, dateTo });
      setPatients(res.data);
    } catch (err) {
      setApiError(err?.response?.data?.message || 'Failed to load patients.');
    } finally {
      setLoading(false);
    }
  }, [search, dateFrom, dateTo]);

  useEffect(() => {
    loadPatients();
  }, [loadPatients]);

  const openCreateModal = () => {
    setEditingPatient(null);
    setFormData(EMPTY_FORM);
    setFieldErrors({});
    setApiError(null);
    setFormOpen(true);
  };

  const openEditModal = (patient) => {
    setEditingPatient(patient);
    setFormData({
      full_name: patient.full_name || '',
      dob: patient.dob || '',
      gender: patient.gender || 'Female',
      phone: patient.phone || '',
      address: patient.address || '',
      medical_history: patient.medical_history || '',
    });
    setFieldErrors({});
    setApiError(null);
    setFormOpen(true);
  };

  const validatePatientForm = () => {
    const errors = {};
    const name = (formData.full_name || '').trim();
    if (name.length < 2 || name.length > 120) {
      errors.full_name = 'Full name is required (2–120 characters).';
    } else if (/^\d+$/.test(name)) {
      errors.full_name = 'Full name cannot be numbers only.';
    }

    if (!formData.dob) {
      errors.dob = 'Date of birth is required.';
    } else {
      const dobDate = new Date(formData.dob);
      const today = new Date();
      if (Number.isNaN(dobDate.getTime())) {
        errors.dob = 'Enter a valid date of birth.';
      } else if (dobDate > today) {
        errors.dob = 'Date of birth cannot be in the future.';
      } else if (today.getFullYear() - dobDate.getFullYear() > 130) {
        errors.dob = 'Date of birth is out of valid range.';
      }
    }

    if (!['Female', 'Male', 'Other'].includes(formData.gender)) {
      errors.gender = 'Please select a valid gender.';
    }

    const phone = (formData.phone || '').trim();
    const digits = phone.replace(/\D/g, '');
    if (!/^[0-9+\-\s()]{7,20}$/.test(phone) || digits.length < 7 || digits.length > 15) {
      errors.phone = 'Valid contact phone number is required (7–15 digits).';
    }

    if ((formData.address || '').length > 300) {
      errors.address = 'Address must not exceed 300 characters.';
    }
    if ((formData.medical_history || '').length > 2000) {
      errors.medical_history = 'Medical history must not exceed 2000 characters.';
    }
    return errors;
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    setApiError(null);
    const clientErrors = validatePatientForm();
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      return;
    }
    setSaving(true);
    setFieldErrors({});
    try {
      if (editingPatient) {
        await api.updatePatient(editingPatient.id, formData);
        setToast(`Updated patient ${editingPatient.id}`);
      } else {
        const res = await api.createPatient(formData);
        setToast(`Registered patient ${res.data.id}`);
      }
      setFormOpen(false);
      loadPatients();
      setTimeout(() => setToast(''), 4000);
    } catch (err) {
      const status = err?.response?.status || 500;
      const data = err?.response?.data || {};
      if (status === 422 && data.field_errors) {
        setFieldErrors(data.field_errors);
      }
      setApiError(`HTTP ${status} (${data.error_code || 'ERROR'}): ${data.message || 'Validation failed.'}`);
    } finally {
      setSaving(false);
    }
  };

  const openConsentModal = (patient) => {
    setConsentPatient(patient);
    setConsentChecked(false);
    setConsentEye('OD');
    setConsentTimestamp(new Date().toISOString());
  };

  const handleConfirmConsentAndStart = () => {
    if (!consentChecked || !consentPatient) return;
    const confirmedAt = new Date().toISOString();
    onStartScreening({
      patient: consentPatient,
      eyeSide: consentEye,
      consent: {
        confirmed: true,
        confirmed_by: user.name,
        confirmed_by_id: user.id,
        confirmed_at: confirmedAt,
      },
    });
    setConsentPatient(null);
  };

  const derivedAge = calculateAgeFromDOB(formData.dob);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Patient Registry &amp; Informed Consent</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {isWorker
              ? 'Manage your clinic patients and record mandatory informed consent prior to fundus capture.'
              : 'Administrator patient oversight across all clinic workers.'}
          </p>
        </div>

        {isWorker && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold shadow-sm transition cursor-pointer shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            Register Patient
          </button>
        )}
      </div>

      {/* Pseudonymous ID Notice */}
      <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-xs sm:text-sm flex items-start gap-2.5">
        <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
        <div>
          <strong>Pseudonymous ID Policy:</strong> Patient identifiers (e.g.,{' '}
          <code className="bg-white/80 px-1.5 py-0.5 rounded border border-sky-200 text-xs">RS-PT-XXXXXX</code>) are
          auto-generated without embedded names or PII.{' '}
          <span className="italic">Pseudonymous ID (linkable to patient record; not anonymous).</span>
        </div>
      </div>

      {toast && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Search & Date Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-6">
            <label htmlFor="patient-search" className="block text-xs font-semibold text-slate-600 mb-1">
              Search by Pseudonymous ID, Full Name, or Phone
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="patient-search"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="RS-PT-104821 or patient name..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div className="sm:col-span-3">
            <label htmlFor="pt-date-from" className="block text-xs font-semibold text-slate-600 mb-1">
              Registered From
            </label>
            <input
              id="pt-date-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="sm:col-span-3">
            <label htmlFor="pt-date-to" className="block text-xs font-semibold text-slate-600 mb-1">
              Registered To
            </label>
            <input
              id="pt-date-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
        </div>
      </div>

      {/* Patient Cards (Mobile-first) & Desktop Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading patient records...</div>
        ) : patients.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No patients match the current search/date filters.
          </div>
        ) : (
          <>
            {/* Mobile List */}
            <div className="divide-y divide-slate-200 md:hidden">
              {patients.map((pt) => (
                <div key={pt.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="inline-block font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200">
                        {pt.id}
                      </span>
                      <h3 className="font-bold text-slate-900 mt-1">{pt.full_name}</h3>
                      <p className="text-xs text-slate-600">
                        {pt.age} yrs • {pt.gender} • DOB {pt.dob}
                      </p>
                    </div>
                    <span className="text-xs font-semibold px-2 py-1 rounded-lg bg-teal-50 text-teal-800 border border-teal-200">
                      {pt.screening_count} scans
                    </span>
                  </div>

                  {pt.medical_history && (
                    <p className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                      {pt.medical_history}
                    </p>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(pt)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    {isWorker && (
                      <button
                        type="button"
                        onClick={() => openConsentModal(pt)}
                        className="flex-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        Consent &amp; Screen
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600 uppercase tracking-wider">
                    <th className="py-3 px-4">Pseudonymous ID</th>
                    <th className="py-3 px-4">Patient</th>
                    <th className="py-3 px-4">DOB / Age</th>
                    <th className="py-3 px-4">Contact</th>
                    <th className="py-3 px-4">Medical History</th>
                    {isAdmin && <th className="py-3 px-4">Registered By</th>}
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {patients.map((pt) => (
                    <tr key={pt.id} className="hover:bg-slate-50/70 transition">
                      <td className="py-3.5 px-4 align-top">
                        <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 border border-slate-200">
                          {pt.id}
                        </span>
                        <div className="text-[11px] text-slate-500 mt-1">{pt.screening_count} screening(s)</div>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <div className="font-bold text-slate-900">{pt.full_name}</div>
                        <div className="text-xs text-slate-500">{pt.gender}</div>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <div className="font-semibold text-slate-800">{pt.age} yrs</div>
                        <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                          <Calendar className="w-3 h-3" />
                          {pt.dob}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <div className="text-xs text-slate-800 flex items-center gap-1">
                          <Phone className="w-3 h-3 text-slate-400" />
                          {pt.phone}
                        </div>
                        <div className="text-xs text-slate-500 max-w-[200px] truncate mt-0.5">{pt.address}</div>
                      </td>
                      <td className="py-3.5 px-4 align-top max-w-xs">
                        <div className="text-xs text-slate-700 line-clamp-2 flex items-start gap-1">
                          <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                          <span>{pt.medical_history || 'None recorded'}</span>
                        </div>
                      </td>
                      {isAdmin && (
                        <td className="py-3.5 px-4 align-top text-xs text-slate-600">{pt.created_by_name}</td>
                      )}
                      <td className="py-3.5 px-4 align-top text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditModal(pt)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          {isWorker && (
                            <button
                              type="button"
                              onClick={() => openConsentModal(pt)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold shadow-xs cursor-pointer"
                            >
                              <Camera className="w-3.5 h-3.5" />
                              Screen Eye
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Register / Edit Patient Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {editingPatient ? `Update Patient ${editingPatient.id}` : 'Register New Patient'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editingPatient
                    ? 'Pseudonymous ID remains immutable.'
                    : 'Auto-generates pseudonymous ID (RS-PT-XXXXXX); linkable to record, not anonymous.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {apiError && (
              <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{apiError}</span>
              </div>
            )}

            <form onSubmit={handleFormSubmit} noValidate className="mt-4 space-y-4">
              <div>
                <label htmlFor="pt-name" className="block text-xs font-bold text-slate-700 mb-1">
                  Full Name *
                </label>
                <input
                  id="pt-name"
                  type="text"
                  value={formData.full_name}
                  onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                  placeholder="e.g., Kavita Deshpande"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                {fieldErrors.full_name && (
                  <p className="text-xs text-rose-600 mt-1">{fieldErrors.full_name}</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pt-dob" className="block text-xs font-bold text-slate-700 mb-1">
                    Date of Birth * (Age auto-derived)
                  </label>
                  <input
                    id="pt-dob"
                    type="date"
                    value={formData.dob}
                    onChange={(e) => setFormData({ ...formData, dob: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                  {fieldErrors.dob && <p className="text-xs text-rose-600 mt-1">{fieldErrors.dob}</p>}
                  <div className="text-xs text-teal-800 font-semibold mt-1">
                    Calculated Age: {derivedAge !== null ? `${derivedAge} years` : 'Select DOB'}
                  </div>
                </div>

                <div>
                  <label htmlFor="pt-gender" className="block text-xs font-bold text-slate-700 mb-1">
                    Gender *
                  </label>
                  <select
                    id="pt-gender"
                    value={formData.gender}
                    onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Other">Other</option>
                  </select>
                  {fieldErrors.gender && <p className="text-xs text-rose-600 mt-1">{fieldErrors.gender}</p>}
                </div>
              </div>

              <div>
                <label htmlFor="pt-phone" className="block text-xs font-bold text-slate-700 mb-1">
                  Contact Phone *
                </label>
                <input
                  id="pt-phone"
                  type="tel"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  placeholder="+91 98230 00000"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                {fieldErrors.phone && <p className="text-xs text-rose-600 mt-1">{fieldErrors.phone}</p>}
              </div>

              <div>
                <label htmlFor="pt-address" className="block text-xs font-bold text-slate-700 mb-1">
                  Address
                </label>
                <input
                  id="pt-address"
                  type="text"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  placeholder="Village / Street, District, State"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                {fieldErrors.address && <p className="text-xs text-rose-600 mt-1">{fieldErrors.address}</p>}
              </div>

              <div>
                <label htmlFor="pt-history" className="block text-xs font-bold text-slate-700 mb-1">
                  Relevant Medical / Ocular History
                </label>
                <textarea
                  id="pt-history"
                  rows={3}
                  value={formData.medical_history}
                  onChange={(e) => setFormData({ ...formData, medical_history: e.target.value })}
                  placeholder="Diabetes duration, hypertension, glaucoma family history, visual symptoms..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                {fieldErrors.medical_history && (
                  <p className="text-xs text-rose-600 mt-1">{fieldErrors.medical_history}</p>
                )}
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold shadow-xs disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving...' : editingPatient ? 'Save Changes' : 'Register Patient'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mandatory Informed Consent Gate Modal */}
      {consentPatient && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-teal-100 text-teal-800">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Mandatory Informed Consent Gate</h2>
                  <p className="text-xs text-slate-500">
                    Required before retinal imaging for <strong className="font-mono">{consentPatient.id}</strong> (
                    {consentPatient.full_name})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConsentPatient(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-2 leading-relaxed">
              <p>
                <strong>Screening Disclosure:</strong> The patient has been informed that RetiSight captures retinal
                fundus images using a smartphone + 20D lens (ISO 15004-2 optical safety compliant) and performs
                AI-assisted triage screening for DR, Glaucoma, AMD, and Hypertensive Retinopathy.
              </p>
              <p>
                The patient understands that AI output is <strong>screening support only</strong>, not a medical
                diagnosis, and images are stored pseudonymously under <strong className="font-mono">{consentPatient.id}</strong>{' '}
                for specialist teleophthalmology review.
              </p>
            </div>

            <div className="mt-4">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Target Eye for This Session (1 Session = 1 Eye)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConsentEye('OD')}
                  className={`py-2 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                    consentEye === 'OD'
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  OD — Right Eye
                </button>
                <button
                  type="button"
                  onClick={() => setConsentEye('OS')}
                  className={`py-2 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                    consentEye === 'OS'
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  OS — Left Eye
                </button>
              </div>
            </div>

            <label className="mt-4 flex items-start gap-3 p-3.5 rounded-xl border border-teal-200 bg-teal-50/60 cursor-pointer">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-teal-700 rounded cursor-pointer"
              />
              <span className="text-xs sm:text-sm font-semibold text-slate-900">
                I confirm that verbal/written informed consent has been obtained from the patient (or legal guardian)
                prior to retinal image capture.
              </span>
            </label>

            <div className="mt-3 text-[11px] text-slate-500 flex flex-wrap justify-between gap-2">
              <span>Confirming User: <strong>{user?.name}</strong></span>
              <span>Timestamp: {new Date(consentTimestamp).toLocaleString()}</span>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConsentPatient(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!consentChecked}
                onClick={handleConfirmConsentAndStart}
                className="px-5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold shadow-xs disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                Proceed to Eye Capture →
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
