/**
 * Server-side typed API client for MindBridge backend.
 *
 * This module is intended for use in Next.js Server Components, Route Handlers,
 * and Server Actions ONLY. It must never be imported from client components
 * marked "use client".
 */

import { API_INTERNAL_URL } from "@/lib/env";
import type {
  ApiError,
  ApiHealthResponse,
  ApiResult,
  AssistantHealthResponse,
  AssistantMessageResponse,
  AssistantSessionResponse,
  AuthResponse,
  ConsentRead,
  ConsentType,
  CurrentUserResponse,
  DashboardOverviewResponse,
  GameRead,
  GameSessionRead,
  MemoryListResponse,
  MemoryRead,
  MemoryRetrieveResponse,
  MessageFeedbackResponse,
  PairingCodeResponse,
  PlayerModelResponse,
  ProfileType,
  ReadinessResponse,
  RelationshipRead,
  ResearchDatasetExportResponse,
  ResearchDatasetName,
  ResearchDatasetsResponse,
  SafetyEventFeedResponse,
  SessionCompleteResponse,
  TokenRefreshResponse,
  UserAdaptationSummaryResponse,
  SessionHistoryItem,
  TrialCreateResponse,
  TrialSubmitResponse,
} from "@/types/api";

const DEFAULT_TIMEOUT_MS = 8000;
const SLM_TIMEOUT_MS = 95000;

type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

interface FetchOptions {
  method?: HttpMethod;
  body?: unknown;
  timeoutMs?: number;
  headers?: Record<string, string>;
  token?: string;
}

export async function apiFetch<T>(
  path: string,
  options: FetchOptions = {}
): Promise<ApiResult<T>> {
  const {
    method = "GET",
    body,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    headers: extraHeaders = {},
    token,
  } = options;

  const requestId =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `req-${Date.now()}`;
  const url = `${API_INTERNAL_URL}${path}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    "X-Request-ID": requestId,
    ...extraHeaders,
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const response = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
      cache: "no-store",
    });

    clearTimeout(timer);

    if (!response.ok) {
      let errorData: ApiError;
      try {
        const json = await response.json();
        if (json.error) {
          errorData = json.error;
        } else {
          errorData = {
            code: `HTTP_${response.status}`,
            message:
              typeof json.detail === "string"
                ? json.detail
                : response.statusText || "Request failed.",
            request_id: requestId,
            details: [],
          };
        }
      } catch {
        errorData = {
          code: `HTTP_${response.status}`,
          message: response.statusText || "Request failed.",
          request_id: requestId,
          details: [],
        };
      }
      return { ok: false, error: errorData, requestId, status: response.status };
    }

    const data = (await response.json()) as T;
    return { ok: true, data, requestId, status: response.status };
  } catch (err: unknown) {
    clearTimeout(timer);

    const isTimeout = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      error: {
        code: isTimeout ? "REQUEST_TIMEOUT" : "NETWORK_ERROR",
        message: isTimeout
          ? "Backend did not respond within the timeout window."
          : "Unable to reach the backend service.",
        request_id: requestId,
        details: [],
      },
      requestId,
      status: isTimeout ? 504 : 502,
    };
  }
}

// ─── Health ─────────────────────────────────────────────────────────────────

export async function fetchReadiness(): Promise<ApiResult<ReadinessResponse>> {
  return apiFetch<ReadinessResponse>("/health/ready");
}

export async function fetchApiHealth(): Promise<ApiResult<ApiHealthResponse>> {
  return apiFetch<ApiHealthResponse>("/api/v1/health");
}

export async function fetchAssistantHealth(): Promise<
  ApiResult<AssistantHealthResponse>
> {
  return apiFetch<AssistantHealthResponse>("/api/v1/assistant/health");
}

// ─── Auth & Identity ────────────────────────────────────────────────────────

export async function registerUser(payload: {
  email: string;
  password: string;
  display_name: string;
  profile_type: ProfileType;
}): Promise<ApiResult<AuthResponse>> {
  return apiFetch<AuthResponse>("/api/v1/auth/register", {
    method: "POST",
    body: payload,
  });
}

export async function loginUser(payload: {
  email: string;
  password: string;
}): Promise<ApiResult<AuthResponse>> {
  return apiFetch<AuthResponse>("/api/v1/auth/login", {
    method: "POST",
    body: payload,
  });
}

export async function refreshAuthSession(
  refreshToken: string
): Promise<ApiResult<TokenRefreshResponse>> {
  return apiFetch<TokenRefreshResponse>("/api/v1/auth/refresh", {
    method: "POST",
    body: { refresh_token: refreshToken },
  });
}

export async function caregiverCreatePatient(
  token: string,
  payload: {
    display_name: string;
    profile_type?: "ELDER" | "CHILD";
    relationship_type?: "CAREGIVER" | "PARENT" | "GUARDIAN";
    grant_default_consents?: boolean;
  }
): Promise<ApiResult<PairingCodeResponse>> {
  return apiFetch<PairingCodeResponse>("/api/v1/auth/caregiver/patients", {
    method: "POST",
    token,
    body: payload,
  });
}

export async function createPairingCode(
  token: string,
  subjectUserId: string
): Promise<ApiResult<PairingCodeResponse>> {
  return apiFetch<PairingCodeResponse>("/api/v1/auth/pairing-code", {
    method: "POST",
    token,
    body: { subject_user_id: subjectUserId },
  });
}

export async function pairDeviceWithCode(
  pairingCode: string
): Promise<ApiResult<AuthResponse>> {
  return apiFetch<AuthResponse>("/api/v1/auth/pair", {
    method: "POST",
    body: { pairing_code: pairingCode },
  });
}

export async function fetchCurrentUser(
  token: string
): Promise<ApiResult<CurrentUserResponse>> {
  return apiFetch<CurrentUserResponse>("/api/v1/auth/me", { token });
}

// ─── Consents & Relationships ───────────────────────────────────────────────

export async function listConsents(
  token: string
): Promise<ApiResult<ConsentRead[]>> {
  return apiFetch<ConsentRead[]>("/api/v1/consents", { token });
}

export async function grantConsent(
  token: string,
  consent_type: ConsentType
): Promise<ApiResult<ConsentRead>> {
  return apiFetch<ConsentRead>("/api/v1/consents", {
    method: "POST",
    token,
    body: { consent_type, version: "1.0", granted: true },
  });
}

export async function revokeConsent(
  token: string,
  consentId: string
): Promise<ApiResult<ConsentRead>> {
  return apiFetch<ConsentRead>(`/api/v1/consents/${consentId}/revoke`, {
    method: "POST",
    token,
    body: {},
  });
}

export async function listRelationships(
  token: string
): Promise<ApiResult<RelationshipRead[]>> {
  return apiFetch<RelationshipRead[]>("/api/v1/relationships", { token });
}

export async function createRelationship(
  token: string,
  related_user_id: string,
  relationship_type = "CAREGIVER"
): Promise<ApiResult<RelationshipRead>> {
  return apiFetch<RelationshipRead>("/api/v1/relationships", {
    method: "POST",
    token,
    body: { related_user_id, relationship_type },
  });
}

export async function updateRelationshipStatus(
  token: string,
  relationshipId: string,
  status: "ACTIVE" | "REJECTED" | "REVOKED"
): Promise<ApiResult<RelationshipRead>> {
  return apiFetch<RelationshipRead>(
    `/api/v1/relationships/${relationshipId}/status`,
    {
      method: "PATCH",
      token,
      body: { status },
    }
  );
}

export async function replaceRelationshipPermissions(
  token: string,
  relationshipId: string,
  permissions: string[]
): Promise<ApiResult<RelationshipRead>> {
  return apiFetch<RelationshipRead>(
    `/api/v1/relationships/${relationshipId}/permissions`,
    {
      method: "PUT",
      token,
      body: {
        permissions: permissions.map((permission) => ({
          permission,
          granted: true,
        })),
      },
    }
  );
}

// ─── Memories & pgvector RAG ────────────────────────────────────────────────

export async function listMemories(
  token: string,
  params?: { owner_user_id?: string; status?: string; page_size?: number }
): Promise<ApiResult<MemoryListResponse>> {
  const qs = new URLSearchParams();
  if (params?.owner_user_id) qs.set("owner_user_id", params.owner_user_id);
  if (params?.status) qs.set("status", params.status);
  if (params?.page_size) qs.set("page_size", String(params.page_size));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<MemoryListResponse>(`/api/v1/memories${suffix}`, { token });
}

export async function createMemory(
  token: string,
  payload: {
    content: string;
    memory_type: string;
    title?: string;
    owner_user_id?: string;
  }
): Promise<ApiResult<MemoryRead>> {
  return apiFetch<MemoryRead>("/api/v1/memories", {
    method: "POST",
    token,
    body: payload,
  });
}

export async function transitionMemory(
  token: string,
  memoryId: string,
  action: "verify" | "contest" | "archive",
  body: Record<string, unknown>
): Promise<ApiResult<MemoryRead>> {
  return apiFetch<MemoryRead>(`/api/v1/memories/${memoryId}/${action}`, {
    method: "POST",
    token,
    body,
  });
}

export async function retrieveMemories(
  token: string,
  payload: { query: string; subject_user_id?: string; max_results?: number }
): Promise<ApiResult<MemoryRetrieveResponse>> {
  return apiFetch<MemoryRetrieveResponse>("/api/v1/memories/retrieve", {
    method: "POST",
    token,
    body: payload,
  });
}

// ─── AI Assistant & SLM ─────────────────────────────────────────────────────

export async function createAssistantSession(
  token: string,
  payload: { user_role: ProfileType; subject_user_id?: string }
): Promise<ApiResult<AssistantSessionResponse>> {
  return apiFetch<AssistantSessionResponse>("/api/v1/assistant/sessions", {
    method: "POST",
    token,
    body: payload,
  });
}

export async function sendAssistantMessage(
  token: string,
  sessionId: string,
  payload: { message: string; max_retrieved_memories?: number }
): Promise<ApiResult<AssistantMessageResponse>> {
  return apiFetch<AssistantMessageResponse>(
    `/api/v1/assistant/sessions/${sessionId}/messages`,
    {
      method: "POST",
      token,
      body: payload,
      timeoutMs: SLM_TIMEOUT_MS,
    }
  );
}

// ─── Cognitive Games, Sessions, Trials & Player Model ───────────────────────

export async function listGames(): Promise<ApiResult<GameRead[]>> {
  return apiFetch<GameRead[]>("/api/v1/games");
}

export async function createGameSession(
  token: string,
  game_id: string,
  idempotencyKey?: string
): Promise<ApiResult<GameSessionRead>> {
  return apiFetch<GameSessionRead>("/api/v1/sessions", {
    method: "POST",
    token,
    body: { game_id },
    headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {},
  });
}

export async function listGameSessions(
  token: string,
  subjectUserId?: string
): Promise<ApiResult<SessionHistoryItem[]>> {
  const qs = subjectUserId
    ? `?subject_user_id=${encodeURIComponent(subjectUserId)}`
    : "";
  return apiFetch<SessionHistoryItem[]>(`/api/v1/sessions${qs}`, { token });
}

export async function transitionGameSession(
  token: string,
  sessionId: string,
  action: "start" | "pause" | "resume" | "abandon"
): Promise<ApiResult<GameSessionRead>> {
  return apiFetch<GameSessionRead>(
    `/api/v1/sessions/${sessionId}/${action}`,
    {
      method: "POST",
      token,
    }
  );
}

export async function completeGameSession(
  token: string,
  sessionId: string
): Promise<ApiResult<SessionCompleteResponse>> {
  return apiFetch<SessionCompleteResponse>(
    `/api/v1/sessions/${sessionId}/complete`,
    {
      method: "POST",
      token,
    }
  );
}

export async function createGameTrial(
  token: string,
  sessionId: string
): Promise<ApiResult<TrialCreateResponse>> {
  return apiFetch<TrialCreateResponse>(`/api/v1/sessions/${sessionId}/trials`, {
    method: "POST",
    token,
  });
}

export async function submitGameTrialResponse(
  token: string,
  sessionId: string,
  trialId: string,
  payload: { response: Record<string, unknown>; client_response_time_ms: number }
): Promise<ApiResult<TrialSubmitResponse>> {
  return apiFetch<TrialSubmitResponse>(
    `/api/v1/sessions/${sessionId}/trials/${trialId}/response`,
    {
      method: "POST",
      token,
      body: payload,
    }
  );
}

export async function fetchPlayerModel(
  token: string,
  subjectUserId?: string
): Promise<ApiResult<PlayerModelResponse>> {
  const qs = subjectUserId
    ? `?subject_user_id=${encodeURIComponent(subjectUserId)}`
    : "";
  return apiFetch<PlayerModelResponse>(`/api/v1/player-model${qs}`, { token });
}

// ─── Caregiver Dashboard & Safety Feed ──────────────────────────────────────

export async function fetchDashboardOverview(
  token: string,
  subjectUserId?: string
): Promise<ApiResult<DashboardOverviewResponse>> {
  const qs = subjectUserId
    ? `?subject_user_id=${encodeURIComponent(subjectUserId)}`
    : "";
  return apiFetch<DashboardOverviewResponse>(`/api/v1/dashboard/overview${qs}`, {
    token,
  });
}

export async function fetchSafetyEvents(
  token: string,
  subjectUserId?: string,
  limit = 30
): Promise<ApiResult<SafetyEventFeedResponse>> {
  const params = new URLSearchParams();
  if (subjectUserId) params.set("subject_user_id", subjectUserId);
  params.set("limit", String(limit));
  return apiFetch<SafetyEventFeedResponse>(
    `/api/v1/dashboard/safety-events?${params.toString()}`,
    { token }
  );
}

export async function submitAssistantFeedback(
  token: string,
  messageId: string,
  helpful: boolean
): Promise<ApiResult<MessageFeedbackResponse>> {
  return apiFetch<MessageFeedbackResponse>(
    `/api/v1/assistant/messages/${encodeURIComponent(messageId)}/feedback`,
    {
      method: "POST",
      token,
      body: { helpful },
    }
  );
}

export async function fetchAdaptationSummary(
  token: string,
  subjectUserId?: string
): Promise<ApiResult<UserAdaptationSummaryResponse>> {
  const qs = subjectUserId
    ? `?subject_user_id=${encodeURIComponent(subjectUserId)}`
    : "";
  return apiFetch<UserAdaptationSummaryResponse>(
    `/api/v1/dashboard/adaptation${qs}`,
    { token }
  );
}

// ─── Research De-identified Export ──────────────────────────────────────────

export async function fetchResearchDatasets(
  token: string
): Promise<ApiResult<ResearchDatasetsResponse>> {
  return apiFetch<ResearchDatasetsResponse>("/api/v1/research/datasets", {
    token,
  });
}

export async function fetchResearchExport(
  token: string,
  dataset: ResearchDatasetName,
  limit = 500
): Promise<ApiResult<ResearchDatasetExportResponse>> {
  return apiFetch<ResearchDatasetExportResponse>(
    `/api/v1/research/export/${encodeURIComponent(dataset)}?format=json&limit=${limit}`,
    { token }
  );
}
