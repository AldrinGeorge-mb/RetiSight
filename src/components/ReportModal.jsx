import React from 'react';
import { Printer, X, FileCheck2, AlertTriangle } from 'lucide-react';
import FundusCanvas from './FundusCanvas';
import RiskBadge from './RiskBadge';
import { api } from '../services/api';

function getTopDisease(probs) {
  if (!probs) return 'DR';
  return Object.entries(probs).sort((a, b) => b[1] - a[1])[0][0];
}

export default function ReportModal({ screening, settings, onClose }) {
  if (!screening) return null;

  const filename = `RetiSight_Report_${screening.patient_id}_${screening.eye_side}.pdf`;
  const formattedDate = new Date(screening.created_at).toLocaleString();
  const topDisease = getTopDisease(screening.probabilities);

  const handlePrintDownload = async () => {
    try {
      await api.logReportDownload(screening.id, filename);
    } catch {
      // ignore audit failure in print flow
    }
    const prevTitle = document.title;
    document.title = filename.replace(/\.pdf$/i, '');
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  };

  const diseases = [
    { key: 'DR', name: 'Diabetic Retinopathy (DR)' },
    { key: 'Glaucoma', name: 'Glaucoma (Optic Neuropathy)' },
    { key: 'AMD', name: 'Age-Related Macular Degeneration (AMD)' },
    { key: 'HR', name: 'Hypertensive Retinopathy (HR)' },
  ];

  const getDiseaseTier = (prob, key) => {
    const highCut = settings?.tierCutoffs?.high ?? 70;
    const modCut = settings?.diseaseThresholds?.[key] ?? 50;
    if (prob >= highCut) return 'High';
    if (prob >= modCut || prob >= (settings?.tierCutoffs?.moderate ?? 35)) return 'Moderate';
    return 'Low';
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-xs overflow-y-auto p-3 sm:p-6 print:p-0 print:bg-white print:static"
      role="dialog"
      aria-modal="true"
    >
      {/* Modal Action Toolbar (hidden when printing) */}
      <div className="max-w-4xl mx-auto mb-3 bg-slate-900 text-white rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-lg no-print">
        <div className="flex items-center gap-2.5 min-w-0">
          <FileCheck2 className="w-5 h-5 text-teal-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-bold truncate">Standardized Clinical Screening Report Preview</div>
            <div className="text-xs text-slate-400 font-mono truncate">{filename}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrintDownload}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs sm:text-sm font-bold shadow-xs transition cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Download / Print PDF
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
            aria-label="Close report preview"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* ReportLab-Style Printable Document */}
      <article className="print-report-root max-w-4xl mx-auto bg-white rounded-2xl shadow-2xl border border-slate-200 p-6 sm:p-10 text-slate-900 space-y-6">
        {/* Page 1 Header */}
        <header className="border-b-2 border-slate-900 pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <div className="text-xl font-extrabold tracking-tight text-slate-900">
              RetiSight Clinical Screening Report
            </div>
            <div className="text-xs text-slate-600">
              Smartphone 20D Fundus Imaging &amp; AI-Assisted Multi-Retinal Triage
            </div>
          </div>
          <div className="text-left sm:text-right text-xs">
            <div className="font-mono font-bold text-slate-900">
              Patient ID: {screening.patient_id} • Eye: {screening.eye_side}
            </div>
            <div className="text-slate-600">Screening Date: {formattedDate}</div>
            <div className="text-slate-500 font-mono">Session ID: {screening.id}</div>
          </div>
        </header>

        {/* Mandatory Disclaimer */}
        <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 text-xs flex items-start gap-2 print-avoid-break">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <strong>SCREENING SUPPORT ONLY:</strong> AI predictions, triage tiers, and Grad-CAM heatmaps are assistive
            visualizations, not a medical diagnosis or confirmed lesion locations. Must be reviewed by a qualified
            ophthalmologist.
          </div>
        </div>

        {/* Demographics & Session Metadata */}
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs border border-slate-300 rounded-xl p-4 print-avoid-break">
          <div className="space-y-1.5">
            <h3 className="font-bold uppercase tracking-wider text-slate-500 text-[11px]">Patient Demographics</h3>
            <div>
              <strong>Pseudonymous ID:</strong> <span className="font-mono">{screening.patient_id}</span>
            </div>
            <div>
              <strong>Patient Name:</strong> {screening.patient_name}
            </div>
            <div>
              <strong>Age / Gender:</strong> {screening.patient_age ?? '-'} yrs / {screening.patient_gender} (DOB:{' '}
              {screening.patient_dob || '-'})
            </div>
            <div>
              <strong>History:</strong> {screening.patient_medical_history || 'None recorded'}
            </div>
          </div>
          <div className="space-y-1.5">
            <h3 className="font-bold uppercase tracking-wider text-slate-500 text-[11px]">Acquisition &amp; Consent</h3>
            <div>
              <strong>Eye Screened:</strong> {screening.eye_side === 'OD' ? 'OD (Right Eye)' : 'OS (Left Eye)'}
            </div>
            <div>
              <strong>IQA Gatekeeper Score:</strong> {screening.iqa.score} / 100 ({screening.iqa.code})
            </div>
            <div>
              <strong>Consent Confirmed By:</strong> {screening.consent?.confirmed_by} (
              {screening.consent?.confirmed_at ? new Date(screening.consent.confirmed_at).toLocaleString() : '-'})
            </div>
            <div>
              <strong>Models:</strong> IQA: {screening.model_versions.iqa} | Classifier:{' '}
              {screening.model_versions.classifier}
            </div>
          </div>
        </section>

        {/* Triage Summary & Override Indicator */}
        <section className="border border-slate-300 rounded-xl p-4 space-y-2.5 print-avoid-break">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Overall Triage &amp; Specialist Status
            </h3>
            <RiskBadge tier={screening.triage.effective_tier} label={screening.triage.effective_status} />
          </div>

          {screening.triage.overridden && screening.triage.override_details && (
            <div className="p-2.5 rounded-lg bg-indigo-50 border border-indigo-200 text-xs text-indigo-950 space-y-1">
              <div className="font-bold">Triage Override Applied by Ophthalmologist</div>
              <div>
                <strong>Original AI Status:</strong> {screening.triage.override_details.original_status} →{' '}
                <strong>Overridden Specialist Status:</strong> {screening.triage.override_details.new_status}
              </div>
              <div className="text-indigo-800">
                By {screening.triage.override_details.overridden_by_name} on{' '}
                {new Date(screening.triage.override_details.overridden_at).toLocaleString()}
              </div>
            </div>
          )}

          {screening.triage.effective_tier === 'Low' && (
            <p className="text-xs text-slate-700 italic">
              Notice: A Low-risk or No Significant Finding result does not rule out disease.
            </p>
          )}
        </section>

        {/* Disease Probabilities Table */}
        <section className="print-avoid-break">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
            Multi-Label AI Classification Probabilities
          </h3>
          {screening.iqa.accepted && screening.probabilities ? (
            <table className="w-full text-left border-collapse border border-slate-300 text-xs">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300">
                  <th className="py-2 px-3 font-bold">Condition</th>
                  <th className="py-2 px-3 font-bold">Sigmoid Probability</th>
                  <th className="py-2 px-3 font-bold">Configured Threshold</th>
                  <th className="py-2 px-3 font-bold">Risk Tier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {diseases.map((d) => {
                  const p = screening.probabilities[d.key];
                  const thresh = settings?.diseaseThresholds?.[d.key] ?? 50;
                  const tier = getDiseaseTier(p, d.key);
                  return (
                    <tr key={d.key}>
                      <td className="py-2 px-3 font-semibold">{d.name}</td>
                      <td className="py-2 px-3 font-mono font-bold">{p.toFixed(1)}%</td>
                      <td className="py-2 px-3 font-mono">{thresh}%</td>
                      <td className="py-2 px-3">
                        <RiskBadge tier={tier} size="sm" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="p-3 rounded-lg bg-slate-100 border border-slate-300 text-xs text-slate-800">
              <strong>Not Assessable ({screening.iqa.code}):</strong> {screening.iqa.reason}. CNN classification halted
              by IQA Gatekeeper.
            </div>
          )}
        </section>

        {/* Page 2 Break & Running Header for Visuals + Specialist Notes */}
        <div className="print-page-break pt-4 border-t border-dashed border-slate-300 space-y-5">
          <header className="flex items-center justify-between text-[11px] text-slate-500 border-b border-slate-200 pb-2">
            <span className="font-bold text-slate-700">RetiSight Clinical Report (Continued)</span>
            <span className="font-mono">
              Patient ID: {screening.patient_id} | Eye: {screening.eye_side} | {formattedDate}
            </span>
          </header>

          {/* Raw, CLAHE, and Grad-CAM Visuals */}
          <section className="print-avoid-break">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
              Fundus Imaging &amp; Grad-CAM Explainability ({topDisease} Focus)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="border border-slate-200 rounded-xl p-2 bg-slate-50 text-center">
                <FundusCanvas
                  screening={screening}
                  viewMode="raw"
                  gradCamOn={false}
                  width={260}
                  height={260}
                  className="mx-auto"
                />
                <div className="text-[11px] font-bold text-slate-700 mt-1.5">1. Raw 20D Capture</div>
              </div>
              <div className="border border-slate-200 rounded-xl p-2 bg-slate-50 text-center">
                <FundusCanvas
                  screening={screening}
                  viewMode="clahe"
                  gradCamOn={false}
                  width={260}
                  height={260}
                  className="mx-auto"
                />
                <div className="text-[11px] font-bold text-slate-700 mt-1.5">2. FOV Crop + CLAHE</div>
              </div>
              <div className="border border-slate-200 rounded-xl p-2 bg-slate-50 text-center">
                <FundusCanvas
                  screening={screening}
                  viewMode="clahe"
                  gradCamOn={screening.iqa.accepted}
                  gradCamOpacity={65}
                  activeDisease={topDisease}
                  width={260}
                  height={260}
                  className="mx-auto"
                />
                <div className="text-[11px] font-bold text-slate-700 mt-1.5">
                  3. Grad-CAM ({topDisease})
                </div>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 mt-2">
              Grad-CAM heatmaps highlight image regions contributing most to the model prediction; they are assistive
              interpretability cues and do not represent confirmed clinical lesion boundaries.
            </p>
          </section>

          {/* Specialist Review & Referral Decision */}
          <section className="border border-slate-300 rounded-xl p-4 space-y-2 text-xs print-avoid-break">
            <h3 className="font-bold uppercase tracking-wider text-slate-600">Ophthalmologist Tele-Review</h3>
            <div>
              <strong>Review Status:</strong> {screening.review.status}
            </div>
            <div>
              <strong>Reviewing Specialist:</strong> {screening.review.reviewer_name || 'Pending Review'}
              {screening.review.reviewed_at && ` (${new Date(screening.review.reviewed_at).toLocaleString()})`}
            </div>
            <div>
              <strong>Clinical Notes:</strong>{' '}
              {screening.review.clinical_notes || 'No specialist clinical notes recorded yet.'}
            </div>
            <div>
              <strong>Final Referral Decision:</strong>{' '}
              {screening.review.final_referral_decision || 'Pending specialist confirmation'}
            </div>
          </section>

          <footer className="pt-3 border-t border-slate-200 flex flex-wrap justify-between text-[10px] text-slate-500">
            <span>Generated by RetiSight • {filename}</span>
            <span>
              Patient ID: {screening.patient_id} • {formattedDate}
            </span>
          </footer>
        </div>
      </article>
    </div>
  );
}
