/**
 * Shared API response and request type definitions (API Contract v2).
 *
 * Matches FastAPI Pydantic schemas in apps/api/app/schemas/.
 */

// ─── Standard Error Envelope (API Contract v2 §6) ──────────────────────────

export interface ApiErrorDetail {
  field?: string;
  message: string;
}

export interface ApiError {
  code: string;
  message: string;
  request_id: string;
  details: ApiErrorDetail[];
}

export interface ApiErrorResponse {
  error: ApiError;
}

// ─── Health Endpoints (API Contract v2 §84) ─────────────────────────────────

export interface LivenessResponse {
  status: "live";
  timestamp: string;
}

export interface ReadinessCheck {
  [key: string]: string;
}

export interface ReadinessResponse {
  status: "ready" | "unhealthy";
  checks: ReadinessCheck;
  timestamp: string;
}

export interface ApiHealthResponse {
  status: "healthy" | "degraded" | "unhealthy";
  timestamp: string;
  service: string;
  environment: string;
  version: string;
}

// ─── Auth & Identity (API Contract v2 §7-14) ────────────────────────────────

export type ProfileType = "ELDER" | "CHILD" | "CAREGIVER" | "RESEARCHER";

export interface UserSummary {
  id: string;
  email: string;
  status: string;
}

export interface ProfileSummary {
  id: string;
  profile_type: ProfileType | string;
  display_name: string;
  timezone: string;
  language: string;
}

export interface AuthResponse {
  user: UserSummary;
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
}

export interface TokenRefreshResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
}

export interface PairingCodeResponse {
  pairing_code: string;
  subject_user_id: string;
  subject_display_name: string;
  expires_in_seconds: number;
  relationship_id: string | null;
}

export interface CurrentUserResponse {
  id: string;
  email: string;
  status: string;
  email_verified: boolean;
  roles: string[];
  profiles: ProfileSummary[];
  created_at: string;
}

// ─── Consent & Relationships (API Contract v2 §15-18) ───────────────────────

export type ConsentType =
  | "DATA_PROCESSING"
  | "MEMORY_STORAGE"
  | "CAREGIVER_ACCESS"
  | "VOICE_PROCESSING"
  | "RESEARCH_PARTICIPATION"
  | "AI_PROCESSING";

export interface ConsentRead {
  id: string;
  user_id: string;
  consent_type: ConsentType | string;
  version: string;
  granted: boolean;
  granted_at: string;
  revoked_at: string | null;
  metadata_payload: Record<string, unknown> | null;
}

export interface PermissionRead {
  id: string;
  permission: string;
  granted: boolean;
}

export interface RelationshipRead {
  id: string;
  subject_user_id: string;
  related_user_id: string;
  relationship_type: string;
  status: "PENDING" | "ACTIVE" | "REJECTED" | "REVOKED" | string;
  permissions: PermissionRead[];
  created_at: string;
  updated_at: string;
}

// ─── Memories & pgvector Retrieval (API Contract v2 §34-40) ─────────────────

export type MemoryStatus = "UNVERIFIED" | "VERIFIED" | "CONTESTED" | "ARCHIVED";

export interface MemorySourceRead {
  id: string;
  source_type: string;
  source_user_id: string | null;
  source_reference: string | null;
  provenance_metadata: Record<string, unknown>;
  created_at: string;
}

export interface MemoryVerificationRead {
  id: string;
  actor_user_id: string;
  previous_status: string;
  new_status: string;
  action: string;
  reason: string | null;
  created_at: string;
}

export interface MemoryRead {
  id: string;
  owner_user_id: string;
  created_by_user_id: string;
  title: string | null;
  content: string;
  status: MemoryStatus;
  memory_type: string;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  sources: MemorySourceRead[];
  verifications: MemoryVerificationRead[];
}

export interface MemoryListResponse {
  items: MemoryRead[];
  total: number;
  page: number;
  page_size: number;
}

export interface MemoryRetrieveItem {
  memory_id: string;
  content: string;
  similarity: number;
  status: MemoryStatus;
  category: string;
  rank: number;
}

export interface MemoryRetrieveResponse {
  results: MemoryRetrieveItem[];
}

// ─── AI Assistant & SLM Gateway (API Contract v2 §41-43) ────────────────────

export interface AssistantHealthResponse {
  provider: string;
  healthy: boolean;
  model_version: string;
  device: string;
  detail: string;
}

export interface AssistantSessionResponse {
  session_id: string;
  subject_user_id: string;
  status: string;
  user_role: string;
}

export interface AssistantMessageResponse {
  message_id: string;
  status: string;
  intent: string;
  action: string;
  cited_memory_ids: string[];
  response: string;
  grounding: {
    status: string;
    source_count: number;
  };
  safety: {
    status: string;
    reason?: string | null;
  };
  metadata: {
    model_version?: string;
    provider?: string;
    policy_version?: string;
    retrieval_version?: string;
    latency_ms?: number;
    peak_vram_mb?: number | null;
    pipeline_stages?: string[];
  };
}

// ─── Cognitive Games, Adaptive Engine & Telemetry (API Contract v2 §20-33) ─

export interface GameRead {
  id: string;
  code: string;
  name: string;
  domain: string;
  description: string;
  status: string;
  version: string;
}

export interface GameSessionRead {
  id: string;
  user_id: string;
  game_id: string;
  game_code: string;
  game_name: string;
  domain: string;
  game_version: string;
  status: "CREATED" | "ACTIVE" | "PAUSED" | "COMPLETED" | "ABANDONED" | string;
  difficulty: number;
  initial_difficulty: number;
  final_difficulty: number | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface SessionCompleteResponse {
  id: string;
  status: string;
  total_trials: number;
  correct_trials: number;
  score: number;
  accuracy: number;
  mean_response_time_ms: number | null;
  difficulty_start: number;
  difficulty_end: number;
}

export interface SessionHistoryItem {
  id: string;
  game_id: string;
  game_code: string;
  game_name: string;
  domain: string;
  status: string;
  initial_difficulty: number;
  final_difficulty: number | null;
  score: number | null;
  accuracy: number | null;
  total_trials: number;
  created_at: string;
  completed_at: string | null;
}

export interface TrialStimulus {
  type: "memory_sequence" | "attention_target" | "rule_switching" | string;
  items?: string[];
  choices?: string[];
  display_ms?: number;
  target?: string;
  grid?: string[];
  target_count?: number;
  active_rule?: "COLOR" | "SHAPE" | string;
  prompt_card?: { color: string; shape: string };
  options?: Array<{ color: string; shape: string }>;
}

export interface TrialCreateResponse {
  trial_id: string;
  trial_number: number;
  difficulty: number;
  stimulus: TrialStimulus;
}

export interface AdaptationSummary {
  decision: "INCREASE" | "DECREASE" | "MAINTAIN" | string;
  previous_difficulty: number;
  new_difficulty: number;
  reason: string;
  algorithm_version: string;
}

export interface TrialSubmitResponse {
  trial_id: string;
  correct: boolean;
  response_time_ms: number;
  errors: number;
  next_action: string;
  current_difficulty: number;
  adaptation: AdaptationSummary | null;
}

export interface PlayerModelResponse {
  model_version: string;
  domains: Record<string, number>;
  levels: Record<string, number>;
  session_count: number;
  engagement_score: number;
  updated_at: string;
}

// ─── Caregiver Dashboard & Safety Event Feed (API Contract v2 §60) ───────────

export interface DashboardOverviewResponse {
  activity: {
    sessions: number;
    completed_sessions: number;
  };
  engagement: {
    trend: string;
  };
  performance: Record<string, string>;
  memories: {
    verified: number;
    unverified: number;
    contested: number;
    archived: number;
  };
  safety: {
    total_events: number;
    blocked_count: number;
    abstained_count: number;
  };
  notice: string;
}

export interface SafetyEventRead {
  id: string;
  event_type: string;
  risk_category: string;
  severity: string;
  decision: string;
  policy_version: string;
  reason: string | null;
  safety_status: string | null;
  created_at: string;
}

export interface SafetyEventFeedResponse {
  items: SafetyEventRead[];
  total: number;
}

// ─── Per-User Behavioral, Emotional & Memory Adaptation ─────────────────────

export interface MessageFeedbackResponse {
  message_id: string;
  helpful: boolean;
  preferred_tone: string;
  preferred_speech_rate: number;
  dominant_mood: string;
}

export interface BehaviorSignalRead {
  id: string;
  signal_source: string;
  detected_emotion: string;
  feedback_score: number | null;
  memory_category: string | null;
  is_repeated_query: boolean;
  hour_of_day: number;
  created_at: string;
}

export interface UserAdaptationSummaryResponse {
  user_id: string;
  preferred_tone: string;
  preferred_speech_rate: number;
  dominant_mood: string;
  comfort_categories: Record<string, number>;
  sensitive_categories: Record<string, number>;
  peak_engagement_hours: Record<string, number>;
  repeated_query_count: number;
  evening_confusion_count: number;
  total_interactions: number;
  positive_feedback_count: number;
  negative_feedback_count: number;
  profile_summary: string;
  recent_signals: BehaviorSignalRead[];
  notice: string;
}

// ─── Research De-identified Export (ADR-016) ─────────────────────────────────

export type ResearchDatasetName =
  | "trials"
  | "sessions"
  | "adaptive_decisions"
  | "ai_safety";

export interface ResearchDatasetDescriptor {
  dataset: ResearchDatasetName;
  description: string;
  columns: string[];
  record_count: number;
}

export interface ResearchDatasetsResponse {
  consented_participant_count: number;
  anonymization_scheme: string;
  datasets: ResearchDatasetDescriptor[];
}

export interface ResearchDatasetExportResponse {
  dataset: ResearchDatasetName;
  consented_participant_count: number;
  record_count: number;
  anonymization_scheme: string;
  columns: string[];
  rows: Array<Record<string, unknown>>;
}

// ─── Generic Result Wrapper ──────────────────────────────────────────────────

export type ApiResult<T> =
  | { ok: true; data: T; requestId: string; status?: number }
  | { ok: false; error: ApiError; requestId: string; status?: number };
