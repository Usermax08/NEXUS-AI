import React, { useState } from 'react';
import { Bot, Send, Sparkles, User, AlertCircle } from 'lucide-react';
import { ApiError, nexusApi } from '../api/client';
import type { Incident, IntegrationsStatus } from '../types/nexus';

interface CopilotPanelProps {
  incidents: Incident[];
  selectedIncidentId: string | null;
  integrations: IntegrationsStatus | null;
}

interface ChatTurn {
  role: 'user' | 'assistant' | 'error';
  content: string;
  meta?: string;
}

const SUGGESTIONS = [
  'What are the top 3 immediate containment steps for this incident?',
  'Draft an external customer status page update based on current metrics.',
  'Which logs and Kubernetes/DB metrics should we inspect next?',
];

export const CopilotPanel: React.FC<CopilotPanelProps> = ({
  incidents,
  selectedIncidentId,
  integrations,
}) => {
  const [contextIncidentId, setContextIncidentId] = useState<string>(selectedIncidentId ?? '');
  const [includeMemory, setIncludeMemory] = useState(true);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);

  const sendPrompt = async (promptText: string) => {
    if (!promptText.trim() || sending) return;
    setTurns((prev) => [...prev, { role: 'user', content: promptText.trim() }]);
    setInput('');
    setSending(true);
    try {
      const res = await nexusApi.copilotChat({
        incident_id: contextIncidentId || null,
        message: promptText.trim(),
        include_hindsight_memory: includeMemory,
      });
      setTurns((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.reply,
          meta: `${res.model} · ${res.hindsight_memories_used} Hindsight memories${
            res.usage?.total_tokens ? ` · ${res.usage.total_tokens} tok` : ''
          }`,
        },
      ]);
    } catch (err) {
      const msg =
        err instanceof ApiError && err.status === 503
          ? `${err.detail} Configure GROQ_API_KEY in backend/.env.`
          : err instanceof Error
            ? err.message
            : 'Copilot request failed.';
      setTurns((prev) => [...prev, { role: 'error', content: msg }]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="rounded-xl bg-[#0d131f] border border-slate-800/80 flex flex-col h-[680px] overflow-hidden">
      <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-cyan-500/15 border border-cyan-500/30">
            <Bot className="w-4 h-4 text-cyan-300" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-100">NEXUS AI Incident Copilot</h2>
            <p className="text-xs text-slate-400">
              Real-time Groq inference grounded in SQLite incident state & Hindsight memory
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={contextIncidentId}
            onChange={(e) => setContextIncidentId(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-[#070b12] border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
          >
            <option value="">Global Operational Context</option>
            {incidents.map((inc) => (
              <option key={inc.id} value={inc.id}>
                {inc.id} ({inc.severity}) — {inc.service}
              </option>
            ))}
          </select>

          <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={includeMemory}
              onChange={(e) => setIncludeMemory(e.target.checked)}
              className="rounded border-slate-700 bg-[#070b12] text-cyan-500"
            />
            Recall Hindsight
          </label>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {turns.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-4">
            <Sparkles className="w-8 h-8 text-cyan-400/80" />
            <div>
              <p className="text-sm font-medium text-slate-200">
                Ask NEXUS AI about active incidents, logs, or mitigations
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {integrations?.groq.configured
                  ? `Connected to ${integrations.groq.model_or_endpoint}`
                  : 'Waiting for GROQ_API_KEY in backend/.env for live completions.'}
              </p>
            </div>
            <div className="w-full space-y-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => sendPrompt(s)}
                  className="w-full text-left px-3 py-2 rounded-lg bg-[#070b12] hover:bg-slate-800/70 border border-slate-800 text-xs text-slate-300 transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          turns.map((turn, idx) => (
            <div
              key={idx}
              className={`flex gap-2.5 ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {turn.role !== 'user' && (
                <div
                  className={`p-1.5 rounded-lg h-fit border ${
                    turn.role === 'error'
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                      : 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300'
                  }`}
                >
                  {turn.role === 'error' ? (
                    <AlertCircle className="w-4 h-4" />
                  ) : (
                    <Bot className="w-4 h-4" />
                  )}
                </div>
              )}
              <div
                className={`max-w-2xl rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                  turn.role === 'user'
                    ? 'bg-cyan-600/20 border border-cyan-500/30 text-slate-100'
                    : turn.role === 'error'
                      ? 'bg-amber-500/10 border border-amber-500/30 text-amber-200'
                      : 'bg-[#070b12] border border-slate-800 text-slate-200'
                }`}
              >
                {turn.content}
                {turn.meta && (
                  <p className="mt-2 pt-1.5 border-t border-slate-800/80 text-[10px] font-mono text-slate-500">
                    {turn.meta}
                  </p>
                )}
              </div>
              {turn.role === 'user' && (
                <div className="p-1.5 rounded-lg h-fit bg-slate-800 border border-slate-700 text-slate-300">
                  <User className="w-4 h-4" />
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendPrompt(input);
        }}
        className="p-3.5 border-t border-slate-800 bg-[#090e17] flex gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask NEXUS AI Copilot for triage, SQL/kubectl diagnostics, or comms..."
          className="flex-1 px-3 py-2 rounded-lg bg-[#070b12] border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Send className="w-3.5 h-3.5" />
          {sending ? 'Thinking...' : 'Send'}
        </button>
      </form>
    </div>
  );
};
