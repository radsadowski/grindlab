import { authorizedHeaders, notifyUnauthorized } from "./auth";
import type {
  Activity,
  Athlete,
  AuthSession,
  AthleteWithDerived,
  ChatMessage,
  ChatSession,
  ClimbingSession,
  CreateClimbingSessionInput,
  CreateGoalInput,
  CreatePlanInput,
  DailyHealth,
  Goal,
  GoalProgress,
  HealthStatus,
  Plan,
  PlanWithSessions,
  SummaryTask,
  SyncResult,
  SyncStatus,
  UpdateAthleteInput,
  UpdateClimbingSessionInput,
  UpdateGoalInput,
} from "./types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: string,
  ) {
    super(`api error ${status}: ${body}`);
    this.name = "ApiError";
  }
}

async function apiRequest(path: string, init?: RequestInit): Promise<Response> {
  const headers = authorizedHeaders(init?.headers);
  if (!headers.has("content-type")) headers.set("content-type", "application/json");
  const res = await fetch(path, {
    ...init,
    headers,
  });
  if (!res.ok) {
    if (res.status === 401) notifyUnauthorized();
    throw new ApiError(res.status, await res.text());
  }
  return res;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  return (await (await apiRequest(path, init)).json()) as T;
}

export async function apiFetchVoid(path: string, init?: RequestInit): Promise<void> {
  await apiRequest(path, init);
}

export function getHealth(): Promise<HealthStatus> {
  return apiFetch<HealthStatus>("/healthz");
}

export function getAuthSession(): Promise<AuthSession> {
  return apiFetch<AuthSession>("/api/auth/session");
}

export function getProfile(): Promise<AthleteWithDerived> {
  return apiFetch<AthleteWithDerived>("/api/profile");
}

export function updateProfile(input: UpdateAthleteInput): Promise<Athlete> {
  return apiFetch<Athlete>("/api/profile", { method: "PUT", body: JSON.stringify(input) });
}

export function listGoals(): Promise<Goal[]> {
  return apiFetch<Goal[]>("/api/goals");
}

export function createGoal(input: CreateGoalInput): Promise<Goal> {
  return apiFetch<Goal>("/api/goals", { method: "POST", body: JSON.stringify(input) });
}

export function updateGoal(id: string, input: UpdateGoalInput): Promise<Goal> {
  return apiFetch<Goal>(`/api/goals/${id}`, { method: "PATCH", body: JSON.stringify(input) });
}

export async function deleteGoal(id: string): Promise<void> {
  await apiFetchVoid(`/api/goals/${id}`, { method: "DELETE" });
}

export function getGoalProgress(id: string): Promise<GoalProgress> {
  return apiFetch<GoalProgress>(`/api/goals/${id}/progress`);
}

export function listPlans(): Promise<Plan[]> {
  return apiFetch<Plan[]>("/api/plans");
}

export function getPlan(id: string): Promise<PlanWithSessions> {
  return apiFetch<PlanWithSessions>(`/api/plans/${id}`);
}

export function createPlan(input: CreatePlanInput): Promise<PlanWithSessions> {
  return apiFetch<PlanWithSessions>("/api/plans", { method: "POST", body: JSON.stringify(input) });
}

export async function archivePlan(id: string): Promise<void> {
  await apiFetchVoid(`/api/plans/${id}`, { method: "DELETE" });
}

export function listClimbingSessions(from?: string, to?: string): Promise<ClimbingSession[]> {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const query = params.size > 0 ? `?${params.toString()}` : "";
  return apiFetch<ClimbingSession[]>(`/api/climbing-sessions${query}`);
}

export function createClimbingSession(input: CreateClimbingSessionInput): Promise<ClimbingSession> {
  return apiFetch<ClimbingSession>("/api/climbing-sessions", { method: "POST", body: JSON.stringify(input) });
}

export function updateClimbingSession(id: string, input: UpdateClimbingSessionInput): Promise<ClimbingSession> {
  return apiFetch<ClimbingSession>(`/api/climbing-sessions/${id}`, { method: "PUT", body: JSON.stringify(input) });
}

export async function deleteClimbingSession(id: string): Promise<void> {
  await apiFetchVoid(`/api/climbing-sessions/${id}`, { method: "DELETE" });
}

export function listChatSessions(): Promise<ChatSession[]> {
  return apiFetch<ChatSession[]>("/api/chat-sessions");
}

export function createChatSession(title?: string): Promise<ChatSession> {
  return apiFetch<ChatSession>("/api/chat-sessions", { method: "POST", body: JSON.stringify({ title }) });
}

export function listChatMessages(sessionId: string): Promise<ChatMessage[]> {
  return apiFetch<ChatMessage[]>(`/api/chat-sessions/${sessionId}/messages`);
}

export function syncNow(): Promise<SyncResult> {
  return apiFetch<SyncResult>("/api/sync", { method: "POST" });
}

export function getSyncStatus(): Promise<SyncStatus> {
  return apiFetch<SyncStatus>("/api/sync/status");
}

export function getDailyHealth(days = 30): Promise<DailyHealth[]> {
  return apiFetch<DailyHealth[]>(`/api/health?days=${days}`);
}

export function getActivities(days = 30): Promise<Activity[]> {
  return apiFetch<Activity[]>(`/api/activities?days=${days}`);
}

export function generateDashboardSummary(days = 7): Promise<SummaryTask> {
  return apiFetch<SummaryTask>("/api/dashboard/summary", {
    method: "POST",
    body: JSON.stringify({ days }),
  });
}

export function getSummaryTask(id: string): Promise<SummaryTask> {
  return apiFetch<SummaryTask>(`/api/dashboard/summary/${id}`);
}

export function listSummaryTasks(): Promise<SummaryTask[]> {
  return apiFetch<SummaryTask[]>("/api/dashboard/summary");
}
