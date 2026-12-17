import React, { useState } from 'react';
import { CheckCircle2, KeyRound, RefreshCw, Server, XCircle, AlertTriangle } from 'lucide-react';
import type { IntegrationsStatus, IntegrationStatusItem } from '../types/nexus';

interface IntegrationsPanelProps {
  integrations: IntegrationsStatus | null;
  onVerifyLive: () => Promise<void>;
}

const StatusCard: React.FC<{ item: IntegrationStatusItem; envHint: string }> = ({
  item,
  envHint,
}) => {
  const Icon =
    item.status === 'connected'
      ? CheckCircle2
      : item.status === 'unconfigured'
        ? AlertTriangle
        : XCircle;
  const iconColor =
    item.status === 'connected'
      ? 'text-emerald-400'
      : item.status === 'unconfigured'
        ? 'text-amber-400'
        : 'text-rose-400';

  return (
    <div className="rounded-xl bg-[#0d131f] border border-slate-800/80 p-4 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <Icon className={`w-4 h-4 ${iconColor}`} />
          <h3 className="text-sm font-semibold text-slate-100">{item.name}</h3>
        </div>
        <span className="text-[11px] font-mono uppercase px-2 py-0.5 rounded bg-[#070b12] border border-slate-800 text-slate-300">
          {item.status}
        </span>
      </div>
      <p className="text-xs text-slate-300 leading-relaxed">{item.detail}</p>
      {item.model_or_endpoint && (
        <p className="text-[11px] font-mono text-cyan-300 break-all">{item.model_or_endpoint}</p>
      )}
      <div className="pt-2 border-t border-slate-800/80 text-[11px] font-mono text-slate-500">
        {envHint}
      </div>
    </div>
  );
};

export const IntegrationsPanel: React.FC<IntegrationsPanelProps> = ({
  integrations,
  onVerifyLive,
}) => {
  const [probing, setProbing] = useState(false);

  const handleProbe = async () => {
    setProbing(true);
    try {
      await onVerifyLive();
    } finally {
      setProbing(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-[#0d131f] border border-slate-800/80 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-slate-800 border border-slate-700">
            <Server className="w-5 h-5 text-cyan-300" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Backend Integrations & Credential Readiness
            </h2>
            <p className="text-xs text-slate-400">
              No fake or mocked API responses. Configure real credentials in{' '}
              <code className="text-cyan-300">backend/.env</code>.
            </p>
          </div>
        </div>
        <button
          onClick={handleProbe}
          disabled={probing}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${probing ? 'animate-spin' : ''}`} />
          {probing ? 'Probing Live APIs...' : 'Verify Live Connectivity'}
        </button>
      </div>

      {integrations && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <StatusCard item={integrations.database} envHint="DATABASE_PATH=./data/nexus.db" />
          <StatusCard
            item={integrations.groq}
            envHint="GROQ_API_KEY + GROQ_MODEL in backend/.env"
          />
          <StatusCard
            item={integrations.hindsight}
            envHint="HINDSIGHT_BASE_URL + HINDSIGHT_API_KEY + HINDSIGHT_BANK_ID"
          />
        </div>
      )}

      <div className="rounded-xl bg-[#0d131f] border border-slate-800/80 p-4 space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
          <KeyRound className="w-4 h-4 text-amber-400" />
          <span>Secure Credential Setup</span>
        </div>
        <pre className="p-3 rounded-lg bg-[#070b12] border border-slate-800 text-xs font-mono text-slate-300 overflow-x-auto">
{`# Copy template and add your real secrets (never committed to git):
cp backend/.env.example backend/.env

# Required keys inside backend/.env:
GROQ_API_KEY=gsk_...
GROQ_MODEL=llama-3.3-70b-versatile
HINDSIGHT_BASE_URL=https://api.hindsight.ai   # or http://localhost:8888
HINDSIGHT_API_KEY=hs_...
HINDSIGHT_BANK_ID=nexus-incidents`}
        </pre>
      </div>
    </div>
  );
};
