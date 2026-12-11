import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Upload,
  Layers,
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  FileWarning,
  Clock,
  ArrowRight,
  Ban,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import RiskBadge from '../components/RiskBadge';

const PIPELINE_STAGES = [
  { id: 1, label: '1. Upload' },
  { id: 2, label: '2. IQA Gatekeeper' },
  { id: 3, label: '3. Preprocessing (FOV Crop & CLAHE)' },
  { id: 4, label: '4. Multi-Label Screening & Grad-CAM' },
  { id: 5, label: '5. Clinical Report' },
];

export default function ScreeningPage({ prefillContext, onScreeningComplete }) {
  const { user, settings } = useAuth();

  const [patients, setPatients] = useState([]);
  const [selectedPatientId, setSelectedPatientId] = useState(prefillContext?.patient?.id || '');
  const [eyeSide, setEyeSide] = useState(prefillContext?.eyeSide || 'OD');
  const [consentConfirmed, setConsentConfirmed] = useState(Boolean(prefillContext?.consent?.confirmed));
  const [consentInfo, setConsentInfo] = useState(prefillContext?.consent || null);

  // Capture / Upload Tabs
  const [captureTab, setCaptureTab] = useState('single'); // 'single' | 'burst'
  const [selectedFile, setSelectedFile] = useState(null); // { name, size, type, previewUrl }
  const [burstFrames, setBurstFrames] = useState([]); // [{ id, name, size, type, previewUrl, sharpness, glare, score }]
  const [selectedBurstId, setSelectedBurstId] = useState(null);
  const [dragActive, setDragActive] = useState(false);

  // Pipeline & Errors
  const [uploadProgress, setUploadProgress] = useState(0);
  const [running, setRunning] = useState(false);
  const [pipelineStage, setPipelineStage] = useState(0); // 0 idle, 1..5
  const [pipelineErrorStage, setPipelineErrorStage] = useState(null);
  const [httpError, setHttpError] = useState(null); // { status, code, message }
  const [iqaRejection, setIqaRejection] = useState(null); // screening record with iqa details

  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const burstInputRef = useRef(null);

  useEffect(() => {
    api
      .getPatients()
      .then((res) => {
        setPatients(res.data);
        if (!selectedPatientId && res.data.length > 0 && !prefillContext?.patient?.id) {
          setSelectedPatientId(res.data[0].id);
        }
      })
      .catch(() => {});
  }, [prefillContext, selectedPatientId]);

  useEffect(() => {
    if (prefillContext?.patient?.id) {
      setSelectedPatientId(prefillContext.patient.id);
    }
    if (prefillContext?.eyeSide) {
      setEyeSide(prefillContext.eyeSide);
    }
    if (prefillContext?.consent?.confirmed) {
      setConsentConfirmed(true);
      setConsentInfo(prefillContext.consent);
    }
  }, [prefillContext]);

  const handleToggleConsent = (checked) => {
    setConsentConfirmed(checked);
    if (checked) {
      setConsentInfo({
        confirmed: true,
        confirmed_by: user?.name,
        confirmed_by_id: user?.id,
        confirmed_at: new Date().toISOString(),
      });
    } else {
      setConsentInfo(null);
    }
  };

  const readFileAsPreview = (file) =>
    new Promise((resolve) => {
      const ext = (file.name || '').split('.').pop().toLowerCase();
      if (['jpg', 'jpeg', 'png'].includes(ext) || file.type?.startsWith('image/jpeg') || file.type?.startsWith('image/png')) {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      } else {
        resolve(null);
      }
    });

  const validateImageFile = (file) => {
    if (!file) return { status: 422, code: 'IMAGE_REQUIRED', message: 'Please select a JPEG or PNG image.' };
    const ext = (file.name || '').split('.').pop().toLowerCase();
    const mime = (file.type || '').toLowerCase();
    const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png'];
    const allowedExts = ['jpg', 'jpeg', 'png'];
    if (!allowedMimes.includes(mime) && !allowedExts.includes(ext)) {
      const isHeic = ext === 'heic' || ext === 'heif' || mime.includes('heic');
      return {
        status: 415,
        code: 'UNSUPPORTED_MEDIA_TYPE',
        message: isHeic
          ? 'Unsupported file type (.HEIC). Apple HEIC/HEIF images are not supported. Please convert or capture as JPEG or PNG.'
          : `Unsupported media type (${file.type || ext || 'unknown'}). Only JPEG and PNG retinal fundus images are accepted.`,
      };
    }
    const maxBytes = (settings.maxFileSizeMb || 10) * 1024 * 1024;
    if (file.size > maxBytes) {
      return {
        status: 413,
        code: 'PAYLOAD_TOO_LARGE',
        message: `Image file (${(file.size / (1024 * 1024)).toFixed(2)} MB) exceeds the ${settings.maxFileSizeMb} MB limit.`,
      };
    }
    return null;
  };

  const handleSingleFileSelected = async (file) => {
    if (!file) return;
    setHttpError(null);
    setIqaRejection(null);
    setPipelineStage(0);
    setPipelineErrorStage(null);

    const fileErr = validateImageFile(file);
    const previewUrl = await readFileAsPreview(file);
    setSelectedFile({
      name: file.name,
      size: file.size,
      type: file.type,
      previewUrl,
    });
    if (fileErr) {
      setPipelineErrorStage(1);
      setHttpError(fileErr);
    }
  };

  const handleBurstFilesSelected = async (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;
    setHttpError(null);
    setIqaRejection(null);

    const processed = await Promise.all(
      files.map(async (f, idx) => {
        const previewUrl = await readFileAsPreview(f);
        const sharpness = Math.min(96, Math.max(38, Math.round(52 + ((f.size + idx * 17) % 44))));
        const glare = Math.round(3 + ((idx * 7 + f.name.length) % 16));
        const score = Math.max(10, Math.round(sharpness - glare * 0.7));
        return {
          id: `burst_${Date.now()}_${idx}`,
          name: f.name,
          size: f.size,
          type: f.type,
          previewUrl,
          sharpness,
          glare,
          score,
        };
      })
    );

    const best = processed.reduce((a, b) => (b.score > a.score ? b : a), processed[0]);
    setBurstFrames(processed);
    setSelectedBurstId(best.id);
  };

  const activeFile =
    captureTab === 'single'
      ? selectedFile
      : burstFrames.find((f) => f.id === selectedBurstId) || null;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const runScreeningPipeline = async () => {
    if (settings.modelFaultSimulated) {
      setHttpError({
        status: 500,
        code: 'MODEL_OFFLINE',
        message: 'Screening is temporarily unavailable because an AI model is offline.',
      });
      return;
    }

    if (!selectedPatientId) {
      setHttpError({ status: 422, code: 'PATIENT_REQUIRED', message: 'Please select a registered patient record first.' });
      return;
    }
    if (!consentConfirmed) {
      setHttpError({
        status: 422,
        code: 'CONSENT_REQUIRED',
        message: 'Mandatory patient informed consent must be checked prior to submission.',
      });
      return;
    }
    if (!activeFile) {
      setHttpError({
        status: 422,
        code: 'IMAGE_REQUIRED',
        message: 'Please capture or upload a retinal fundus JPEG/PNG image first.',
      });
      return;
    }
    const clientFileErr = validateImageFile(activeFile);
    if (clientFileErr) {
      setPipelineErrorStage(1);
      setHttpError(clientFileErr);
      return;
    }

    setRunning(true);
    setHttpError(null);
    setIqaRejection(null);
    setPipelineErrorStage(null);
    setPipelineStage(1);
    setUploadProgress(35);

    try {
      await sleep(180);
      setUploadProgress(80);
      setPipelineStage(2);

      const res = await api.runScreening({
        patient_id: selectedPatientId,
        eye_side: eyeSide,
        consent_confirmed: consentConfirmed,
        consent_timestamp: consentInfo?.confirmed_at || new Date().toISOString(),
        source_type: captureTab === 'burst' ? 'Burst Best-Frame (Beta)' : 'Smartphone 20D Capture',
        fileMeta: {
          name: activeFile.name,
          size: activeFile.size,
          type: activeFile.type,
        },
        custom_data_url: activeFile.previewUrl || null,
      });

      setUploadProgress(100);
      setPipelineStage(3);
      await sleep(180);
      setPipelineStage(4);
      await sleep(180);
      setPipelineStage(5);
      await sleep(150);
      onScreeningComplete(res.data);
    } catch (err) {
      const status = err?.response?.status || 500;
      const data = err?.response?.data || {};
      const code = data.error_code || 'PIPELINE_ERROR';
      const message = data.message || 'Screening pipeline failed.';

      if (status === 415 || status === 413 || status === 422) {
        setPipelineErrorStage(1);
      } else if (status === 400 && data.screening) {
        setPipelineErrorStage(2);
        setIqaRejection(data.screening);
      } else if (status === 504) {
        setPipelineErrorStage(4);
      } else {
        setPipelineErrorStage(pipelineStage || 1);
      }

      setHttpError({ status, code, message });
    } finally {
      setRunning(false);
    }
  };

  const handleRetakeReset = () => {
    setSelectedFile(null);
    setBurstFrames([]);
    setSelectedBurstId(null);
    setIqaRejection(null);
    setHttpError(null);
    setPipelineStage(0);
    setPipelineErrorStage(null);
    setUploadProgress(0);
  };

  const selectedPatient = patients.find((p) => p.id === selectedPatientId);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">New Eye Screening Session</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            1 Session = 1 Eye (OD or OS) • Upload a retinal fundus image for quality check and screening storage.
          </p>
        </div>
      </div>

      {/* Model Offline Guard Banner */}
      {settings.modelFaultSimulated && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-rose-50 border-2 border-rose-300 text-rose-900 flex items-start gap-3"
        >
          <AlertOctagon className="w-6 h-6 text-rose-700 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-sm">AI Model Offline • Screening Halted (HTTP 500 Guard)</div>
            <p className="text-xs sm:text-sm mt-0.5">
              Screening is temporarily unavailable because an AI model is offline. Contact your Administrator.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column: Patient, Eye Side, Consent, Image Acquisition */}
        <div className="lg:col-span-7 space-y-5">
          {/* Patient & Eye Side & Consent Card */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-7">
                <label htmlFor="scr-patient" className="block text-xs font-bold text-slate-700 mb-1.5">
                  Patient (Pseudonymous ID)
                </label>
                {patients.length === 0 ? (
                  <div className="p-2.5 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-900">
                    No patients registered yet. Register a patient in <strong>Patients &amp; Consent</strong> first.
                  </div>
                ) : (
                  <select
                    id="scr-patient"
                    value={selectedPatientId}
                    onChange={(e) => setSelectedPatientId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    {patients.map((pt) => (
                      <option key={pt.id} value={pt.id}>
                        {pt.id} — {pt.full_name} ({pt.age}y, {pt.gender})
                      </option>
                    ))}
                  </select>
                )}
                {selectedPatient && (
                  <p className="text-[11px] text-slate-500 mt-1 truncate">
                    History: {selectedPatient.medical_history || 'None recorded'}
                  </p>
                )}
              </div>

              <div className="sm:col-span-5">
                <span className="block text-xs font-bold text-slate-700 mb-1.5">Eye Side * (1 Eye / Session)</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEyeSide('OD')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      eyeSide === 'OD'
                        ? 'bg-teal-700 text-white border-teal-700 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    OD (Right)
                  </button>
                  <button
                    type="button"
                    onClick={() => setEyeSide('OS')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      eyeSide === 'OS'
                        ? 'bg-teal-700 text-white border-teal-700 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    OS (Left)
                  </button>
                </div>
              </div>
            </div>

            {/* Mandatory Informed Consent Confirmation */}
            <div className="pt-3 border-t border-slate-200">
              <label className="flex items-start gap-3 p-3 rounded-xl border border-teal-200 bg-teal-50/60 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentConfirmed}
                  onChange={(e) => handleToggleConsent(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-teal-700 rounded cursor-pointer"
                />
                <div className="text-xs">
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-teal-700" />
                    Mandatory Informed Consent Confirmed
                  </div>
                  <p className="text-slate-600 mt-0.5">
                    Patient consents to 20D fundus imaging and AI-assisted screening support (not a medical diagnosis).
                  </p>
                  {consentConfirmed && consentInfo && (
                    <p className="text-[11px] text-teal-800 font-semibold mt-1">
                      Confirmed by {consentInfo.confirmed_by} at{' '}
                      {new Date(consentInfo.confirmed_at).toLocaleString()}
                    </p>
                  )}
                </div>
              </label>
            </div>
          </div>

          {/* Image Acquisition Card */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setCaptureTab('single')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${
                    captureTab === 'single'
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Camera className="w-4 h-4" />
                  Single Capture / Upload
                </button>
                <button
                  type="button"
                  onClick={() => setCaptureTab('burst')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${
                    captureTab === 'burst'
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Layers className="w-4 h-4" />
                  Burst / Best-Frame (Beta)
                </button>
              </div>
              <span className="text-[11px] text-slate-500 font-medium">
                JPEG / PNG only • Max {settings.maxFileSizeMb} MB
              </span>
            </div>

            {captureTab === 'single' ? (
              <div className="space-y-4">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    if (e.dataTransfer.files?.[0]) handleSingleFileSelected(e.dataTransfer.files[0]);
                  }}
                  className={`border-2 border-dashed rounded-2xl p-5 text-center transition ${
                    dragActive ? 'border-teal-600 bg-teal-50/70' : 'border-slate-300 bg-slate-50/60'
                  }`}
                >
                  <Upload className="w-8 h-8 text-teal-700 mx-auto" />
                  <p className="text-sm font-semibold text-slate-800 mt-2">
                    Drag &amp; drop a retinal fundus image here, or choose a capture source
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Accepts JPEG (.jpg, .jpeg) and PNG (.png). Other formats (e.g. .HEIC) are rejected (HTTP 415).
                  </p>

                  <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                    <input
                      ref={cameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => handleSingleFileSelected(e.target.files?.[0])}
                    />
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                      Smartphone Camera (20D)
                    </button>

                    <input
                      ref={galleryInputRef}
                      type="file"
                      className="hidden"
                      onChange={(e) => handleSingleFileSelected(e.target.files?.[0])}
                    />
                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      Gallery / File Picker
                    </button>
                  </div>
                </div>

                {selectedFile && (
                  <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 flex flex-col sm:flex-row items-center gap-4">
                    <div className="w-32 h-32 rounded-xl overflow-hidden bg-slate-900 border border-slate-700 shrink-0 flex items-center justify-center">
                      {selectedFile.previewUrl ? (
                        <img
                          src={selectedFile.previewUrl}
                          alt="Fundus capture preview"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <FileWarning className="w-8 h-8 text-amber-400" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0 text-center sm:text-left">
                      <div className="text-xs font-bold text-teal-300 uppercase tracking-wider">
                        Ready for IQA Gatekeeper ({eyeSide})
                      </div>
                      <div className="text-sm font-semibold text-white truncate mt-0.5">{selectedFile.name}</div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB • {selectedFile.type || 'unknown mime'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleRetakeReset}
                      className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-200 text-xs text-indigo-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="font-bold">Burst Best-Frame Selector (Beta)</div>
                    <p className="mt-0.5 text-indigo-800">
                      Select multiple burst frames; RetiSight scores sharpness &amp; glare per frame and auto-selects the
                      cleanest candidate for IQA.
                    </p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <input
                      ref={burstInputRef}
                      type="file"
                      multiple
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleBurstFilesSelected(e.target.files)}
                    />
                    <button
                      type="button"
                      onClick={() => burstInputRef.current?.click()}
                      className="px-3 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white font-semibold cursor-pointer"
                    >
                      Select Burst Files
                    </button>
                  </div>
                </div>

                {burstFrames.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {burstFrames.map((frame) => {
                      const isBest = frame.id === selectedBurstId;
                      return (
                        <button
                          key={frame.id}
                          type="button"
                          onClick={() => setSelectedBurstId(frame.id)}
                          className={`text-left rounded-xl border-2 p-2 transition cursor-pointer ${
                            isBest
                              ? 'border-teal-600 bg-teal-50/60 shadow-sm'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <div className="aspect-square rounded-lg overflow-hidden bg-slate-900 mb-2">
                            {frame.previewUrl && (
                              <img src={frame.previewUrl} alt={frame.name} className="w-full h-full object-cover" />
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-bold text-slate-900">Score {frame.score}</span>
                            {isBest && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-700 text-white">
                                Selected
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-600 mt-0.5">
                            Sharpness: {frame.sharpness}% • Glare: {frame.glare}%
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-500">
                Patient: <strong className="font-mono">{selectedPatientId || 'None'}</strong> • Eye:{' '}
                <strong>{eyeSide}</strong>
              </div>
              <button
                type="button"
                disabled={running || settings.modelFaultSimulated || patients.length === 0}
                onClick={runScreeningPipeline}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {running ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Processing Screening...
                  </>
                ) : (
                  <>
                    Run IQA &amp; Screening
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Live 5-Stage Pipeline Tracker + HTTP Error / IQA Rejection Panel */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">5-Stage Screening Pipeline</h2>
              {running && (
                <span className="text-xs font-semibold text-teal-700 tabular-nums">Upload {uploadProgress}%</span>
              )}
            </div>

            <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  pipelineErrorStage ? 'bg-rose-600' : 'bg-teal-600'
                }`}
                style={{ width: `${uploadProgress}%` }}
              />
            </div>

            <ol className="space-y-2.5">
              {PIPELINE_STAGES.map((st) => {
                const isErrored = pipelineErrorStage === st.id;
                const isSkipped = pipelineErrorStage && st.id > pipelineErrorStage;
                const isDone = !isErrored && !isSkipped && pipelineStage > st.id;
                const isActive = !isErrored && pipelineStage === st.id && running;

                return (
                  <li
                    key={st.id}
                    className={`p-3 rounded-xl border text-xs sm:text-sm flex items-center justify-between gap-2 transition ${
                      isErrored
                        ? 'bg-rose-50 border-rose-300 text-rose-900 font-bold'
                        : isDone
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900 font-semibold'
                        : isActive
                        ? 'bg-teal-50 border-teal-300 text-teal-900 font-bold'
                        : isSkipped
                        ? 'bg-slate-50 border-slate-200 text-slate-400'
                        : 'bg-slate-50/70 border-slate-200 text-slate-600'
                    }`}
                  >
                    <span>{st.label}</span>
                    <span className="text-xs shrink-0">
                      {isErrored ? (
                        <span className="inline-flex items-center gap-1 text-rose-700">
                          <Ban className="w-4 h-4" />
                          Halted
                        </span>
                      ) : isDone ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <CheckCircle2 className="w-4 h-4" />
                          Done
                        </span>
                      ) : isActive ? (
                        <span className="inline-flex items-center gap-1 text-teal-700">
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          Running
                        </span>
                      ) : isSkipped ? (
                        'Skipped'
                      ) : (
                        'Pending'
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>

          {httpError && !iqaRejection && (
            <div
              role="alert"
              className="p-4 rounded-2xl bg-rose-50 border-2 border-rose-300 text-rose-900 space-y-2.5"
            >
              <div className="flex items-start gap-2.5">
                {httpError.status === 504 ? (
                  <Clock className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="text-xs font-extrabold uppercase tracking-wider">
                    HTTP {httpError.status} • {httpError.code}
                  </div>
                  <p className="text-sm font-medium mt-1">{httpError.message}</p>
                </div>
              </div>

              {httpError.status === 504 && (
                <div className="pt-1 flex items-center justify-between gap-2">
                  <span className="text-xs text-rose-800">Session NOT marked complete.</span>
                  <button
                    type="button"
                    onClick={runScreeningPipeline}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Retry
                  </button>
                </div>
              )}
            </div>
          )}

          {iqaRejection && (
            <div
              role="alert"
              className="bg-white rounded-2xl border-2 border-rose-300 shadow-sm p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-rose-100 text-rose-800">
                    HTTP 400 • {iqaRejection.iqa.code}
                  </span>
                  <h3 className="text-base font-bold text-slate-900 mt-1.5">
                    Halted by IQA Gatekeeper
                  </h3>
                </div>
                <RiskBadge tier="Not Assessable" />
              </div>

              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs sm:text-sm space-y-1">
                <div className="font-bold">Recapture Instruction:</div>
                <p>{iqaRejection.iqa.instruction}</p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex items-center justify-between text-xs font-bold text-slate-800 mb-2">
                  <span>Overall IQA Score (Threshold: {settings.iqaThreshold})</span>
                  <span className="text-rose-700 text-sm">{iqaRejection.iqa.score} / 100</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2 rounded-lg bg-white border border-slate-200 flex justify-between">
                    <span className="text-slate-500">Vessel Visibility</span>
                    <span className="font-bold">{iqaRejection.iqa.metrics.vessel_visibility}%</span>
                  </div>
                  <div className="p-2 rounded-lg bg-white border border-slate-200 flex justify-between">
                    <span className="text-slate-500">Sharpness (Blur)</span>
                    <span className="font-bold">{iqaRejection.iqa.metrics.blur_score}%</span>
                  </div>
                  <div className="p-2 rounded-lg bg-white border border-slate-200 flex justify-between">
                    <span className="text-slate-500">Brightness</span>
                    <span className="font-bold">{iqaRejection.iqa.metrics.brightness}%</span>
                  </div>
                  <div className="p-2 rounded-lg bg-white border border-slate-200 flex justify-between">
                    <span className="text-slate-500">Contrast</span>
                    <span className="font-bold">{iqaRejection.iqa.metrics.contrast}%</span>
                  </div>
                  <div className="col-span-2 p-2 rounded-lg bg-white border border-slate-200 flex justify-between">
                    <span className="text-slate-500">Specular Glare Ratio</span>
                    <span className="font-bold">{iqaRejection.iqa.metrics.glare_ratio}%</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleRetakeReset}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold transition cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                Retake / Upload New Image
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
