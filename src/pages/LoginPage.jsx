import React, { useState } from 'react';
import {
  Eye,
  Lock,
  User,
  ShieldCheck,
  Stethoscope,
  UserCheck,
  Settings,
  AlertTriangle,
  BookOpen,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const DEMO_ACCOUNTS = [
  {
    role: 'Healthcare Worker',
    username: 'healthcare',
    desc: 'Patient intake, consent, 20D capture & IQA screening',
    icon: UserCheck,
    accent: 'border-teal-200 bg-teal-50/70 hover:bg-teal-100/70 text-teal-900',
    badge: 'bg-teal-700 text-white',
  },
  {
    role: 'Ophthalmologist',
    username: 'ophthalmologist',
    desc: 'Teleophthalmology queue, Grad-CAM, triage override',
    icon: Stethoscope,
    accent: 'border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100/70 text-indigo-900',
    badge: 'bg-indigo-700 text-white',
  },
  {
    role: 'Administrator',
    username: 'admin',
    desc: 'Users, AI thresholds, model health & audit logs',
    icon: Settings,
    accent: 'border-slate-300 bg-slate-100/80 hover:bg-slate-200/70 text-slate-900',
    badge: 'bg-slate-800 text-white',
  },
];

export default function LoginPage({ onOpenGuide }) {
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError(null);
    const errors = {};
    const trimmedUser = username.trim();
    if (!trimmedUser || trimmedUser.length < 3) {
      errors.username = 'Username or email must be at least 3 characters.';
    } else if (/\s/.test(trimmedUser)) {
      errors.username = 'Username or email cannot contain spaces.';
    }
    if (!password) {
      errors.password = 'Password is required.';
    } else if (password.length < 6) {
      errors.password = 'Password must be at least 6 characters.';
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    setSubmitting(true);
    try {
      await login({ email: trimmedUser, password, isDemoQuickLogin: false });
    } catch (err) {
      const status = err?.response?.status || 500;
      const code = err?.response?.data?.error_code || 'AUTH_ERROR';
      const msg = err?.response?.data?.message || 'Unable to sign in.';
      setError({ status, code, msg });
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickDemoLogin = async (demoUsername) => {
    setError(null);
    setSubmitting(true);
    try {
      await login({ email: demoUsername, password: '', isDemoQuickLogin: true });
    } catch (err) {
      const status = err?.response?.status || 500;
      const code = err?.response?.data?.error_code || 'AUTH_ERROR';
      const msg = err?.response?.data?.message || 'Unable to sign in.';
      setError({ status, code, msg });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-teal-950 flex flex-col justify-between p-4 sm:p-6">
      <div className="max-w-5xl w-full mx-auto flex items-center justify-between text-slate-200 py-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-teal-500/20 border border-teal-400/40 flex items-center justify-center text-teal-300">
            <Eye className="w-5 h-5" />
          </div>
          <div>
            <span className="font-bold tracking-tight text-white text-lg">RetiSight</span>
            <span className="hidden sm:inline-block ml-2 text-xs px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-200 border border-teal-400/30">
              Clinical Triage
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenGuide}
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-teal-200 hover:text-white px-3 py-1.5 rounded-lg border border-teal-500/30 bg-teal-900/40 hover:bg-teal-800/50 transition cursor-pointer"
        >
          <BookOpen className="w-4 h-4" />
          User &amp; Hardware Guide
        </button>
      </div>

      <main className="max-w-5xl w-full mx-auto my-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Info + Quick Demo Bar */}
        <section className="lg:col-span-7 bg-white/95 backdrop-blur rounded-2xl shadow-2xl border border-slate-200 p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-xs font-semibold">
              <ShieldCheck className="w-4 h-4 text-teal-700" />
              Smartphone 20D Fundus + AI Multi-Retinal Screening
            </div>
            <h1 className="mt-4 text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Point-of-Care Retinal Triage &amp; Teleophthalmology
            </h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Connected to MongoDB Cloud for patient intake, informed consent, retinal screening, teleophthalmology
              review, and immutable audit logging.
            </p>

            {/* Temporary Quick Demo Login Bar */}
            <div className="mt-6">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                Quick Demo Login (Temporary)
              </h2>

              <div className="grid grid-cols-1 gap-2.5">
                {DEMO_ACCOUNTS.map((acc) => {
                  const Icon = acc.icon;
                  return (
                    <button
                      key={acc.username}
                      type="button"
                      disabled={submitting}
                      onClick={() => handleQuickDemoLogin(acc.username)}
                      className={`w-full text-left p-3.5 rounded-xl border transition flex items-center justify-between gap-3 cursor-pointer disabled:opacity-60 ${acc.accent}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`p-2 rounded-lg shrink-0 ${acc.badge}`}>
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm">{acc.role}</span>
                            <span className="text-xs font-mono opacity-75">{acc.username}</span>
                          </div>
                          <p className="text-xs opacity-80 mt-0.5 truncate">{acc.desc}</p>
                        </div>
                      </div>
                      <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-white/80 border border-black/10 shrink-0">
                        Sign In →
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-200 text-xs text-slate-500">
            <strong>Screening Support Only:</strong> AI outputs and Grad-CAM heatmaps are assistive visualizations, not
            a medical diagnosis.
          </div>
        </section>

        {/* Right Standard Credentials Form */}
        <section className="lg:col-span-5 bg-white rounded-2xl shadow-2xl border border-slate-200 p-6 sm:p-8 flex flex-col justify-center">
          <h2 className="text-xl font-bold text-slate-900">Sign in with Credentials</h2>
          <p className="text-sm text-slate-500 mt-1">
            Role-based access enforced per clinic assignment.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-sm flex items-start gap-2.5"
            >
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-xs uppercase tracking-wide">
                  HTTP {error.status} • {error.code}
                </div>
                <p className="text-xs mt-0.5">{error.msg}</p>
              </div>
            </div>
          )}

          <form onSubmit={handleLogin} noValidate className="mt-5 space-y-4">
            <div>
              <label htmlFor="login-username" className="block text-sm font-semibold text-slate-700 mb-1.5">
                Username or Email
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (fieldErrors.username) setFieldErrors((p) => ({ ...p, username: '' }));
                  }}
                  placeholder="healthcare / ophthalmologist / admin"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                />
              </div>
              {fieldErrors.username && <p className="text-xs text-rose-600 mt-1">{fieldErrors.username}</p>}
            </div>

            <div>
              <label htmlFor="login-password" className="block text-sm font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: '' }));
                  }}
                  placeholder="••••••••••••"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                />
              </div>
              {fieldErrors.password && <p className="text-xs text-rose-600 mt-1">{fieldErrors.password}</p>}
              <p className="text-xs text-slate-500 mt-1.5">
                Shared password: <code className="bg-slate-100 px-1.5 py-0.5 rounded">retisight123</code>
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold text-sm shadow-sm transition disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Authenticating...' : 'Sign In'}
            </button>
          </form>

          <div className="mt-6 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
            <div className="font-semibold text-slate-800">Account Provisioning Policy</div>
            <p>
              Self-registration is disabled. Only an authorized <strong>Administrator</strong> can provision or
              deactivate clinical accounts.
            </p>
          </div>
        </section>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-center text-xs text-slate-400 py-2">
        RetiSight Clinical Screening Interface • Pseudonymous Patient Workflow • ISO 15004-2 Optical Safety Compliant
      </footer>
    </div>
  );
}
