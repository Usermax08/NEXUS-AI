import React from 'react';
import type { IncidentStatus, IntegrationStatusItem, SeverityLevel } from '../types/nexus';

const SEVERITY_STYLES: Record<SeverityLevel, string> = {
  SEV1: 'bg-rose-500/15 text-rose-300 border-rose-500/35 ring-rose-500/20',
  SEV2: 'bg-amber-500/15 text-amber-300 border-amber-500/35 ring-amber-500/20',
  SEV3: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35 ring-cyan-500/20',
  SEV4: 'bg-slate-500/15 text-slate-300 border-slate-500/35 ring-slate-500/20',
};

const STATUS_STYLES: Record<IncidentStatus, { pill: string; dot: string; label: string }> = {
  investigating: {
    pill: 'bg-rose-500/10 text-rose-300 border-rose-500/30',
    dot: 'bg-rose-400 animate-pulse',
    label: 'Investigating',
  },
  identified: {
    pill: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
    dot: 'bg-amber-400',
    label: 'Identified',
  },
  monitoring: {
    pill: 'bg-sky-500/10 text-sky-300 border-sky-500/30',
    dot: 'bg-sky-400',
    label: 'Monitoring',
  },
  resolved: {
    pill: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30',
    dot: 'bg-emerald-400',
    label: 'Resolved',
  },
};

export const SeverityBadge: React.FC<{ severity: SeverityLevel }> = ({ severity }) => (
  <span
    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold tracking-wide border ${SEVERITY_STYLES[severity]}`}
  >
    {severity}
  </span>
);

export const IncidentStatusBadge: React.FC<{ status: IncidentStatus }> = ({ status }) => {
  const cfg = STATUS_STYLES[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${cfg.pill}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
};

export const IntegrationBadge: React.FC<{ item: IntegrationStatusItem }> = ({ item }) => {
  const color =
    item.status === 'connected'
      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
      : item.status === 'unconfigured'
        ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
        : 'border-rose-500/30 bg-rose-500/10 text-rose-300';

  const dot =
    item.status === 'connected'
      ? 'bg-emerald-400'
      : item.status === 'unconfigured'
        ? 'bg-amber-400'
        : 'bg-rose-400';

  return (
    <span
      title={item.detail}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border ${color}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
      <span>{item.name}</span>
      <span className="opacity-70 text-[10px] uppercase tracking-wider">
        {item.status === 'connected' ? 'ready' : item.status}
      </span>
    </span>
  );
};
