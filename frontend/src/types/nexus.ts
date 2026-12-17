export type SeverityLevel = 'SEV1' | 'SEV2' | 'SEV3' | 'SEV4';
export type IncidentStatus = 'investigating' | 'identified' | 'monitoring' | 'resolved';
export type EventType =
  | 'alert'
  | 'action'
  | 'ai_triage'
  | 'memory_retain'
  | 'memory_recall'
  | 'status_change'
  | 'note';

export interface IncidentAction {
  id: number;
  incident_id: string;
  title: string;
  owner: string;
  completed: boolean;
  source: string;
  created_at: string;
}

export interface IncidentEvent {
  id: number;
  incident_id: string;
  event_type: EventType;
  actor: string;
  message: string;
  metadata?: Record<string, unknown> | null;
  created_at: string;
}

export interface AITriageResult {
  root_cause_hypothesis: string;
  severity_assessment: string;
  confidence: number;
  immediate_mitigations: string[];
  diagnostic_commands: string[];
  customer_impact_summary: string;
  model: string;
  generated_at: string;
  hindsight_context_used: boolean;
}

export interface Incident {
  id: string;
  title: string;
  summary: string;
  severity: SeverityLevel;
  status: IncidentStatus;
  service: string;
  environment: string;
  commander: string;
  error_rate: number;
  latency_p99_ms: number;
  impacted_users: number;
  ai_triage: AITriageResult | null;
  ai_postmortem: string | null;
  hindsight_retained: boolean;
  hindsight_last_retained_at: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

export interface IncidentDetail extends Incident {
  events: IncidentEvent[];
  actions: IncidentAction[];
}

export interface TelemetryPoint {
  timestamp: string;
  service: string;
  error_rate: number;
  latency_p99_ms: number;
  throughput_rps: number;
  active_alerts: number;
}

export interface DashboardOverview {
  total_incidents: number;
  active_incidents: number;
  sev1_count: number;
  resolved_count: number;
  mean_p99_ms: number;
  total_impacted_users: number;
  severity_breakdown: Record<string, number>;
  status_breakdown: Record<string, number>;
  telemetry_series: TelemetryPoint[];
}

export interface IntegrationStatusItem {
  name: string;
  configured: boolean;
  connected: boolean;
  status: 'connected' | 'unconfigured' | 'error';
  detail: string;
  model_or_endpoint?: string | null;
}

export interface IntegrationsStatus {
  database: IntegrationStatusItem;
  groq: IntegrationStatusItem;
  hindsight: IntegrationStatusItem;
}

export interface CopilotChatResponse {
  reply: string;
  model: string;
  hindsight_memories_used: number;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  } | null;
}

export interface MemoryRecallItem {
  id?: string | null;
  text: string;
  type?: string | null;
  context?: string | null;
  document_id?: string | null;
  tags?: string[];
  mentioned_at?: string | null;
}

export interface MemoryAuditItem {
  id: number;
  operation: string;
  bank_id: string;
  incident_id?: string | null;
  query_or_summary: string;
  status: string;
  detail?: string | null;
  created_at: string;
}
