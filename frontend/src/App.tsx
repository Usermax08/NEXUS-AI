import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  Brain,
  Plus,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
} from 'lucide-react';
import { nexusApi } from './api/client';
import { CopilotPanel } from './components/CopilotPanel';
import { CreateIncidentModal } from './components/CreateIncidentModal';
import { IncidentDetailPanel } from './components/IncidentDetailPanel';
import { IntegrationsPanel } from './components/IntegrationsPanel';
import { MemoryConsole } from './components/MemoryConsole';
import {
  IncidentStatusBadge,
  IntegrationBadge,
  SeverityBadge,
} from './components/StatusBadges';
import { TelemetryPanel } from './components/TelemetryPanel';
import type {
  DashboardOverview,
  Incident,
  IncidentDetail,
  IntegrationsStatus,
  SeverityLevel,
} from './types/nexus';

type NavTab = 'command' | 'memory' | 'copilot' | 'integrations';

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('command');
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationsStatus | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<IncidentDetail | null>(null);

  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [loading, setLoading] = useState<boolean>(true);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState<boolean>(false);

  const loadSelectedDetail = useCallback(async (id: string | null) => {
    if (!id) {
      setSelectedDetail(null);
      return;
    }
    try {
      const detail = await nexusApi.getIncident(id);
      setSelectedDetail(detail);
    } catch {
      setSelectedDetail(null);
    }
  }, []);

  const refreshAll = useCallback(
    async (verifyLive = false) => {
      setBackendError(null);
      try {
        const [ov, intStatus, list] = await Promise.all([
          nexusApi.getOverview(),
          nexusApi.getIntegrationsStatus(verifyLive),
          nexusApi.listIncidents({
            status: statusFilter,
            severity: severityFilter,
            search: searchQuery,
          }),
        ]);
        setOverview(ov);
        setIntegrations(intStatus);
        setIncidents(list);

        const targetId =
          selectedId && list.some((i) => i.id === selectedId)
            ? selectedId
            : (list[0]?.id ?? null);
        setSelectedId(targetId);
        await loadSelectedDetail(targetId);
      } catch (err) {
        setBackendError(
          err instanceof Error
            ? err.message
            : 'Unable to reach NEXUS AI backend API on port 8000.',
        );
      } finally {
        setLoading(false);
      }
    },
    [statusFilter, severityFilter, searchQuery, selectedId, loadSelectedDetail],
  );

  useEffect(() => {
    refreshAll(false);
  }, [statusFilter, severityFilter, searchQuery]);

  const handleSelectIncident = async (id: string) => {
    setSelectedId(id);
    await loadSelectedDetail(id);
  };

  const handleCreateIncident = async (payload: {
    title: string;
    summary: string;
    severity: SeverityLevel;
    service: string;
    environment: string;
    commander: string;
    error_rate: number;
    latency_p99_ms: number;
    impacted_users: number;
  }) => {
    const created = await nexusApi.createIncident(payload);
    setSelectedId(created.id);
    setSelectedDetail(created);
    await refreshAll(false);
  };

  const navItems: Array<{ id: NavTab; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'command', label: 'Command Center', icon: Activity },
    { id: 'memory', label: 'Hindsight Memory', icon: Brain },
    { id: 'copilot', label: 'AI Copilot', icon: Bot },
    { id: 'integrations', label: 'Integrations', icon: Server },
  ];

  return (
    <div className="min-h-screen bg-[#070b12] text-slate-100 flex flex-col">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#070b12]/90 backdrop-blur-md">
        <div className="max-w-[1600px] mx-auto px-4 lg:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-500/20">
              <ShieldAlert className="w-4 h-4 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold tracking-tight text-sm text-white">NEXUS AI</span>
                <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/25">
                  Incident Command
                </span>
              </div>
            </div>
          </div>

          {/* Live Integration Status Pills */}
          <div className="hidden xl:flex items-center gap-2">
            {integrations && (
              <>
                <IntegrationBadge item={integrations.database} />
                <IntegrationBadge item={integrations.groq} />
                <IntegrationBadge item={integrations.hindsight} />
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => refreshAll(false)}
              title="Refresh dashboard"
              className="p-2 rounded-lg bg-[#0d131f] border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition-colors shadow-lg shadow-rose-900/25"
            >
              <Plus className="w-3.5 h-3.5" />
              Declare Incident
            </button>
          </div>
        </div>
      </header>

      {/* Main Layout */}
      <div className="flex-1 max-w-[1600px] w-full mx-auto px-4 lg:px-6 py-5 flex flex-col lg:flex-row gap-5">
        {/* Navigation Rail */}
        <aside className="lg:w-56 shrink-0">
          <nav className="flex lg:flex-col gap-1.5 overflow-x-auto pb-1 lg:pb-0">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium whitespace-nowrap transition-colors border ${
                    active
                      ? 'bg-cyan-500/10 text-cyan-200 border-cyan-500/30'
                      : 'bg-transparent text-slate-400 border-transparent hover:bg-[#0d131f] hover:text-slate-200'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-cyan-400' : 'text-slate-500'}`} />
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Compact Integration Summary in Sidebar */}
          {integrations && (
            <div className="hidden lg:block mt-6 p-3.5 rounded-xl bg-[#0d131f] border border-slate-800/80 space-y-2.5">
              <p className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                System Telemetry
              </p>
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">SQLite</span>
                  <span className="font-mono text-emerald-400">{integrations.database.status}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Groq</span>
                  <span
                    className={`font-mono ${
                      integrations.groq.status === 'connected'
                        ? 'text-emerald-400'
                        : 'text-amber-400'
                    }`}
                  >
                    {integrations.groq.status}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Hindsight</span>
                  <span
                    className={`font-mono ${
                      integrations.hindsight.status === 'connected'
                        ? 'text-emerald-400'
                        : 'text-amber-400'
                    }`}
                  >
                    {integrations.hindsight.status}
                  </span>
                </div>
              </div>
            </div>
          )}
        </aside>

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 space-y-5">
          {backendError && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-center justify-between gap-3">
              <span>
                <strong>Backend API unreachable:</strong> {backendError}. Ensure FastAPI is running on{' '}
                <code>http://127.0.0.1:8000</code>.
              </span>
              <button
                onClick={() => refreshAll(false)}
                className="px-3 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-medium shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {activeTab === 'command' && (
            <>
              <TelemetryPanel overview={overview} />

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                {/* Incident Queue */}
                <section className="xl:col-span-5 rounded-xl bg-[#0d131f] border border-slate-800/80 overflow-hidden">
                  <div className="p-3.5 border-b border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-slate-100">
                        Incident Queue ({incidents.length})
                      </h2>
                      <select
                        value={severityFilter}
                        onChange={(e) => setSeverityFilter(e.target.value)}
                        className="px-2 py-1 rounded-md bg-[#070b12] border border-slate-800 text-[11px] text-slate-300 focus:outline-none focus:border-cyan-500"
                      >
                        <option value="all">All Severities</option>
                        <option value="SEV1">SEV1</option>
                        <option value="SEV2">SEV2</option>
                        <option value="SEV3">SEV3</option>
                        <option value="SEV4">SEV4</option>
                      </select>
                    </div>

                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search ID, service, or symptoms..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#070b12] border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {['all', 'investigating', 'identified', 'monitoring', 'resolved'].map(
                        (st) => (
                          <button
                            key={st}
                            onClick={() => setStatusFilter(st)}
                            className={`px-2 py-1 rounded text-[11px] capitalize transition-colors ${
                              statusFilter === st
                                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/35'
                                : 'bg-[#070b12] text-slate-400 border border-slate-800/80 hover:text-slate-200'
                            }`}
                          >
                            {st}
                          </button>
                        ),
                      )}
                    </div>
                  </div>

                  <div className="divide-y divide-slate-800/70 max-h-[620px] overflow-y-auto">
                    {incidents.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        No incidents match the current filters.
                      </div>
                    ) : (
                      incidents.map((inc) => {
                        const selected = inc.id === selectedId;
                        return (
                          <button
                            key={inc.id}
                            onClick={() => handleSelectIncident(inc.id)}
                            className={`w-full text-left p-3.5 transition-colors ${
                              selected
                                ? 'bg-cyan-500/10 border-l-2 border-l-cyan-400'
                                : 'hover:bg-slate-800/35'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-semibold text-cyan-400">
                                  {inc.id}
                                </span>
                                <SeverityBadge severity={inc.severity} />
                              </div>
                              <IncidentStatusBadge status={inc.status} />
                            </div>
                            <p className="text-xs font-medium text-slate-100 line-clamp-1">
                              {inc.title}
                            </p>
                            <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-slate-400">
                              <span>{inc.service}</span>
                              <span>
                                {inc.error_rate.toFixed(2)}% err · {inc.latency_p99_ms}ms
                              </span>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </section>

                {/* War Room Detail */}
                <section className="xl:col-span-7">
                  <IncidentDetailPanel
                    incident={selectedDetail}
                    integrations={integrations}
                    onRefresh={() => refreshAll(false)}
                  />
                </section>
              </div>
            </>
          )}

          {activeTab === 'memory' && (
            <MemoryConsole incidents={incidents} integrations={integrations} />
          )}

          {activeTab === 'copilot' && (
            <CopilotPanel
              incidents={incidents}
              selectedIncidentId={selectedId}
              integrations={integrations}
            />
          )}

          {activeTab === 'integrations' && (
            <IntegrationsPanel
              integrations={integrations}
              onVerifyLive={() => refreshAll(true)}
            />
          )}
        </main>
      </div>

      <CreateIncidentModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreate={handleCreateIncident}
      />
    </div>
  );
}

export default App;
