import React, { useEffect, useState } from 'react';
import { Brain, DatabaseZap, Search, Sparkles, AlertCircle } from 'lucide-react';
import { ApiError, nexusApi } from '../api/client';
import type { Incident, IntegrationsStatus, MemoryAuditItem, MemoryRecallItem } from '../types/nexus';

interface MemoryConsoleProps {
  incidents: Incident[];
  integrations: IntegrationsStatus | null;
}

export const MemoryConsole: React.FC<MemoryConsoleProps> = ({ incidents, integrations }) => {
  const [retainContent, setRetainContent] = useState('');
  const [retainIncidentId, setRetainIncidentId] = useState<string>('');
  const [recallQuery, setRecallQuery] = useState('auth-gateway certificate rotation 503');
  const [reflectQuery, setReflectQuery] = useState(
    'What recurring patterns and mitigations appear across recent production incidents?',
  );

  const [recalled, setRecalled] = useState<MemoryRecallItem[]>([]);
  const [reflection, setReflection] = useState<string | null>(null);
  const [auditLog, setAuditLog] = useState<MemoryAuditItem[]>([]);
  const [busyOp, setBusyOp] = useState<'retain' | 'recall' | 'reflect' | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  const loadAudit = async () => {
    try {
      const items = await nexusApi.listMemoryAudit(20);
      setAuditLog(items);
    } catch {
      // ignore initial load errors
    }
  };

  useEffect(() => {
    loadAudit();
  }, []);

  const handleError = (err: unknown) => {
    if (err instanceof ApiError && err.status === 503) {
      setNotice({
        type: 'warn',
        text: `${err.detail} Configure HINDSIGHT_BASE_URL and HINDSIGHT_API_KEY in backend/.env.`,
      });
    } else {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Hindsight operation failed.',
      });
    }
  };

  const handleRetain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!retainContent.trim()) return;
    setBusyOp('retain');
    setNotice(null);
    try {
      const res = await nexusApi.retainMemory({
        content: retainContent.trim(),
        incident_id: retainIncidentId || null,
      });
      setNotice({
        type: 'ok',
        text: `Retained into Hindsight bank '${res.bank_id}'.`,
      });
      setRetainContent('');
      await loadAudit();
    } catch (err) {
      handleError(err);
      await loadAudit();
    } finally {
      setBusyOp(null);
    }
  };

  const handleRecall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recallQuery.trim()) return;
    setBusyOp('recall');
    setNotice(null);
    try {
      const res = await nexusApi.recallMemory({ query: recallQuery.trim(), limit: 8 });
      setRecalled(res.results);
      setNotice({
        type: 'ok',
        text: `Recalled ${res.results.length} memory unit(s) from '${res.bank_id}'.`,
      });
      await loadAudit();
    } catch (err) {
      handleError(err);
      await loadAudit();
    } finally {
      setBusyOp(null);
    }
  };

  const handleReflect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reflectQuery.trim()) return;
    setBusyOp('reflect');
    setNotice(null);
    try {
      const res = await nexusApi.reflectMemory({ query: reflectQuery.trim() });
      setReflection(res.text);
      setNotice({
        type: 'ok',
        text: `Hindsight reflection completed on bank '${res.bank_id}'.`,
      });
      await loadAudit();
    } catch (err) {
      handleError(err);
      await loadAudit();
    } finally {
      setBusyOp(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-[#0d131f] border border-slate-800/80 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-indigo-500/15 border border-indigo-500/30">
            <Brain className="w-5 h-5 text-indigo-300" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Hindsight Persistent Memory Console
            </h2>
            <p className="text-xs text-slate-400">
              Direct Retain, Recall, and Reflect primitives backed by{' '}
              <code className="text-indigo-300">hindsight-client</code>
            </p>
          </div>
        </div>
        <div className="text-xs font-mono text-slate-400">
          {integrations?.hindsight.configured
            ? integrations.hindsight.model_or_endpoint
            : 'HINDSIGHT_BASE_URL not configured'}
        </div>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
            notice.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : notice.type === 'warn'
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
          }`}
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{notice.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Retain */}
        <form
          onSubmit={handleRetain}
          className="rounded-xl bg-[#0d131f] border border-slate-800/80 p-4 space-y-3"
        >
          <div className="flex items-center gap-2">
            <DatabaseZap className="w-4 h-4 text-indigo-400" />
            <h3 className="text-sm font-semibold text-slate-100">Retain Learning</h3>
          </div>
          <select
            value={retainIncidentId}
            onChange={(e) => setRetainIncidentId(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-[#070b12] border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
          >
            <option value="">Global Bank (no specific incident)</option>
            {incidents.map((inc) => (
              <option key={inc.id} value={inc.id}>
                {inc.id} — {inc.service}
              </option>
            ))}
          </select>
          <textarea
            rows={4}
            required
            value={retainContent}
            onChange={(e) => setRetainContent(e.target.value)}
            placeholder="Record confirmed root cause, mitigation playbook, or dependency behavior..."
            className="w-full px-3 py-2 rounded-lg bg-[#070b12] border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
          />
          <button
            type="submit"
            disabled={busyOp === 'retain'}
            className="w-full py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white transition-colors"
          >
            {busyOp === 'retain' ? 'Retaining...' : 'Retain to Hindsight'}
          </button>
        </form>

        {/* Recall */}
        <div className="rounded-xl bg-[#0d131f] border border-slate-800/80 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Search className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-100">Recall Memories</h3>
          </div>
          <form onSubmit={handleRecall} className="space-y-2.5">
            <input
              value={recallQuery}
              onChange={(e) => setRecallQuery(e.target.value)}
              placeholder="Semantic + temporal + graph query..."
              className="w-full px-3 py-2 rounded-lg bg-[#070b12] border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
            />
            <button
              type="submit"
              disabled={busyOp === 'recall'}
              className="w-full py-2 rounded-lg text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white transition-colors"
            >
              {busyOp === 'recall' ? 'Recalling...' : 'Recall Context'}
            </button>
          </form>
          <div className="space-y-2 max-h-52 overflow-y-auto">
            {recalled.length === 0 ? (
              <p className="text-xs text-slate-500">
                Recalled memory units will appear here after querying a live Hindsight bank.
              </p>
            ) : (
              recalled.map((m, i) => (
                <div
                  key={m.id ?? i}
                  className="p-2.5 rounded-lg bg-[#070b12] border border-slate-800 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between text-[10px] font-mono text-cyan-300">
                    <span>{m.type ?? 'fact'}</span>
                    {m.document_id && <span>{m.document_id}</span>}
                  </div>
                  <p className="text-slate-200 leading-snug">{m.text}</p>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Reflect */}
        <div className="rounded-xl bg-[#0d131f] border border-slate-800/80 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-slate-100">Reflect & Synthesize</h3>
          </div>
          <form onSubmit={handleReflect} className="space-y-2.5">
            <textarea
              rows={3}
              value={reflectQuery}
              onChange={(e) => setReflectQuery(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#070b12] border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={busyOp === 'reflect'}
              className="w-full py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white transition-colors"
            >
              {busyOp === 'reflect' ? 'Reflecting...' : 'Run Hindsight Reflect'}
            </button>
          </form>
          <div className="p-2.5 rounded-lg bg-[#070b12] border border-slate-800 text-xs text-slate-300 max-h-44 overflow-y-auto whitespace-pre-wrap">
            {reflection ?? 'Synthesis over accumulated incident memories will appear here.'}
          </div>
        </div>
      </div>

      {/* SQLite Audit Log */}
      <div className="rounded-xl bg-[#0d131f] border border-slate-800/80 p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200 mb-3">
          Memory Operation Audit Log (SQLite)
        </h3>
        {auditLog.length === 0 ? (
          <p className="text-xs text-slate-500">No memory operations logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 font-mono text-[11px]">
                  <th className="py-2 pr-3">Time</th>
                  <th className="py-2 pr-3">Op</th>
                  <th className="py-2 pr-3">Bank</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Summary / Query</th>
                  <th className="py-2">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {auditLog.map((item) => (
                  <tr key={item.id} className="text-slate-300">
                    <td className="py-2 pr-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {new Date(item.created_at).toLocaleTimeString()}
                    </td>
                    <td className="py-2 pr-3 font-mono text-indigo-300 uppercase">{item.operation}</td>
                    <td className="py-2 pr-3 font-mono text-slate-400">{item.bank_id}</td>
                    <td className="py-2 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                          item.status === 'success'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : item.status === 'unconfigured'
                              ? 'bg-amber-500/15 text-amber-300'
                              : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="py-2 pr-3 max-w-xs truncate">{item.query_or_summary}</td>
                    <td className="py-2 text-slate-400 max-w-sm truncate">{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
