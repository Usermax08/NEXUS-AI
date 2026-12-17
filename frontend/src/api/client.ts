/// <reference types="vite/client" />
import type {
  AITriageResult,
  CopilotChatResponse,
  DashboardOverview,
  Incident,
  IncidentAction,
  IncidentDetail,
  IncidentEvent,
  IncidentStatus,
  IntegrationsStatus,
  MemoryAuditItem,
  MemoryRecallItem,
  SeverityLevel,
} from '../types/nexus';

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
 const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');
const response = await fetch(`${API_BASE}/api${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const data = await response.json();
      if (typeof data?.detail === 'string') {
        detail = data.detail;
      }
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(response.status, detail);
  }

  return response.json() as Promise<T>;
}

export const nexusApi = {
  getOverview: () => request<DashboardOverview>('/dashboard/overview'),

  getIntegrationsStatus: (verifyLive = false) =>
    request<IntegrationsStatus>(`/integrations/status?verify_live=${verifyLive}`),

  listIncidents: (params?: { status?: string; severity?: string; search?: string }) => {
    const query = new URLSearchParams();
    if (params?.status && params.status !== 'all') query.set('status', params.status);
    if (params?.severity && params.severity !== 'all') query.set('severity', params.severity);
    if (params?.search?.trim()) query.set('search', params.search.trim());
    const qs = query.toString();
    return request<Incident[]>(`/incidents${qs ? `?${qs}` : ''}`);
  },

  getIncident: (id: string) => request<IncidentDetail>(`/incidents/${encodeURIComponent(id)}`),

  createIncident: (payload: {
    title: string;
    summary: string;
    severity: SeverityLevel;
    service: string;
    environment: string;
    commander: string;
    error_rate: number;
    latency_p99_ms: number;
    impacted_users: number;
  }) =>
    request<IncidentDetail>('/incidents', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateIncidentStatus: (id: string, status: IncidentStatus) =>
    request<IncidentDetail>(`/incidents/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  addEvent: (
    incidentId: string,
    payload: { event_type?: string; actor: string; message: string },
  ) =>
    request<IncidentEvent>(`/incidents/${encodeURIComponent(incidentId)}/events`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  addAction: (incidentId: string, payload: { title: string; owner: string }) =>
    request<IncidentAction>(`/incidents/${encodeURIComponent(incidentId)}/actions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  toggleAction: (incidentId: string, actionId: number, completed: boolean) =>
    request<IncidentAction>(
      `/incidents/${encodeURIComponent(incidentId)}/actions/${actionId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ completed }),
      },
    ),

  runTriage: (
    incidentId: string,
    payload?: { include_hindsight_memory?: boolean; extra_context?: string },
  ) =>
    request<AITriageResult>(`/incidents/${encodeURIComponent(incidentId)}/triage`, {
      method: 'POST',
      body: JSON.stringify(payload ?? { include_hindsight_memory: true, extra_context: '' }),
    }),

  generatePostmortem: (incidentId: string) =>
    request<{ incident_id: string; postmortem: string }>(
      `/incidents/${encodeURIComponent(incidentId)}/postmortem`,
      { method: 'POST' },
    ),

  copilotChat: (payload: {
    incident_id?: string | null;
    message: string;
    include_hindsight_memory?: boolean;
  }) =>
    request<CopilotChatResponse>('/copilot/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  retainMemory: (payload: {
    incident_id?: string | null;
    content: string;
    context?: string;
    bank_id?: string;
  }) =>
    request<{ success: boolean; bank_id: string; items_count?: number }>(
      '/memory/retain',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  recallMemory: (payload: { query: string; bank_id?: string; limit?: number }) =>
    request<{ bank_id: string; query: string; results: MemoryRecallItem[] }>(
      '/memory/recall',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  reflectMemory: (payload: { query: string; bank_id?: string }) =>
    request<{ bank_id: string; text: string }>('/memory/reflect', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listMemoryAudit: (limit = 25) =>
    request<MemoryAuditItem[]>(`/memory/audit?limit=${limit}`),
};
