import React, { useCallback, useEffect, useState } from 'react';
import {
  Users,
  BarChart3,
  Activity,
  ShieldCheck,
  UserPlus,
  Edit3,
  Power,
  AlertOctagon,
  CheckCircle2,
  Lock,
  Save,
  X,
  Search,
  Cpu,
  Database,
  Server,
} from 'lucide-react';
import { api } from '../services/api';
import { ROLES } from '../utils/clinical';
import { useAuth } from '../context/AuthContext';

export default function AdminPage() {
  const { user: currentUser, setSettings: setGlobalSettings } = useAuth();
  const [activeTab, setActiveTab] = useState('users'); // 'users' | 'stats' | 'monitoring' | 'audit'

  // Users state
  const [users, setUsers] = useState([]);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [userForm, setUserForm] = useState({
    name: '',
    email: '',
    password: '',
    role: ROLES.WORKER,
    facility: '',
  });
  const [userError, setUserError] = useState(null);
  const [userFieldErrors, setUserFieldErrors] = useState({});

  // Stats & Settings state
  const [stats, setStats] = useState(null);
  const [settingsForm, setSettingsForm] = useState(null);
  const [settingsBanner, setSettingsBanner] = useState('');

  // Monitoring state
  const [health, setHealth] = useState(null);

  // Audit Logs state
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditRole, setAuditRole] = useState('ALL');

  const loadAllAdminData = useCallback(async () => {
    try {
      const [uRes, sRes, cfgRes, hRes, aRes] = await Promise.all([
        api.getUsers(),
        api.getAdminStats(),
        api.getSettings(),
        api.getSystemHealth(),
        api.getAuditLogs({ search: auditSearch, role: auditRole }),
      ]);
      setUsers(uRes.data);
      setStats(sRes.data);
      setSettingsForm(cfgRes.data);
      setGlobalSettings(cfgRes.data);
      setHealth(hRes.data);
      setAuditLogs(aRes.data);
    } catch {
      // handled gracefully per section
    }
  }, [auditSearch, auditRole, setGlobalSettings]);

  useEffect(() => {
    loadAllAdminData();
  }, [loadAllAdminData]);

  const openCreateUser = () => {
    setEditingUser(null);
    setUserForm({
      name: '',
      email: '',
      password: '',
      role: ROLES.WORKER,
      facility: 'Rural Community Clinic',
    });
    setUserError(null);
    setUserFieldErrors({});
    setUserModalOpen(true);
  };

  const openEditUser = (u) => {
    setEditingUser(u);
    setUserForm({
      name: u.name,
      email: u.email,
      password: '',
      role: u.role,
      facility: u.facility,
    });
    setUserError(null);
    setUserFieldErrors({});
    setUserModalOpen(true);
  };

  const validateUserForm = () => {
    const errors = {};
    const name = (userForm.name || '').trim();
    if (name.length < 2 || name.length > 120) {
      errors.name = 'Full name is required (2–120 characters).';
    }
    if (!editingUser) {
      const email = (userForm.email || '').trim().toLowerCase();
      if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) {
        errors.email = 'Please enter a valid email address (e.g. doctor@clinic.org).';
      }
      if (!userForm.password || userForm.password.length < 8) {
        errors.password = 'Password must be at least 8 characters.';
      } else if (userForm.password !== userForm.password.trim()) {
        errors.password = 'Password cannot start or end with spaces.';
      }
    }
    if (!Object.values(ROLES).includes(userForm.role)) {
      errors.role = 'Please select a valid clinical role.';
    }
    if ((userForm.facility || '').length > 120) {
      errors.facility = 'Facility name must not exceed 120 characters.';
    }
    return errors;
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    setUserError(null);
    const clientErrors = validateUserForm();
    if (Object.keys(clientErrors).length > 0) {
      setUserFieldErrors(clientErrors);
      return;
    }
    setUserFieldErrors({});
    try {
      if (editingUser) {
        await api.updateUser(editingUser.id, {
          name: userForm.name.trim(),
          role: userForm.role,
          facility: userForm.facility.trim(),
        });
      } else {
        await api.createUser({
          ...userForm,
          name: userForm.name.trim(),
          email: userForm.email.trim().toLowerCase(),
          facility: userForm.facility.trim(),
        });
      }
      setUserModalOpen(false);
      loadAllAdminData();
    } catch (err) {
      const data = err?.response?.data || {};
      if (data.field_errors) {
        setUserFieldErrors(data.field_errors);
      }
      setUserError(data.message || 'Failed to save user.');
    }
  };

  const handleToggleUserActive = async (u) => {
    try {
      await api.updateUser(u.id, { active: !u.active });
      loadAllAdminData();
    } catch (err) {
      alert(err?.response?.data?.message || 'Cannot change user status.');
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (!settingsForm) return;
    if (settingsForm.tierCutoffs.moderate >= settingsForm.tierCutoffs.high) {
      setSettingsBanner('Validation error: Moderate risk cut-off must be lower than High risk cut-off.');
      return;
    }
    if (settingsForm.claheClipLimit < 1 || settingsForm.claheClipLimit > 10) {
      setSettingsBanner('Validation error: CLAHE clip limit must be between 1.0 and 10.0.');
      return;
    }
    if (settingsForm.sessionTimeoutMinutes < 1 || settingsForm.sessionTimeoutMinutes > 120) {
      setSettingsBanner('Validation error: Session timeout must be between 1 and 120 minutes.');
      return;
    }
    try {
      const res = await api.updateSettings(settingsForm);
      setSettingsForm(res.data);
      setGlobalSettings(res.data);
      setSettingsBanner('Clinical thresholds & pipeline parameters saved (audit logged).');
      setTimeout(() => setSettingsBanner(''), 4000);
      loadAllAdminData();
    } catch (err) {
      setSettingsBanner(err?.response?.data?.message || 'Failed to save settings.');
    }
  };

  const handleToggleModelFault = async () => {
    if (!settingsForm) return;
    const nextFault = !settingsForm.modelFaultSimulated;
    const res = await api.updateSettings({ modelFaultSimulated: nextFault });
    setSettingsForm(res.data);
    setGlobalSettings(res.data);
    loadAllAdminData();
  };

  const tabs = [
    { id: 'users', label: 'Users & Roles', icon: Users },
    { id: 'stats', label: 'Statistics & Settings', icon: BarChart3 },
    { id: 'monitoring', label: 'System Monitoring', icon: Activity },
    { id: 'audit', label: 'Immutable Audit Logs', icon: ShieldCheck },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Administrator Console</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Account governance, AI sensitivity thresholds, model health telemetry, and immutable audit logs.
        </p>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: USERS & ROLES */}
      {activeTab === 'users' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs sm:text-sm text-slate-600">
              Only Administrators can create accounts, assign clinical roles, and activate or deactivate users.
            </p>
            <button
              type="button"
              onClick={openCreateUser}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-semibold shadow-xs cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              Create User Account
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600 uppercase">
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Facility</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs sm:text-sm">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-bold text-slate-900">{u.name}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">{u.email}</td>
                    <td className="py-3 px-4">
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 border border-slate-300 text-slate-800">
                        {u.role}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">{u.facility}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold ${
                          u.active ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'
                        }`}
                      >
                        {u.active ? 'Active' : 'Deactivated'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditUser(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={u.id === currentUser?.id}
                          onClick={() => handleToggleUserActive(u)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer disabled:opacity-40 ${
                            u.active
                              ? 'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" />
                          {u.active ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 2: STATISTICS & SETTINGS */}
      {activeTab === 'stats' && stats && settingsForm && (
        <section className="space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <div className="text-xs font-bold text-slate-500 uppercase">Total Screenings</div>
              <div className="text-3xl font-extrabold text-slate-900 mt-1">{stats.totalScreenings}</div>
              <div className="text-xs text-slate-500 mt-1">{stats.totalPatients} pseudonymous patients</div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <div className="text-xs font-bold text-slate-500 uppercase">IQA Accepted vs Rejected</div>
              <div className="text-3xl font-extrabold text-teal-800 mt-1">
                {stats.acceptedCount}{' '}
                <span className="text-base font-bold text-rose-700">/ {stats.rejectedCount} rej</span>
              </div>
              <div className="text-[11px] text-slate-600 mt-1">
                {Object.entries(stats.rejectionBreakdown || {})
                  .map(([code, cnt]) => `${code}: ${cnt}`)
                  .join(' • ') || 'No rejections'}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <div className="text-xs font-bold text-slate-500 uppercase">High-Risk Referrals</div>
              <div className="text-3xl font-extrabold text-rose-700 mt-1">{stats.referralsCount}</div>
              <div className="text-xs text-slate-500 mt-1">Referral Recommended tier</div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <div className="text-xs font-bold text-slate-500 uppercase">Pending Reviews</div>
              <div className="text-3xl font-extrabold text-indigo-700 mt-1">{stats.pendingReviewsCount}</div>
              <div className="text-xs text-slate-500 mt-1">Awaiting Ophthalmologist</div>
            </div>
          </div>

          {/* Configurable System Settings */}
          <form onSubmit={handleSaveSettings} className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">AI Pipeline &amp; Security Configuration</h2>
                <p className="text-xs text-slate-500">
                  Changes immediately govern IQA acceptance, disease probability markers, triage tiers, and timeout.
                </p>
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-bold shadow-xs cursor-pointer"
              >
                <Save className="w-4 h-4" />
                Save Configuration
              </button>
            </div>

            {settingsBanner && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold">
                {settingsBanner}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* IQA & CLAHE */}
              <div className="space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  IQA Gatekeeper &amp; CLAHE Preprocessing
                </h3>

                <div>
                  <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>Minimum IQA Score Threshold</span>
                    <span className="font-mono text-teal-800">{settingsForm.iqaThreshold} / 100</span>
                  </div>
                  <input
                    type="range"
                    min="40"
                    max="90"
                    value={settingsForm.iqaThreshold}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, iqaThreshold: Number(e.target.value) })
                    }
                    className="w-full accent-teal-700 cursor-pointer"
                  />
                </div>

                <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <span className="text-xs font-bold text-slate-800">Enable CLAHE Enhancement</span>
                  <input
                    type="checkbox"
                    checked={settingsForm.claheEnabled}
                    onChange={(e) => setSettingsForm({ ...settingsForm, claheEnabled: e.target.checked })}
                    className="w-4 h-4 accent-teal-700 cursor-pointer"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">CLAHE Clip Limit</label>
                    <input
                      type="number"
                      step="0.5"
                      min="1"
                      max="6"
                      value={settingsForm.claheClipLimit}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, claheClipLimit: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">CLAHE Tile Grid Size</label>
                    <select
                      value={settingsForm.claheTileSize}
                      onChange={(e) => setSettingsForm({ ...settingsForm, claheTileSize: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option value="4x4">4x4</option>
                      <option value="8x8">8x8</option>
                      <option value="16x16">16x16</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Inactive Session Timeout (Minutes)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="120"
                    value={settingsForm.sessionTimeoutMinutes}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, sessionTimeoutMinutes: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              {/* Per-disease Thresholds & Triage Cutoffs */}
              <div className="space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Per-Disease Probability Thresholds &amp; Risk Cut-offs
                </h3>

                {['DR', 'Glaucoma', 'AMD', 'HR'].map((disease) => (
                  <div key={disease}>
                    <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                      <span>{disease} Positive Threshold</span>
                      <span className="font-mono text-teal-800">{settingsForm.diseaseThresholds[disease]}%</span>
                    </div>
                    <input
                      type="range"
                      min="20"
                      max="85"
                      value={settingsForm.diseaseThresholds[disease]}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          diseaseThresholds: {
                            ...settingsForm.diseaseThresholds,
                            [disease]: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full accent-teal-700 cursor-pointer"
                    />
                  </div>
                ))}

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Moderate Risk Cut-off (%)</label>
                    <input
                      type="number"
                      min="15"
                      max="65"
                      value={settingsForm.tierCutoffs.moderate}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          tierCutoffs: { ...settingsForm.tierCutoffs, moderate: Number(e.target.value) },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">High Risk Referral Cut-off (%)</label>
                    <input
                      type="number"
                      min="50"
                      max="95"
                      value={settingsForm.tierCutoffs.high}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          tierCutoffs: { ...settingsForm.tierCutoffs, high: Number(e.target.value) },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                </div>
              </div>
            </div>
          </form>
        </section>
      )}

      {/* TAB 3: SYSTEM MONITORING & MODEL STATUS */}
      {activeTab === 'monitoring' && health && (
        <section className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">AI Inference Fault Simulation Control</h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Toggle to simulate an offline AI model. When enabled, Healthcare Workers cannot submit screenings.
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleModelFault}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold border transition cursor-pointer ${
                health.faultSimulated
                  ? 'bg-rose-700 hover:bg-rose-800 text-white border-rose-700'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-300'
              }`}
            >
              <AlertOctagon className="w-4 h-4" />
              {health.faultSimulated ? 'Simulate Model Fault: ON (Click to Restore)' : 'Simulate Model Fault'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {health.services.map((svc) => {
              const online = svc.status === 'Healthy' || svc.status === 'Online';
              return (
                <div key={svc.id} className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div
                      className={`p-2.5 rounded-xl ${
                        online ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {svc.id === 'mongodb' ? (
                        <Database className="w-5 h-5" />
                      ) : svc.id === 'fastapi' ? (
                        <Server className="w-5 h-5" />
                      ) : (
                        <Cpu className="w-5 h-5" />
                      )}
                    </div>
                    <div>
                      <div className="font-bold text-sm text-slate-900">{svc.name}</div>
                      <div className="text-xs text-slate-500 font-mono">{svc.version}</div>
                      <p className="text-xs text-slate-600 mt-1">{svc.detail}</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                        online ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-100 text-rose-900'
                      }`}
                    >
                      {online ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertOctagon className="w-3.5 h-3.5" />}
                      {svc.status}
                    </span>
                    <div className="text-[11px] font-mono text-slate-500 mt-1">
                      {svc.latencyMs !== null ? `${svc.latencyMs} ms` : 'Unreachable'}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* CPU & RAM Telemetry */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <div className="font-bold text-slate-500 uppercase">CPU Utilization</div>
              <div className="text-xl font-extrabold text-slate-900 mt-1">{health.resources.cpuPercent}%</div>
              <div className="w-full h-2 bg-slate-100 rounded-full mt-2 overflow-hidden">
                <div className="h-full bg-teal-600" style={{ width: `${health.resources.cpuPercent}%` }} />
              </div>
            </div>
            <div>
              <div className="font-bold text-slate-500 uppercase">Memory (RAM)</div>
              <div className="text-xl font-extrabold text-slate-900 mt-1">
                {health.resources.ramUsedGb} / {health.resources.ramTotalGb} GB
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-full mt-2 overflow-hidden">
                <div
                  className="h-full bg-indigo-600"
                  style={{ width: `${(health.resources.ramUsedGb / health.resources.ramTotalGb) * 100}%` }}
                />
              </div>
            </div>
            <div>
              <div className="font-bold text-slate-500 uppercase">Inference Runtime</div>
              <div className="text-sm font-bold text-slate-900 mt-1">{health.resources.gpuMode}</div>
              <div className="text-[11px] text-slate-500 mt-1">
                Last heartbeat: {new Date(health.timestamp).toLocaleTimeString()}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* TAB 4: IMMUTABLE AUDIT LOGS */}
      {activeTab === 'audit' && (
        <section className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900 text-white text-xs font-bold">
                <Lock className="w-3.5 h-3.5 text-teal-400" />
                Read-Only / Immutable
              </span>
              <span className="text-xs text-slate-600">
                Append-only compliance ledger. Edit &amp; delete operations are prohibited.
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Search user, target, details..."
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <select
                value={auditRole}
                onChange={(e) => setAuditRole(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
              >
                <option value="ALL">All Roles</option>
                <option value={ROLES.WORKER}>Healthcare Worker</option>
                <option value={ROLES.OPHTHALMOLOGIST}>Ophthalmologist</option>
                <option value={ROLES.ADMIN}>Administrator</option>
                <option value="Anonymous">Anonymous</option>
              </select>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600 uppercase">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Target ID</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 whitespace-nowrap text-slate-600 font-mono">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <div className="font-semibold text-slate-900">{log.user_name}</div>
                      <div className="text-[11px] text-slate-500">{log.user_email}</div>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">{log.role}</td>
                    <td className="py-2.5 px-4 whitespace-nowrap font-mono font-bold text-slate-800">{log.action}</td>
                    <td className="py-2.5 px-4 whitespace-nowrap font-mono text-teal-800">{log.target_id}</td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded font-semibold ${
                          log.status.startsWith('200')
                            ? 'bg-emerald-50 text-emerald-800'
                            : 'bg-rose-50 text-rose-800'
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Create / Edit User Modal */}
      {userModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-900">
                {editingUser ? 'Edit User & Role' : 'Create Clinical User'}
              </h2>
              <button
                type="button"
                onClick={() => setUserModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {userError && (
              <div className="mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {userError}
              </div>
            )}

            <form onSubmit={handleSaveUser} noValidate className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  value={userForm.name}
                  onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
                {userFieldErrors.name && <p className="text-xs text-rose-600 mt-1">{userFieldErrors.name}</p>}
              </div>
              {!editingUser && (
                <>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Email Address *</label>
                    <input
                      type="email"
                      value={userForm.email}
                      onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                      placeholder="doctor@clinic.org"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                    {userFieldErrors.email && <p className="text-xs text-rose-600 mt-1">{userFieldErrors.email}</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Temporary Password (min 8 chars) *</label>
                    <input
                      type="password"
                      value={userForm.password}
                      onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                    {userFieldErrors.password && <p className="text-xs text-rose-600 mt-1">{userFieldErrors.password}</p>}
                  </div>
                </>
              )}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Assigned Role *</label>
                <select
                  value={userForm.role}
                  onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value={ROLES.WORKER}>{ROLES.WORKER}</option>
                  <option value={ROLES.OPHTHALMOLOGIST}>{ROLES.OPHTHALMOLOGIST}</option>
                  <option value={ROLES.ADMIN}>{ROLES.ADMIN}</option>
                </select>
                {userFieldErrors.role && <p className="text-xs text-rose-600 mt-1">{userFieldErrors.role}</p>}
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Clinic / Facility</label>
                <input
                  type="text"
                  value={userForm.facility}
                  onChange={(e) => setUserForm({ ...userForm, facility: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
                {userFieldErrors.facility && <p className="text-xs text-rose-600 mt-1">{userFieldErrors.facility}</p>}
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setUserModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold cursor-pointer"
                >
                  {editingUser ? 'Save Changes' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
