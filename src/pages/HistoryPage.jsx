import React, { useCallback, useEffect, useState } from 'react';
import { History, Search, Eye, FileText } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import RiskBadge from '../components/RiskBadge';
import ReportModal from '../components/ReportModal';

function formatTopFindings(s) {
  if (!s.iqa.accepted || !s.probabilities) {
    return `${s.iqa.code} (Halted)`;
  }
  const sorted = Object.entries(s.probabilities).sort((a, b) => b[1] - a[1]);
  const [topKey, topVal] = sorted[0];
  const [secKey, secVal] = sorted[1];
  if (topVal < 35) return 'No Significant Finding';
  if (secVal >= 50) return `${topKey} ${topVal.toFixed(0)}%, ${secKey} ${secVal.toFixed(0)}%`;
  return `${topKey} ${topVal.toFixed(1)}%`;
}

export default function HistoryPage({ onOpenResult }) {
  const { isWorker, settings } = useAuth();
  const [screenings, setScreenings] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [eyeSide, setEyeSide] = useState('ALL');
  const [triageTier, setTriageTier] = useState('ALL');

  const [pdfScreening, setPdfScreening] = useState(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getScreenings({
        search,
        dateFrom,
        dateTo,
        eyeSide,
        triageTier,
      });
      setScreenings(res.data);
    } catch {
      setScreenings([]);
    } finally {
      setLoading(false);
    }
  }, [search, dateFrom, dateTo, eyeSide, triageTier]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
          <History className="w-6 h-6 text-teal-700" />
          Screening History
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          {isWorker
            ? 'Showing screenings for your own registered patients only (newest-first).'
            : 'Showing all clinic screening sessions across workers (newest-first).'}
        </p>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-4">
            <label htmlFor="hist-search" className="block text-xs font-semibold text-slate-600 mb-1">
              Patient ID, Name, or Session
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="hist-search"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="RS-PT-... or Name"
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="hist-from" className="block text-xs font-semibold text-slate-600 mb-1">
              From Date
            </label>
            <input
              id="hist-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="hist-to" className="block text-xs font-semibold text-slate-600 mb-1">
              To Date
            </label>
            <input
              id="hist-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="hist-eye" className="block text-xs font-semibold text-slate-600 mb-1">
              Eye Side
            </label>
            <select
              id="hist-eye"
              value={eyeSide}
              onChange={(e) => setEyeSide(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              <option value="ALL">All Eyes (OD/OS)</option>
              <option value="OD">OD (Right Eye)</option>
              <option value="OS">OS (Left Eye)</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="hist-triage" className="block text-xs font-semibold text-slate-600 mb-1">
              Triage Status
            </label>
            <select
              id="hist-triage"
              value={triageTier}
              onChange={(e) => setTriageTier(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              <option value="ALL">All Triage Tiers</option>
              <option value="High">High Risk / Referral</option>
              <option value="Moderate">Moderate Risk</option>
              <option value="Low">Low Risk / NSF</option>
              <option value="Not Assessable">Not Assessable (IQA)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Results Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading screening history...</div>
        ) : screenings.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No screening records match your current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600 uppercase tracking-wider">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Patient ID</th>
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Eye</th>
                  <th className="py-3 px-4">IQA Score</th>
                  <th className="py-3 px-4">Top Findings</th>
                  <th className="py-3 px-4">Risk Badge</th>
                  <th className="py-3 px-4">Review Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs sm:text-sm">
                {screenings.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-600">
                      <div>{new Date(s.created_at).toLocaleDateString()}</div>
                      <div className="text-[11px] text-slate-400">
                        {new Date(s.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200">
                        {s.patient_id}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">{s.patient_name}</td>
                    <td className="py-3 px-4 font-bold text-teal-800 whitespace-nowrap">{s.eye_side}</td>
                    <td className="py-3 px-4 whitespace-nowrap font-mono font-bold">
                      <span className={s.iqa.accepted ? 'text-emerald-700' : 'text-rose-700'}>
                        {s.iqa.score}/100
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">{formatTopFindings(s)}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <RiskBadge tier={s.triage.effective_tier} size="sm" />
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold border border-slate-200">
                        {s.review.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenResult(s)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => setPdfScreening(s)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          PDF
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {pdfScreening && (
        <ReportModal screening={pdfScreening} settings={settings} onClose={() => setPdfScreening(null)} />
      )}
    </div>
  );
}
