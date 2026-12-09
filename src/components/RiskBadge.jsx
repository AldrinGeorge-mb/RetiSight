import React from 'react';
import { CheckCircle2, AlertTriangle, AlertOctagon, Ban } from 'lucide-react';

// Accessible Risk Badge: ALWAYS pairs Text + Icon + Color (never color alone)
export default function RiskBadge({ tier, label, size = 'md' }) {
  const normalized = (tier || '').toLowerCase();

  let config = {
    bg: 'bg-slate-100 border-slate-300 text-slate-800',
    icon: Ban,
    text: label || tier || 'Not Assessable',
  };

  if (normalized === 'high') {
    config = {
      bg: 'bg-rose-50 border-rose-300 text-rose-900',
      icon: AlertOctagon,
      text: label || 'High Risk',
    };
  } else if (normalized === 'moderate') {
    config = {
      bg: 'bg-amber-50 border-amber-300 text-amber-900',
      icon: AlertTriangle,
      text: label || 'Moderate Risk',
    };
  } else if (normalized === 'low') {
    config = {
      bg: 'bg-emerald-50 border-emerald-300 text-emerald-900',
      icon: CheckCircle2,
      text: label || 'Low Risk',
    };
  } else if (normalized === 'not assessable' || normalized === 'rejected') {
    config = {
      bg: 'bg-slate-200 border-slate-400 text-slate-900',
      icon: Ban,
      text: label || 'Not Assessable',
    };
  }

  const Icon = config.icon;
  const padding = size === 'sm' ? 'px-2 py-0.5 text-xs gap-1' : 'px-3 py-1 text-xs sm:text-sm gap-1.5';
  const iconSize = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';

  return (
    <span
      className={`inline-flex items-center font-bold rounded-full border whitespace-nowrap ${padding} ${config.bg}`}
    >
      <Icon className={`${iconSize} shrink-0`} aria-hidden="true" />
      <span>{config.text}</span>
    </span>
  );
}
