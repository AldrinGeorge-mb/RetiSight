import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  FileText,
  Sliders,
  Eye,
  Stethoscope,
  CheckCircle2,
  ShieldCheck,
  Info,
  Lock,
} from 'lucide-react';
import FundusCanvas from '../components/FundusCanvas';
import RiskBadge from '../components/RiskBadge';
import ReportModal from '../components/ReportModal';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

const DISEASE_META = [
  { key: 'DR', label: 'Diabetic Retinopathy (DR)' },
  { key: 'Glaucoma', label: 'Glaucoma' },
  { key: 'AMD', label: 'Age-Related Macular Degeneration (AMD)' },
  { key: 'HR', label: 'Hypertensive Retinopathy (HR)' },
];

export default function ResultsPage({
  screening: initialScreening,
  onBack,
  onScreenOtherEye,
  onScreeningUpdated,
}) {
  const { isWorker, isOphthalmologist, settings } = useAuth();
  const [screening, setScreening] = useState(initialScreening);
  const [reportOpen, setReportOpen] = useState(false);

  // Dark-room FundusCanvas Controls
  const [viewMode, setViewMode] = useState('clahe'); // 'raw' | 'cropped' | 'clahe'
  const [gradCamOn, setGradCamOn] = useState(true);
  const [gradCamOpacity, setGradCamOpacity] = useState(65);
  const [activeDisease, setActiveDisease] = useState('DR');

  // Specialist Review Form (Ophthalmologist only)
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [overrideTier, setOverrideTier] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [referralDecision, setReferralDecision] = useState('');
  const [savingReview, setSavingReview] = useState(false);
  const [reviewBanner, setReviewBanner] = useState(null);

  useEffect(() => {
    setScreening(initialScreening);
    if (initialScreening) {
      setClinicalNotes(initialScreening.review?.clinical_notes || '');
      setOverrideTier(initialScreening.triage?.effective_tier || 'Low');
      setOverrideReason(initialScreening.triage?.override_details?.reason || '');
      setReferralDecision(initialScreening.review?.final_referral_decision || '');
      if (initialScreening.probabilities) {
        const top = Object.entries(initialScreening.probabilities).sort((a, b) => b[1] - a[1])[0][0];
        setActiveDisease(top);
      }
      setReviewBanner(null);
    }
  }, [initialScreening]);

  if (!screening) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
        <p className="text-sm text-slate-600">No screening selected.</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-4 px-4 py-2 rounded-xl bg-teal-700 text-white text-sm font-semibold cursor-pointer"
        >
          Back
        </button>
      </div>
    );
  }

  const getDiseaseRiskTier = (prob, key) => {
    const highCut = settings?.tierCutoffs?.high ?? 70;
    const diseaseThresh = settings?.diseaseThresholds?.[key] ?? 50;
    const modCut = settings?.tierCutoffs?.moderate ?? 35;
    if (prob >= highCut) return 'High';
    if (prob >= diseaseThresh || prob >= modCut) return 'Moderate';
    return 'Low';
  };

  const anyDiseaseAboveThreshold =
    screening.probabilities &&
    DISEASE_META.some(
      (d) => screening.probabilities[d.key] >= (settings?.diseaseThresholds?.[d.key] ?? 50)
    );

  const handleSaveReview = async (closeCase = false) => {
    setReviewBanner(null);
    if (clinicalNotes.length > 2000) {
      setReviewBanner({ type: 'error', text: 'Clinical notes must not exceed 2000 characters.' });
      return;
    }
    if (referralDecision.length > 300) {
      setReviewBanner({ type: 'error', text: 'Final referral decision must not exceed 300 characters.' });
      return;
    }
    const isOverriding = overrideTier !== screening.triage.effective_tier;
    if (isOverriding && !overrideReason.trim() && !clinicalNotes.trim()) {
      setReviewBanner({
        type: 'error',
        text: 'Please provide an override justification or clinical note when changing the triage tier.',
      });
      return;
    }
    setSavingReview(true);
    try {
      const res = await api.submitSpecialistReview(screening.id, {
        clinical_notes: clinicalNotes,
        override_tier: overrideTier,
        override_reason: overrideReason,
        final_referral_decision: referralDecision,
        close_case: closeCase,
      });
      setScreening(res.data);
      if (onScreeningUpdated) onScreeningUpdated(res.data);
      setReviewBanner({
        type: 'success',
        text: closeCase
          ? 'Specialist review saved and case marked Closed (audit logged).'
          : 'Specialist review and triage decision saved (audit logged).',
      });
    } catch (err) {
      setReviewBanner({
        type: 'error',
        text: err?.response?.data?.message || 'Failed to save specialist review.',
      });
    } finally {
      setSavingReview(false);
    }
  };

  const otherEye = screening.eye_side === 'OD' ? 'OS' : 'OD';

  return (
    <div className="space-y-5">
      {/* Top Back & Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {isWorker && onScreenOtherEye && (
            <button
              type="button"
              onClick={() => onScreenOtherEye(screening, otherEye)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-900 text-xs sm:text-sm font-semibold cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              Screen Other Eye ({otherEye})
            </button>
          )}
          <button
            type="button"
            onClick={() => setReportOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-semibold shadow-xs cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            PDF Report Preview
          </button>
        </div>
      </div>

      {/* Permanent Non-Dismissible Disclaimer Banner */}
      <div
        role="note"
        className="p-3.5 sm:p-4 rounded-2xl bg-amber-50 border-2 border-amber-300 text-amber-950 text-xs sm:text-sm flex items-start gap-3"
      >
        <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <strong>Screening Support Only:</strong> AI predictions, triage tiers, and Grad-CAM heatmaps are assistive
          visualizations, not a medical diagnosis or confirmed lesion locations. Must be reviewed by a qualified
          ophthalmologist.
        </div>
      </div>

      {/* Header Metadata Card */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-extrabold px-2.5 py-1 rounded-lg bg-slate-900 text-white">
                {screening.patient_id}
              </span>
              <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-teal-50 text-teal-900 border border-teal-200">
                {screening.eye_side === 'OD' ? 'OD — Right Eye' : 'OS — Left Eye'}
              </span>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
                {screening.review.status}
              </span>
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 pt-1">
              {screening.patient_name}{' '}
              <span className="text-sm font-normal text-slate-500">
                ({screening.patient_age ?? '-'} yrs • {screening.patient_gender})
              </span>
            </h1>
            <div className="text-xs text-slate-500 flex flex-wrap gap-x-4 gap-y-1">
              <span>Captured: {new Date(screening.created_at).toLocaleString()}</span>
              <span>Session: {screening.id}</span>
              <span>
                IQA: <strong>{screening.iqa.score}/100</strong> ({screening.iqa.code})
              </span>
            </div>
          </div>

          <div className="flex flex-col items-start md:items-end gap-2">
            <RiskBadge tier={screening.triage.effective_tier} label={screening.triage.effective_status} />
            <div className="text-[11px] font-mono text-slate-500 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200">
              IQA: {screening.model_versions.iqa} | Classifier: {screening.model_versions.classifier}
            </div>
          </div>
        </div>

        {/* Override Comparison Indicator */}
        {screening.triage.overridden && screening.triage.override_details && (
          <div className="mt-4 p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs sm:text-sm text-indigo-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold">Triage Override Recorded:</span> Original AI Status:{' '}
              <span className="line-through opacity-75">{screening.triage.override_details.original_status}</span> →{' '}
              <strong>Overridden Specialist Status: {screening.triage.override_details.new_status}</strong>
              <p className="text-xs text-indigo-800 mt-0.5">
                Reason: {screening.triage.override_details.reason}
              </p>
            </div>
            <div className="text-[11px] text-indigo-700 shrink-0">
              {screening.triage.override_details.overridden_by_name} •{' '}
              {new Date(screening.triage.override_details.overridden_at).toLocaleString()}
            </div>
          </div>
        )}
      </section>

      {/* Main Split: Dark-Room Grad-CAM Viewport + Probabilities / Specialist Review */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Dark-Room FundusCanvas */}
        <section className="lg:col-span-6 bg-[#0B1120] text-slate-100 rounded-2xl border border-slate-800 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold flex items-center gap-2 text-white">
              <Eye className="w-4 h-4 text-teal-400" />
              Dark-Room Fundus &amp; Grad-CAM Viewport
            </h2>
            <div className="flex rounded-xl bg-slate-900 p-1 border border-slate-800 text-xs">
              {[
                { id: 'raw', label: 'Raw' },
                { id: 'cropped', label: 'Cropped (FOV)' },
                { id: 'clahe', label: 'CLAHE-Enhanced' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setViewMode(m.id)}
                  className={`px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer ${
                    viewMode === m.id ? 'bg-teal-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-center">
            <FundusCanvas
              screening={screening}
              viewMode={viewMode}
              gradCamOn={gradCamOn && screening.iqa.accepted}
              gradCamOpacity={gradCamOpacity}
              activeDisease={activeDisease}
              width={460}
              height={460}
            />
          </div>

          {/* Grad-CAM Controls */}
          {screening.iqa.accepted ? (
            <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gradCamOn}
                    onChange={(e) => setGradCamOn(e.target.checked)}
                    className="w-4 h-4 accent-teal-500 rounded cursor-pointer"
                  />
                  <span>Grad-CAM Overlay {gradCamOn ? 'ON' : 'OFF'}</span>
                </label>

                <div className="flex items-center gap-2 flex-1 max-w-xs">
                  <Sliders className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                  <span className="text-[11px] text-slate-400 shrink-0">Opacity</span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={gradCamOpacity}
                    disabled={!gradCamOn}
                    onChange={(e) => setGradCamOpacity(Number(e.target.value))}
                    className="w-full accent-teal-500 cursor-pointer"
                  />
                  <span className="text-xs font-mono w-9 text-right">{gradCamOpacity}%</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-400 mr-1">Heatmap Target:</span>
                {DISEASE_META.map((d) => (
                  <button
                    key={d.key}
                    type="button"
                    disabled={!gradCamOn}
                    onClick={() => setActiveDisease(d.key)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer disabled:opacity-40 ${
                      activeDisease === d.key
                        ? 'bg-teal-600 border-teal-400 text-white'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {d.key} ({screening.probabilities[d.key].toFixed(0)}%)
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-400">
              Grad-CAM unavailable: Image was halted by the IQA Gatekeeper ({screening.iqa.code}).
            </div>
          )}

          {/* Dedicated Heatmap Disclaimer */}
          <p className="text-[11px] text-slate-400 leading-relaxed border-t border-slate-800 pt-3">
            <strong>Explainability Notice:</strong> Grad-CAM heatmaps show spatial model attention for the selected
            disease head ({activeDisease}). Warm/red regions indicate higher gradient saliency and are{' '}
            <em>not confirmed anatomical lesion boundaries</em>.
          </p>
        </section>

        {/* Right: Probabilities + Consent + Specialist Review */}
        <div className="lg:col-span-6 space-y-5">
          {/* 4 Independent Sigmoid Probabilities */}
          <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">AI Multi-Label Probabilities (0–100%)</h2>
              <span className="text-[11px] text-slate-500">4 independent sigmoid heads</span>
            </div>

            {screening.iqa.accepted && screening.probabilities ? (
              <div className="space-y-3.5">
                {DISEASE_META.map((d) => {
                  const prob = screening.probabilities[d.key];
                  const threshold = settings?.diseaseThresholds?.[d.key] ?? 50;
                  const tier = getDiseaseRiskTier(prob, d.key);
                  const barColor =
                    tier === 'High' ? 'bg-rose-600' : tier === 'Moderate' ? 'bg-amber-500' : 'bg-emerald-600';

                  return (
                    <div key={d.key} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs sm:text-sm font-semibold text-slate-800">{d.label}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-xs sm:text-sm font-mono font-bold text-slate-900">
                            {prob.toFixed(1)}%
                          </span>
                          <RiskBadge tier={tier} size="sm" />
                        </div>
                      </div>
                      <div className="relative h-3 rounded-full bg-slate-100 overflow-visible border border-slate-200">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                          style={{ width: `${Math.min(100, Math.max(0, prob))}%` }}
                        />
                        {/* Threshold marker */}
                        <div
                          title={`Configured threshold: ${threshold}%`}
                          className="absolute -top-1 -bottom-1 w-0.5 bg-slate-900 z-10"
                          style={{ left: `${threshold}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[10px] text-slate-500">
                        <span>0%</span>
                        <span>Threshold: {threshold}%</span>
                        <span>100%</span>
                      </div>
                    </div>
                  );
                })}

                {/* Low Risk / No Significant Finding Notice */}
                {!anyDiseaseAboveThreshold && screening.triage.effective_tier === 'Low' && (
                  <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                      No Significant Finding
                    </div>
                    <p>
                      A Low-risk or No Significant Finding result does not rule out disease. Clinical correlation and
                      routine eye exams remain essential.
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-100 border border-slate-300 text-xs sm:text-sm text-slate-800 space-y-2">
                <div className="font-bold">Not Assessable ({screening.iqa.code})</div>
                <p>{screening.iqa.instruction || screening.iqa.reason}</p>
              </div>
            )}
          </section>

          {/* Informed Consent Audit Record */}
          <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 text-xs text-slate-700 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-slate-900">Informed Consent Verified</div>
              <p className="mt-0.5">
                Confirmed by <strong>{screening.consent?.confirmed_by}</strong> on{' '}
                {screening.consent?.confirmed_at ? new Date(screening.consent.confirmed_at).toLocaleString() : '-'}
              </p>
            </div>
          </section>

          {/* Specialist Review Panel (Editable for Ophthalmologist, Read-only for Worker/Admin) */}
          <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Stethoscope className="w-4 h-4 text-indigo-700" />
                Specialist Teleophthalmology Review
              </h2>
              {!isOphthalmologist && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                  <Lock className="w-3 h-3" />
                  Read-Only
                </span>
              )}
            </div>

            {reviewBanner && (
              <div
                className={`p-3 rounded-xl text-xs font-medium border ${
                  reviewBanner.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                {reviewBanner.text}
              </div>
            )}

            {isOphthalmologist && screening.iqa.accepted ? (
              <div className="space-y-3.5">
                <div>
                  <label htmlFor="sp-notes" className="block text-xs font-bold text-slate-700 mb-1">
                    Clinical Notes &amp; Fundus Interpretation
                  </label>
                  <textarea
                    id="sp-notes"
                    rows={3}
                    value={clinicalNotes}
                    onChange={(e) => setClinicalNotes(e.target.value)}
                    placeholder="Document optic disc CDR, macular findings, vessel caliber, microaneurysms..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="sp-override" className="block text-xs font-bold text-slate-700 mb-1">
                      Triage Status (Override if needed)
                    </label>
                    <select
                      id="sp-override"
                      value={overrideTier}
                      onChange={(e) => setOverrideTier(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    >
                      <option value="High">Referral Recommended (High Risk)</option>
                      <option value="Moderate">Moderate Risk - Monitor</option>
                      <option value="Low">Low Risk - No Significant Finding</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="sp-decision" className="block text-xs font-bold text-slate-700 mb-1">
                      Final Referral Decision
                    </label>
                    <input
                      id="sp-decision"
                      type="text"
                      value={referralDecision}
                      onChange={(e) => setReferralDecision(e.target.value)}
                      placeholder="e.g., Refer Retina Clinic within 14 days"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                  </div>
                </div>

                {overrideTier !== screening.triage.ai_status && overrideTier !== screening.triage.risk_tier && (
                  <div>
                    <label htmlFor="sp-override-reason" className="block text-xs font-bold text-indigo-800 mb-1">
                      Override Justification (Logged to Audit Trail)
                    </label>
                    <input
                      id="sp-override-reason"
                      type="text"
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder="Clinical reason for overriding AI triage..."
                      className="w-full px-3 py-2 rounded-xl border border-indigo-300 bg-indigo-50/40 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                  </div>
                )}

                <div className="pt-1 flex flex-wrap gap-2 justify-end">
                  <button
                    type="button"
                    disabled={savingReview}
                    onClick={() => handleSaveReview(false)}
                    className="px-4 py-2 rounded-xl border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50"
                  >
                    Save Review
                  </button>
                  <button
                    type="button"
                    disabled={savingReview}
                    onClick={() => handleSaveReview(true)}
                    className="px-4 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs sm:text-sm font-bold shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    Save &amp; Close Case
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2 text-xs sm:text-sm text-slate-700">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Info className="w-4 h-4 text-slate-400" />
                  <span>
                    Status: <strong>{screening.review.status}</strong>
                    {screening.review.reviewer_name && ` • Reviewed by ${screening.review.reviewer_name}`}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="font-bold text-xs text-slate-600 uppercase">Clinical Notes</div>
                  <p className="mt-1 text-slate-800">
                    {screening.review.clinical_notes || 'Pending ophthalmologist evaluation.'}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="font-bold text-xs text-slate-600 uppercase">Final Referral Decision</div>
                  <p className="mt-1 text-slate-800">
                    {screening.review.final_referral_decision || 'Pending specialist decision.'}
                  </p>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Standardized ReportLab-style PDF Preview Modal */}
      {reportOpen && <ReportModal screening={screening} settings={settings} onClose={() => setReportOpen(false)} />}
    </div>
  );
}
