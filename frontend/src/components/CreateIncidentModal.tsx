import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertOctagon, X } from 'lucide-react';
import type { SeverityLevel } from '../types/nexus';

interface CreateIncidentModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (payload: {
    title: string;
    summary: string;
    severity: SeverityLevel;
    service: string;
    environment: string;
    commander: string;
    error_rate: number;
    latency_p99_ms: number;
    impacted_users: number;
  }) => Promise<void>;
}

export const CreateIncidentModal: React.FC<CreateIncidentModalProps> = ({
  open,
  onClose,
  onCreate,
}) => {
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [severity, setSeverity] = useState<SeverityLevel>('SEV2');
  const [service, setService] = useState('api-gateway');
  const [environment, setEnvironment] = useState('production');
  const [commander, setCommander] = useState('On-Call SRE');
  const [errorRate, setErrorRate] = useState('2.5');
  const [latency, setLatency] = useState('650');
  const [impactedUsers, setImpactedUsers] = useState('1200');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onCreate({
        title: title.trim(),
        summary: summary.trim(),
        severity,
        service: service.trim(),
        environment: environment.trim(),
        commander: commander.trim(),
        error_rate: Number(errorRate) || 0,
        latency_p99_ms: Math.max(0, Math.round(Number(latency) || 0)),
        impacted_users: Math.max(0, Math.round(Number(impactedUsers) || 0)),
      });
      setTitle('');
      setSummary('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create incident');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            className="w-full max-w-lg rounded-2xl bg-[#0d131f] border border-slate-700/80 shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30">
                  <AlertOctagon className="w-4 h-4 text-rose-400" />
                </div>
                <h2 className="text-base font-semibold text-slate-100">Declare Incident</h2>
              </div>
              <button
                onClick={onClose}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {error && (
                <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Incident Title
                </label>
                <input
                  required
                  minLength={3}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Checkout API 502 spike in us-west-2"
                  className="w-full px-3 py-2 rounded-lg bg-[#070b12] border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Severity</label>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as SeverityLevel)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070b12] border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                  >
                    <option value="SEV1">SEV1 — Critical</option>
                    <option value="SEV2">SEV2 — Major</option>
                    <option value="SEV3">SEV3 — Minor</option>
                    <option value="SEV4">SEV4 — Low</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Service</label>
                  <input
                    required
                    value={service}
                    onChange={(e) => setService(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070b12] border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Environment
                  </label>
                  <input
                    required
                    value={environment}
                    onChange={(e) => setEnvironment(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070b12] border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Incident Commander
                  </label>
                  <input
                    required
                    value={commander}
                    onChange={(e) => setCommander(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070b12] border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Error Rate (%)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={errorRate}
                    onChange={(e) => setErrorRate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070b12] border border-slate-800 text-sm font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">P99 (ms)</label>
                  <input
                    type="number"
                    min="0"
                    value={latency}
                    onChange={(e) => setLatency(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070b12] border border-slate-800 text-sm font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Impacted Users
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={impactedUsers}
                    onChange={(e) => setImpactedUsers(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#070b12] border border-slate-800 text-sm font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Symptoms & Initial Context
                </label>
                <textarea
                  required
                  minLength={5}
                  rows={3}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Describe observed alerts, failing endpoints, recent deploys, or blast radius..."
                  className="w-full px-3 py-2 rounded-lg bg-[#070b12] border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white transition-colors"
                >
                  {submitting ? 'Declaring...' : 'Declare Incident'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
