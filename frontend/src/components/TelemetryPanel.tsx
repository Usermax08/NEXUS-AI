import React from 'react';
import { motion } from 'framer-motion';
import { Activity, AlertTriangle, Clock, Users } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardOverview } from '../types/nexus';

interface TelemetryPanelProps {
  overview: DashboardOverview | null;
}

const SEV_COLORS: Record<string, string> = {
  SEV1: '#f43f5e',
  SEV2: '#f59e0b',
  SEV3: '#06b6d4',
  SEV4: '#64748b',
};

export const TelemetryPanel: React.FC<TelemetryPanelProps> = ({ overview }) => {
  if (!overview) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 animate-pulse">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 rounded-xl bg-[#0d131f] border border-slate-800/80" />
        ))}
      </div>
    );
  }

  const kpis = [
    {
      label: 'Active Incidents',
      value: overview.active_incidents,
      sub: `${overview.resolved_count} resolved`,
      icon: Activity,
      accent: 'text-cyan-400',
      bg: 'bg-cyan-500/10 border-cyan-500/20',
    },
    {
      label: 'Critical SEV1',
      value: overview.sev1_count,
      sub: 'Immediate command',
      icon: AlertTriangle,
      accent: overview.sev1_count > 0 ? 'text-rose-400' : 'text-emerald-400',
      bg:
        overview.sev1_count > 0
          ? 'bg-rose-500/10 border-rose-500/25'
          : 'bg-emerald-500/10 border-emerald-500/20',
    },
    {
      label: 'Mean P99 Latency',
      value: `${overview.mean_p99_ms.toLocaleString()} ms`,
      sub: 'Across active incidents',
      icon: Clock,
      accent: 'text-amber-400',
      bg: 'bg-amber-500/10 border-amber-500/20',
    },
    {
      label: 'Impacted Users',
      value: overview.total_impacted_users.toLocaleString(),
      sub: 'Estimated active blast radius',
      icon: Users,
      accent: 'text-indigo-400',
      bg: 'bg-indigo-500/10 border-indigo-500/20',
    },
  ];

  const chartSeries = overview.telemetry_series.map((pt) => ({
    time: new Date(pt.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    errorRate: pt.error_rate,
    p99: pt.latency_p99_ms,
    rps: pt.throughput_rps,
  }));

  const sevData = ['SEV1', 'SEV2', 'SEV3', 'SEV4'].map((sev) => ({
    name: sev,
    count: overview.severity_breakdown[sev] ?? 0,
  }));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <motion.div
              key={kpi.label}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: idx * 0.04 }}
              className="rounded-xl bg-[#0d131f] border border-slate-800/80 p-3.5 flex items-start justify-between"
            >
              <div>
                <p className="text-[11px] uppercase tracking-wider text-slate-400 font-medium">
                  {kpi.label}
                </p>
                <p className="mt-1 text-2xl font-semibold font-mono text-slate-100">{kpi.value}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">{kpi.sub}</p>
              </div>
              <div className={`p-2 rounded-lg border ${kpi.bg}`}>
                <Icon className={`w-4 h-4 ${kpi.accent}`} />
              </div>
            </motion.div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="lg:col-span-2 rounded-xl bg-[#0d131f] border border-slate-800/80 p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Edge Mesh Telemetry (24h)
              </h3>
              <p className="text-xs text-slate-400">
                P99 verification latency (ms) and 5xx error rate (%)
              </p>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-slate-400 font-mono">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-cyan-400" />
                P99 (ms)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-rose-400" />
                Error (%)
              </span>
            </div>
          </div>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartSeries} margin={{ top: 5, right: 8, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="p99Grad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="errGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis dataKey="time" stroke="#64748b" fontSize={11} tickLine={false} />
                <YAxis yAxisId="left" stroke="#64748b" fontSize={11} tickLine={false} />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  stroke="#64748b"
                  fontSize={11}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0b111d',
                    borderColor: '#1e293b',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                  }}
                />
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="p99"
                  name="P99 Latency (ms)"
                  stroke="#06b6d4"
                  strokeWidth={2}
                  fill="url(#p99Grad)"
                />
                <Area
                  yAxisId="right"
                  type="monotone"
                  dataKey="errorRate"
                  name="Error Rate (%)"
                  stroke="#f43f5e"
                  strokeWidth={2}
                  fill="url(#errGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl bg-[#0d131f] border border-slate-800/80 p-4 flex flex-col">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-slate-100">Severity Distribution</h3>
            <p className="text-xs text-slate-400">SQLite incident queue breakdown</p>
          </div>
          <div className="h-44 w-full flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sevData} margin={{ top: 5, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} tickLine={false} />
                <YAxis allowDecimals={false} stroke="#64748b" fontSize={11} tickLine={false} />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.06)' }}
                  contentStyle={{
                    backgroundColor: '#0b111d',
                    borderColor: '#1e293b',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Incidents" radius={[6, 6, 0, 0]}>
                  {sevData.map((entry) => (
                    <Cell key={entry.name} fill={SEV_COLORS[entry.name] ?? '#64748b'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
