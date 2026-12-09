import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardCheck, Eye, Lock, Calendar, Search } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import RiskBadge from '../components/RiskBadge';

function getTopFindingsSummary(probs) {
  if (!probs) return 'Not Assessable';
  const sorted = Object.entries(probs).sort((a, b) => b[1] - a[1]);
  return sorted
    .slice(0, 2)
    .map(([k, v]) => `${k}: ${v.toFixed(0)}%`)
    .join(' • ');
}

export default function ReviewQueuePage({ onOpenResult }) {
  const { isAdmin } = useAuth();
  const [cases, setCases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('Pending Specialist Review');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getScreenings({
        queueOnly: true,
        reviewStatus: statusFilter,
        dateFrom,
        dateTo,
        search,
      });
      setCases(res.data);
    } catch {
      setCases([]);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, dateFrom, dateTo, search]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
            <ClipboardCheck className="w-6 h-6 text-indigo-700" />
            Teleophthalmology Review Queue
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {isAdmin
              ? 'Administrator read-only oversight of teleophthalmology case triage and turnaround.'
              : 'Inspect Grad-CAM heatmaps, record clinical notes, override AI triage, and close cases.'}
          </p>
        </div>

        {isAdmin && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold self-start">
            <Lock className="w-3.5 h-3.5" />
            Read-Only Admin Oversight
          </span>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          {['Pending Specialist Review', 'Reviewed', 'Closed', 'ALL'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                statusFilter === st
                  ? 'bg-indigo-700 text-white border-indigo-700'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {st === 'ALL' ? 'All Assessable Cases' : st}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1">
          <div className="sm:col-span-6 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by Patient ID (RS-PT-...), Name, or Session..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>
          <div className="sm:col-span-3">
            <input
              type="date"
              aria-label="Queue date from"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>
          <div className="sm:col-span-3">
            <input
              type="date"
              aria-label="Queue date to"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>
        </div>
      </div>

      {/* Queue List */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading review queue...</div>
        ) : cases.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No cases match the selected review status and date range.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {cases.map((c) => (
              <div
                key={c.id}
                onClick={() => onOpenResult(c)}
                className="p-4 sm:p-5 hover:bg-indigo-50/40 transition flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-900 text-white">
                      {c.patient_id}
                    </span>
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-teal-50 text-teal-900 border border-teal-200">
                      {c.eye_side}
                    </span>
                    <RiskBadge tier={c.triage.effective_tier} label={c.triage.effective_status} size="sm" />
                    {c.triage.overridden && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-indigo-100 text-indigo-800">
                        Overridden
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-bold text-slate-900">
                    {c.patient_name}{' '}
                    <span className="font-normal text-slate-500">
                      ({c.patient_age}y, {c.patient_gender}) • Top Findings: {getTopFindingsSummary(c.probabilities)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      {new Date(c.created_at).toLocaleString()}
                    </span>
                    <span>IQA: {c.iqa.score}/100</span>
                    <span>Uploaded by: {c.created_by_name}</span>
                    <span>Status: <strong>{c.review.status}</strong></span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenResult(c);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold shadow-xs shrink-0 cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  {isAdmin ? 'Inspect Case' : 'Review Case'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
