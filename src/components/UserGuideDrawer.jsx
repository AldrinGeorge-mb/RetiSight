import React from 'react';
import { X, BookOpen, ShieldAlert, CheckCircle2, XCircle, Eye, FileText, Wrench } from 'lucide-react';

export default function UserGuideDrawer({ open, onClose }) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end no-print" role="dialog" aria-modal="true" aria-label="RetiSight User & Hardware Guide">
      <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={onClose} />

      <aside className="relative z-10 w-full max-w-xl bg-white h-full overflow-y-auto shadow-2xl border-l border-slate-200 flex flex-col">
        <div className="sticky top-0 bg-slate-900 text-white px-5 py-4 flex items-center justify-between border-b border-slate-800 z-10">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-teal-400" />
            <div>
              <h2 className="text-base font-bold">RetiSight User &amp; 20D Hardware Guide</h2>
              <p className="text-[11px] text-slate-400">Optical Alignment, ISO 15004-2 Safety &amp; IQA Troubleshooting</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Close guide"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-6 text-sm text-slate-700">
          {/* 1. 20D Lens Alignment (~50 mm) */}
          <section className="space-y-3">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Eye className="w-4 h-4 text-teal-700" />
              1. 20D Lens Alignment &amp; ~50 mm Working Distance
            </h3>
            <p className="text-xs sm:text-sm leading-relaxed">
              Mount the smartphone onto the RetiSight coaxial 20D adapter tube. Hold the 20-Diopter condensing lens{' '}
              <strong>~50 mm (5 cm)</strong> in front of the patient&rsquo;s dilated cornea, keeping the smartphone camera
              axis aligned coaxially with the pupil.
            </p>

            {/* Self-contained SVG optical alignment schematic */}
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 text-slate-200">
              <svg viewBox="0 0 520 150" className="w-full h-auto" role="img" aria-label="20D lens ~50mm optical alignment diagram">
                {/* Optical Axis */}
                <line x1="20" y1="75" x2="500" y2="75" stroke="#2dd4bf" strokeWidth="1.2" strokeDasharray="5 4" />
                {/* Smartphone */}
                <rect x="25" y="42" width="32" height="66" rx="6" fill="#1e293b" stroke="#64748b" strokeWidth="2" />
                <circle cx="55" cy="64" r="5" fill="#38bdf8" />
                <circle cx="55" cy="84" r="4" fill="#fde047" />
                <text x="18" y="128" fill="#cbd5e1" fontSize="10" fontWeight="bold">Smartphone</text>
                {/* Adapter rays */}
                <line x1="60" y1="64" x2="290" y2="42" stroke="#fbbf24" strokeWidth="1" opacity="0.65" />
                <line x1="60" y1="84" x2="290" y2="108" stroke="#fbbf24" strokeWidth="1" opacity="0.65" />
                {/* 20D Lens */}
                <ellipse cx="290" cy="75" rx="9" ry="38" fill="#0ea5e9" fillOpacity="0.28" stroke="#38bdf8" strokeWidth="2" />
                <text x="266" y="128" fill="#7dd3fc" fontSize="10" fontWeight="bold">20D Lens</text>
                {/* Working distance bracket ~50 mm */}
                <line x1="299" y1="22" x2="415" y2="22" stroke="#2dd4bf" strokeWidth="1.5" />
                <line x1="299" y1="17" x2="299" y2="27" stroke="#2dd4bf" strokeWidth="1.5" />
                <line x1="415" y1="17" x2="415" y2="27" stroke="#2dd4bf" strokeWidth="1.5" />
                <text x="330" y="16" fill="#2dd4bf" fontSize="11" fontWeight="bold">~50 mm</text>
                {/* Converging rays to Eye */}
                <line x1="290" y1="42" x2="418" y2="75" stroke="#fbbf24" strokeWidth="1.3" />
                <line x1="290" y1="108" x2="418" y2="75" stroke="#fbbf24" strokeWidth="1.3" />
                {/* Eye */}
                <circle cx="445" cy="75" r="28" fill="#7c2d12" fillOpacity="0.5" stroke="#f97316" strokeWidth="2" />
                <ellipse cx="419" cy="75" rx="4" ry="12" fill="#e2e8f0" />
                <text x="424" y="128" fill="#fdba74" fontSize="10" fontWeight="bold">Patient Eye</text>
              </svg>
            </div>
          </section>

          {/* 2. ISO 15004-2 Optical Safety */}
          <section className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5">
            <h3 className="text-sm font-bold text-amber-950 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-700" />
              2. ISO 15004-2 LED Optical Safety
            </h3>
            <ul className="list-disc pl-5 text-xs text-amber-900 space-y-1">
              <li>Use the calibrated diffused smartphone LED coaxial source only (Group 1 / Group 2 safe exposure limits).</li>
              <li>Limit continuous illumination on a single dilated eye to <strong>under 30 seconds</strong> per attempt.</li>
              <li>Pause 60 seconds between repeat captures if the patient experiences photophobia.</li>
              <li>Never use external high-power flashlights or uncalibrated laser pointers.</li>
            </ul>
          </section>

          {/* 3. Valid vs Invalid Capture Tips */}
          <section className="space-y-2.5">
            <h3 className="text-base font-bold text-slate-900">3. Valid vs. Invalid Capture Checklist</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1.5">
                <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  Valid Capture
                </div>
                <ul className="list-disc pl-4 text-emerald-900 space-y-1">
                  <li>Circular retinal FOV fills &gt;70% of frame</li>
                  <li>Optic disc &amp; macular arcades in sharp focus</li>
                  <li>Even orange-red illumination without central white glare</li>
                  <li>Dim ambient clinic lighting</li>
                </ul>
              </div>
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 space-y-1.5">
                <div className="font-bold text-rose-900 flex items-center gap-1.5">
                  <XCircle className="w-4 h-4 text-rose-700" />
                  Invalid Capture
                </div>
                <ul className="list-disc pl-4 text-rose-900 space-y-1">
                  <li>Motion blur from hand tremor or blink</li>
                  <li>Bright white specular reflection on 20D lens surface</li>
                  <li>Tiny off-center retinal circle (distance &gt;65 mm)</li>
                  <li>Saved in .HEIC format (must be JPEG/PNG)</li>
                </ul>
              </div>
            </div>
          </section>

          {/* 4. IQA Error Troubleshooting */}
          <section className="space-y-2">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Wrench className="w-4 h-4 text-teal-700" />
              4. IQA Gatekeeper Error Codes
            </h3>
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 text-xs">
              <div className="p-3">
                <span className="font-mono font-bold text-rose-800">IQA_BLUR</span>
                <p className="mt-0.5 text-slate-600">
                  Rest patient&rsquo;s chin/forehead steadily, anchor your pinky on the patient&rsquo;s cheek, hold at ~50 mm, or use Burst Best-Frame mode.
                </p>
              </div>
              <div className="p-3">
                <span className="font-mono font-bold text-rose-800">IQA_GLARE</span>
                <p className="mt-0.5 text-slate-600">
                  Tilt the 20D lens 5–10° off-axis to shift corneal/lens reflection outside the retinal FOV and clean lens smudges.
                </p>
              </div>
              <div className="p-3">
                <span className="font-mono font-bold text-rose-800">IQA_LOW_LIGHT</span>
                <p className="mt-0.5 text-slate-600">
                  Verify coaxial torch is enabled and pupil is adequately dilated; align closer to pupil center.
                </p>
              </div>
              <div className="p-3">
                <span className="font-mono font-bold text-rose-800">IQA_FOV_NOT_FOUND</span>
                <p className="mt-0.5 text-slate-600">
                  Adjust adapter distance toward ~50 mm until the circular fundus image expands smoothly inside the frame.
                </p>
              </div>
            </div>
          </section>

          {/* 5. Grad-CAM & PDF Interpretation */}
          <section className="space-y-2 pb-4">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileText className="w-4 h-4 text-teal-700" />
              5. Interpreting Grad-CAM &amp; PDF Reports
            </h3>
            <p className="text-xs leading-relaxed text-slate-600">
              Grad-CAM heatmaps highlight spatial regions influencing each independent sigmoid score (DR, Glaucoma, AMD,
              HR). Warm colors (yellow/red) indicate stronger model attention—they are{' '}
              <strong>assistive saliency cues, not confirmed lesion segmentations</strong>. A &ldquo;Low Risk / No
              Significant Finding&rdquo; output does not exclude pathology; final clinical diagnosis rests solely with a
              qualified ophthalmologist.
            </p>
          </section>
        </div>
      </aside>
    </div>
  );
}
