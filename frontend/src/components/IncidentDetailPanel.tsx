import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Brain,
  CheckCircle2,
  Circle,
  Cpu,
  FileText,
  Plus,
  Send,
  Sparkles,
  Terminal,
  AlertCircle,
} from 'lucide-react';
import { ApiError, nexusApi } from '../api/client';
import type { IncidentDetail, IncidentStatus, IntegrationsStatus } from '../types/nexus';
import { IncidentStatusBadge, SeverityBadge } from './StatusBadges';

interface IncidentDetailPanelProps {
  incident: IncidentDetail | null;
  integrations: IntegrationsStatus | null;
  onRefresh: () => Promise<void>;
}

const STATUS_OPTIONS: IncidentStatus[] = [
  'investigating',
  'identified',
  'monitoring',
  'resolved',
];

export const IncidentDetailPanel: React.FC<IncidentDetailPanelProps> = ({
  incident,
  integrations,
  onRefresh,
}) => {
  const [triageLoading, setTriageLoading] = useState(false);
  const [postmortemLoading, setPostmortemLoading] = useState(false);
  const [retainLoading, setRetainLoading] = useState(false);
  const [actionBanner, setActionBanner] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  const [newActionTitle, setNewActionTitle] = useState('');
  const [newNote, setNewNote] = useState('');
  const [postingNote, setPostingNote] = useState(false);
  const [addingAction, setAddingAction] = useState(false);

  if (!incident) {
    return (
      <div className="h-full rounded-xl bg-[#0d131f] border border-slate-800/80 flex items-center justify-center p-8 text-center">
        <div>
          <Cpu className="w-8 h-8 text-slate-600 mx-auto mb-2" />
          <p className="text-sm text-slate-300 font-medium">No incident selected</p>
          <p className="text-xs text-slate-500 mt-1">
            Select an incident from the command queue to open the war room.
          </p>
        </div>
      </div>
    );
  }

  const handleStatusChange = async (status: IncidentStatus) => {
    setActionBanner(null);
    await nexusApi.updateIncidentStatus(incident.id, status);
    await onRefresh();
  };

  const handleRunTriage = async () => {
    setTriageLoading(true);
    setActionBanner(null);
    try {
      await nexusApi.runTriage(incident.id, { include_hindsight_memory: true });
      setActionBanner({
        type: 'success',
        text: 'Groq AI triage completed and persisted to SQLite.',
      });
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 503) {
        setActionBanner({
          type: 'warning',
          text: `${err.detail} Configure GROQ_API_KEY in backend/.env and restart the backend.`,
        });
      } else {
        setActionBanner({
          type: 'error',
          text: err instanceof Error ? err.message : 'Triage failed.',
        });
      }
    } finally {
      setTriageLoading(false);
    }
  };

  const handleRetainMemory = async () => {
    setRetainLoading(true);
    setActionBanner(null);
    try {
      const summaryContent = [
        `Incident ${incident.id} (${incident.severity}, ${incident.status}) on ${incident.service} [${incident.environment}].`,
        `Title: ${incident.title}`,
        `Summary: ${incident.summary}`,
        `Metrics: error_rate=${incident.error_rate}%, p99=${incident.latency_p99_ms}ms, impacted_users=${incident.impacted_users}.`,
        incident.ai_triage
          ? `Root cause hypothesis: ${incident.ai_triage.root_cause_hypothesis}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      await nexusApi.retainMemory({
        incident_id: incident.id,
        content: summaryContent,
        context: `Incident response record for ${incident.service}`,
      });
      setActionBanner({
        type: 'success',
        text: `Incident ${incident.id} retained in Hindsight persistent memory.`,
      });
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 503) {
        setActionBanner({
          type: 'warning',
          text: `${err.detail} Configure HINDSIGHT_BASE_URL (and HINDSIGHT_API_KEY) in backend/.env.`,
        });
      } else {
        setActionBanner({
          type: 'error',
          text: err instanceof Error ? err.message : 'Memory retain failed.',
        });
      }
    } finally {
      setRetainLoading(false);
    }
  };

  const handleGeneratePostmortem = async () => {
    setPostmortemLoading(true);
    setActionBanner(null);
    try {
      await nexusApi.generatePostmortem(incident.id);
      setActionBanner({
        type: 'success',
        text: 'Postmortem draft generated via Groq and saved to SQLite.',
      });
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 503) {
        setActionBanner({
          type: 'warning',
          text: `${err.detail} Configure GROQ_API_KEY in backend/.env.`,
        });
      } else {
        setActionBanner({
          type: 'error',
          text: err instanceof Error ? err.message : 'Postmortem generation failed.',
        });
      }
    } finally {
      setPostmortemLoading(false);
    }
  };

  const handleToggleAction = async (actionId: number, completed: boolean) => {
    await nexusApi.toggleAction(incident.id, actionId, !completed);
    await onRefresh();
  };

  const handleAddAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newActionTitle.trim()) return;
    setAddingAction(true);
    try {
      await nexusApi.addAction(incident.id, {
        title: newActionTitle.trim(),
        owner: incident.commander,
      });
      setNewActionTitle('');
      await onRefresh();
    } finally {
      setAddingAction(false);
    }
  };

  const handlePostNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNote.trim()) return;
    setPostingNote(true);
    try {
      await nexusApi.addEvent(incident.id, {
        event_type: 'note',
        actor: incident.commander,
        message: newNote.trim(),
      });
      setNewNote('');
      await onRefresh();
    } finally {
      setPostingNote(false);
    }
  };

  return (
    <motion.div
      key={incident.id}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="rounded-xl bg-[#0d131f] border border-slate-800/80 flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="p-4 border-b border-slate-800/90 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs font-semibold text-cyan-400">{incident.id}</span>
              <SeverityBadge severity={incident.severity} />
              <IncidentStatusBadge status={incident.status} />
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800/80 text-slate-300">
                {incident.service} · {incident.environment}
              </span>
            </div>
            <h2 className="text-base font-semibold text-slate-100">{incident.title}</h2>
          </div>

          <div className="flex items-center gap-1.5">
            {STATUS_OPTIONS.map((st) => (
              <button
                key={st}
                onClick={() => handleStatusChange(st)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium capitalize transition-colors border ${
                  incident.status === st
                    ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                    : 'bg-[#070b12] text-slate-400 border-slate-800 hover:text-slate-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">{incident.summary}</p>

        {/* Quick Telemetry Strip & AI Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-4 text-xs font-mono">
            <div>
              <span className="text-slate-500">ERR </span>
              <span className="text-rose-300 font-semibold">{incident.error_rate.toFixed(2)}%</span>
            </div>
            <div>
              <span className="text-slate-500">P99 </span>
              <span className="text-amber-300 font-semibold">{incident.latency_p99_ms}ms</span>
            </div>
            <div>
              <span className="text-slate-500">USERS </span>
              <span className="text-slate-200 font-semibold">
                {incident.impacted_users.toLocaleString()}
              </span>
            </div>
            <div>
              <span className="text-slate-500">CMD </span>
              <span className="text-slate-300">{incident.commander}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleRunTriage}
              disabled={triageLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {triageLoading ? 'Running Groq Triage...' : 'Run Groq Triage'}
            </button>
            <button
              onClick={handleRetainMemory}
              disabled={retainLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/35 text-indigo-200 disabled:opacity-50 transition-colors"
            >
              <Brain className="w-3.5 h-3.5" />
              {retainLoading
                ? 'Retaining...'
                : incident.hindsight_retained
                  ? 'Sync to Hindsight'
                  : 'Retain in Hindsight'}
            </button>
            <button
              onClick={handleGeneratePostmortem}
              disabled={postmortemLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 disabled:opacity-50 transition-colors"
            >
              <FileText className="w-3.5 h-3.5" />
              {postmortemLoading ? 'Drafting...' : 'Postmortem'}
            </button>
          </div>
        </div>

        {actionBanner && (
          <div
            className={`p-2.5 rounded-lg border text-xs flex items-start gap-2 ${
              actionBanner.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                : actionBanner.type === 'warning'
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
            }`}
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{actionBanner.text}</span>
          </div>
        )}
      </div>

      {/* Body Grid */}
      <div className="p-4 space-y-4 overflow-y-auto max-h-[680px]">
        {/* Groq AI Triage Output */}
        <div className="rounded-xl bg-[#090e17] border border-slate-800/90 p-3.5">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-cyan-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Groq AI Triage Analysis
              </h3>
            </div>
            {incident.ai_triage ? (
              <span className="text-[11px] font-mono text-cyan-300">
                {incident.ai_triage.model} · {Math.round(incident.ai_triage.confidence * 100)}% conf
                {incident.ai_triage.hindsight_context_used ? ' · +Hindsight' : ''}
              </span>
            ) : (
              <span className="text-[11px] text-slate-500">
                {integrations?.groq.configured ? 'Ready — click Run Groq Triage' : 'GROQ_API_KEY pending'}
              </span>
            )}
          </div>

          {incident.ai_triage ? (
            <div className="space-y-3 text-xs">
              <div>
                <span className="text-slate-400 font-medium">Root Cause Hypothesis: </span>
                <span className="text-slate-200">{incident.ai_triage.root_cause_hypothesis}</span>
              </div>
              <div>
                <span className="text-slate-400 font-medium">Impact Assessment: </span>
                <span className="text-slate-300">{incident.ai_triage.customer_impact_summary}</span>
              </div>
              {incident.ai_triage.immediate_mitigations.length > 0 && (
                <div>
                  <p className="text-slate-400 font-medium mb-1">Immediate Mitigations:</p>
                  <ul className="list-disc list-inside space-y-0.5 text-slate-200">
                    {incident.ai_triage.immediate_mitigations.map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                </div>
              )}
              {incident.ai_triage.diagnostic_commands.length > 0 && (
                <div>
                  <p className="text-slate-400 font-medium mb-1 flex items-center gap-1">
                    <Terminal className="w-3 h-3" /> Diagnostic Commands:
                  </p>
                  <div className="space-y-1">
                    {incident.ai_triage.diagnostic_commands.map((cmd, i) => (
                      <pre
                        key={i}
                        className="px-2.5 py-1.5 rounded bg-[#05080f] border border-slate-800 text-[11px] font-mono text-cyan-200 overflow-x-auto"
                      >
                        {cmd}
                      </pre>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              No triage generated for this incident yet. NEXUS AI uses real Groq inference grounded in
              incident telemetry and recalled Hindsight memories.
            </p>
          )}
        </div>

        {/* Checklist & Timeline Split */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {/* Action Checklist */}
          <div className="rounded-xl bg-[#090e17] border border-slate-800/90 p-3.5 flex flex-col">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200 mb-2.5">
              Remediation Runbook ({incident.actions.filter((a) => a.completed).length}/
              {incident.actions.length})
            </h3>
            <div className="space-y-1.5 flex-1">
              {incident.actions.map((action) => (
                <button
                  key={action.id}
                  onClick={() => handleToggleAction(action.id, action.completed)}
                  className="w-full text-left flex items-start gap-2 p-2 rounded-lg hover:bg-slate-800/50 transition-colors"
                >
                  {action.completed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-xs ${
                        action.completed ? 'line-through text-slate-500' : 'text-slate-200'
                      }`}
                    >
                      {action.title}
                    </p>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      {action.owner} · {action.source}
                    </p>
                  </div>
                </button>
              ))}
            </div>
            <form onSubmit={handleAddAction} className="mt-3 flex gap-2">
              <input
                value={newActionTitle}
                onChange={(e) => setNewActionTitle(e.target.value)}
                placeholder="Add remediation step..."
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#070b12] border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
              />
              <button
                type="submit"
                disabled={addingAction || !newActionTitle.trim()}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </form>
          </div>

          {/* War Room Timeline */}
          <div className="rounded-xl bg-[#090e17] border border-slate-800/90 p-3.5 flex flex-col">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200 mb-2.5">
              War Room Timeline ({incident.events.length})
            </h3>
            <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1 flex-1">
              {incident.events.map((ev) => (
                <div
                  key={ev.id}
                  className="border-l-2 border-slate-700 pl-3 py-0.5 text-xs space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-cyan-300">{ev.actor}</span>
                    <span className="text-[10px] font-mono text-slate-500">
                      {new Date(ev.created_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="text-slate-300 leading-snug">{ev.message}</p>
                </div>
              ))}
            </div>
            <form onSubmit={handlePostNote} className="mt-3 flex gap-2">
              <input
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                placeholder="Log war-room update..."
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#070b12] border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
              />
              <button
                type="submit"
                disabled={postingNote || !newNote.trim()}
                className="px-2.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white text-xs inline-flex items-center gap-1"
              >
                <Send className="w-3.5 h-3.5" /> Log
              </button>
            </form>
          </div>
        </div>

        {/* Postmortem Draft */}
        {incident.ai_postmortem && (
          <div className="rounded-xl bg-[#090e17] border border-slate-800/90 p-3.5">
            <div className="flex items-center gap-2 mb-2">
              <FileText className="w-4 h-4 text-emerald-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Generated Postmortem Draft
              </h3>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-xs text-slate-300 leading-relaxed">
              {incident.ai_postmortem}
            </pre>
          </div>
        )}
      </div>
    </motion.div>
  );
};
