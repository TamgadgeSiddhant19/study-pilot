const TOKEN_KEY = "studypilot_token";

let memoryToken: string | null = null;

export const getStoredToken = (): string | null => {
  if (memoryToken) return memoryToken;
  if (typeof window === "undefined") return null;
  try {
    const val = localStorage.getItem(TOKEN_KEY);
    memoryToken = val;
    return val;
  } catch {
    return null;
  }
};

export const setStoredToken = (token: string | null) => {
  memoryToken = token;
  if (typeof window === "undefined") return;
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {}
};

export const getApiBase = () => {
  const envBase = (process.env.NEXT_PUBLIC_API_BASE_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8001").replace(/\/$/, "");
  const baseWithV1 = envBase.endsWith("/api/v1") ? envBase : `${envBase}/api/v1`;

  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    // Align host (localhost vs 127.0.0.1) with browser URL so cookies and CORS remain same-site
    if (host === "localhost" && baseWithV1.includes("127.0.0.1")) {
      return baseWithV1.replace("127.0.0.1", "localhost");
    }
    if (host === "127.0.0.1" && baseWithV1.includes("localhost")) {
      return baseWithV1.replace("localhost", "127.0.0.1");
    }
  }

  return baseWithV1;
};

export const notifyDataChanged = () => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("studypilot-data-changed"));
  }
};

function getCsrfCookie(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(/(?:^|;\s*)studypilot_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

async function fetchJSON<T>(
  endpoint: string,
  options?: RequestInit & { timeoutMs?: number }
): Promise<T> {
  const apiBase = getApiBase();
  const url = `${apiBase}${endpoint}`;
  const token = getStoredToken();
  const timeoutMs = options?.timeoutMs ?? 45000;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options?.headers as Record<string, string>),
  };

  if (token && !headers["Authorization"]) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const method = (options?.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD" && !headers["X-CSRF-Token"]) {
    const csrf = getCsrfCookie();
    if (csrf) {
      headers["X-CSRF-Token"] = csrf;
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      cache: "no-store",
      credentials: "include",
      ...options,
      signal: options?.signal ?? controller.signal,
      headers,
    });
    if (!res.ok) {
      if (res.status === 401 && typeof window !== "undefined" && !endpoint.startsWith("/auth/") && token) {
        window.dispatchEvent(new CustomEvent("studypilot-auth-expired", { detail: { token } }));
      }
      const err = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(err.detail || `Request failed with status ${res.status}`);
    }
    if (res.status === 204) {
      return {} as T;
    }
    return await res.json();
  } catch (err: any) {
    if (err?.name === "AbortError") {
      throw new Error("Request timed out. Please check your connection and try again.");
    }
    if (process.env.NODE_ENV !== "production") {
      console.error(`[API Error] ${endpoint}:`, err);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// 0. Real Authentication & User Session
export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  account_type: "student" | "professional";
  education_level?: string;
  institution?: string;
  learning_stage?: string;
  current_role?: string;
  experience_range?: string;
  skill_level?: string;
  target_role?: string;
  target_date?: string;
  daily_flight_quota_hours?: number;
  is_onboarded: boolean;
  is_active: boolean;
  name?: string;
  csrf_token?: string;
  home_wallpaper_url?: string | null;
  home_wallpaper_filename?: string | null;
  home_wallpaper_pos_x?: number;
  home_wallpaper_pos_y?: number;
  home_wallpaper_zoom?: number;
  home_wallpaper_updated_at?: string | null;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  csrf_token: string;
  user: AuthUser;
}

export interface RegisterPayload {
  email: string;
  password: string;
  full_name: string;
  account_type: "student" | "professional";
  education_level?: string;
  institution?: string;
  learning_stage?: string;
  current_role?: string;
  experience_range?: string;
  skill_level?: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export const registerUser = async (data: RegisterPayload): Promise<AuthResponse> => {
  const res = await fetchJSON<AuthResponse>("/auth/register", { method: "POST", body: JSON.stringify(data) });
  if (res?.access_token) {
    setStoredToken(res.access_token);
  }
  return res;
};

export const loginUser = async (data: LoginPayload): Promise<AuthResponse> => {
  const res = await fetchJSON<AuthResponse>("/auth/login", { method: "POST", body: JSON.stringify(data) });
  if (res?.access_token) {
    setStoredToken(res.access_token);
  }
  return res;
};

export const loginDemoUser = async (): Promise<AuthResponse> => {
  const res = await fetchJSON<AuthResponse>("/auth/demo", { method: "POST" });
  if (res?.access_token) {
    setStoredToken(res.access_token);
  }
  return res;
};

export const logoutUser = async (): Promise<{ message: string }> => {
  try {
    return await fetchJSON<{ message: string }>("/auth/logout", { method: "POST" });
  } finally {
    setStoredToken(null);
  }
};

export const getAuthMe = () =>
  fetchJSON<AuthUser>("/auth/me");

export const updateAuthProfile = (data: Partial<AuthUser>) =>
  fetchJSON<AuthUser>("/auth/profile", { method: "PATCH", body: JSON.stringify(data) });

export const uploadHomeWallpaper = async (
  file: File,
  transform?: { pos_x?: number; pos_y?: number; zoom?: number }
): Promise<AuthUser> => {
  const formData = new FormData();
  formData.append("file", file);
  if (transform?.pos_x !== undefined) formData.append("pos_x", String(Math.round(transform.pos_x)));
  if (transform?.pos_y !== undefined) formData.append("pos_y", String(Math.round(transform.pos_y)));
  if (transform?.zoom !== undefined) formData.append("zoom", String(transform.zoom));

  const apiBase = getApiBase();
  const token = getStoredToken();
  const headers: Record<string, string> = {};
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${apiBase}/users/me/wallpaper`, {
    method: "POST",
    body: formData,
    headers,
    credentials: "include",
  });

  if (!res.ok) {
    let errorDetail = `Failed to upload wallpaper (${res.status})`;
    try {
      const errJson = await res.json();
      if (errJson?.detail) errorDetail = errJson.detail;
    } catch {}
    throw new Error(errorDetail);
  }

  const updated = await res.json();
  notifyDataChanged();
  return updated;
};

export const updateHomeWallpaperTransform = async (transform: {
  pos_x: number;
  pos_y: number;
  zoom: number;
}): Promise<AuthUser> => {
  const res = await fetchJSON<AuthUser>("/users/me/wallpaper", {
    method: "PATCH",
    body: JSON.stringify(transform),
  });
  notifyDataChanged();
  return res;
};

export const removeHomeWallpaper = async (): Promise<AuthUser> => {
  const res = await fetchJSON<AuthUser>("/users/me/wallpaper", { method: "DELETE" });
  notifyDataChanged();
  return res;
};


// 1. Overview Analytics
export interface OverviewData {
  candidate_name: string;
  target_role: string;
  target_date: string;
  days_remaining: number;
  on_track_percentage: number;
  streak_days: number;
  weekly_velocity_percentage: number;
  daily_flight_quota_hours: number;
  flight_hours_today: number;
  flight_percentage: number;
  milestones_completed: number;
  milestones_total: number;
  milestones_percentage: number;
  leetcode: {
    total_solved: number;
    easy: number;
    medium: number;
    hard: number;
    srs_due: number;
  };
}

export const getOverviewAnalytics = () => fetchJSON<OverviewData>("/analytics/overview");

export interface DailyStreakRecord {
  date: string;
  day_name: string;
  day_of_month: number;
  month_name: string;
  hours: number;
  tasks_completed?: number;
  active: boolean;
  is_today: boolean;
}

export interface StreakData {
  current_streak: number;
  next_milestone: number;
  days_to_milestone: number;
  milestone_progress_pct: number;
  total_active_days: number;
  total_hours: number;
  average_daily_hours: number;
  daily_records: DailyStreakRecord[];
}

export const getStreakData = () => fetchJSON<StreakData>("/analytics/streak");

// 2. Tasks
export interface Task {
  id: number;
  title: string;
  subject: string;
  description?: string;
  priority: "P0" | "P1" | "P2";
  status: "todo" | "in_progress" | "completed";
  completed: boolean;
  estimated_minutes: number;
  actual_minutes: number;
  due_date?: string;
  completed_at?: string;
  created_at?: string;
}

export const getTasks = (params?: { completed?: boolean; priority?: string }) => {
  const query = new URLSearchParams();
  if (params?.completed !== undefined) query.set("completed", String(params.completed));
  if (params?.priority) query.set("priority", params.priority);
  const qStr = query.toString();
  return fetchJSON<Task[]>(`/tasks${qStr ? `?${qStr}` : ""}`);
};

export const createTask = async (data: Partial<Task>) => {
  const res = await fetchJSON<Task>("/tasks", { method: "POST", body: JSON.stringify(data) });
  notifyDataChanged();
  return res;
};

export const updateTask = async (id: number, data: Partial<Task>) => {
  const res = await fetchJSON<Task>(`/tasks/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  notifyDataChanged();
  return res;
};

export const deleteTask = async (id: number) => {
  const res = await fetchJSON<void>(`/tasks/${id}`, { method: "DELETE" });
  notifyDataChanged();
  return res;
};

export const carryForwardTasks = async () => {
  const res = await fetchJSON<Task[]>("/tasks/carry-forward", { method: "POST" });
  notifyDataChanged();
  return res;
};

// 3. Roadmaps
export interface RoadmapTopic {
  id: number;
  roadmap_id: number;
  title: string;
  category: string;
  description?: string;
  status: "not_started" | "in_progress" | "completed" | "mastered";
  mastery_percentage: number;
  estimated_hours: number;
}

export interface Roadmap {
  id: number;
  title: string;
  slug: string;
  description?: string;
  category: string;
  icon: string;
  color: string;
  topics: RoadmapTopic[];
}

export const getRoadmaps = () => fetchJSON<Roadmap[]>("/roadmaps");

export const updateTopicMastery = async (topicId: number, data: { status?: string; mastery_percentage?: number }) => {
  const res = await fetchJSON<RoadmapTopic>(`/roadmaps/topics/${topicId}`, { method: "PATCH", body: JSON.stringify(data) });
  notifyDataChanged();
  return res;
};

// 4. Focus Sessions
export interface FocusSession {
  id: number;
  task_id?: number;
  subject: string;
  duration_minutes: number;
  session_type: string;
  completed?: boolean;
  notes?: string;
  created_at: string;
}

export interface FocusStats {
  total_minutes_today: number;
  total_sessions_today: number;
  weekly_hours: number;
  current_streak_days: number;
}

export const getSessions = () => fetchJSON<FocusSession[]>("/sessions");

export const logFocusSession = async (data: {
  subject: string;
  duration_minutes: number;
  session_type?: string;
  notes?: string;
  task_id?: number;
  completed?: boolean;
}) => {
  const res = await fetchJSON<FocusSession>("/sessions", { method: "POST", body: JSON.stringify(data) });
  notifyDataChanged();
  return res;
};

export const getFocusStats = () => fetchJSON<FocusStats>("/sessions/stats");

// 5. LeetCode Tracker
export interface LeetCodeProblem {
  id: number;
  problem_number: number;
  title: string;
  url?: string;
  difficulty: "Easy" | "Medium" | "Hard";
  topics: string;
  pattern: string;
  status: "Solved" | "In Progress" | "Review Needed";
  time_complexity: string;
  space_complexity: string;
  notes?: string;
  attempts: number;
  interval_days: number;
  repetitions: number;
  next_review_at?: string;
}

export interface LeetCodeStats {
  total_solved: number;
  easy_count: number;
  medium_count: number;
  hard_count: number;
  due_reviews_count: number;
  overdue_count: number;
}

export const getLeetCodeProblems = (srsDueOnly?: boolean) =>
  fetchJSON<LeetCodeProblem[]>(`/leetcode${srsDueOnly ? "?srs_due_only=true" : ""}`);

export const logLeetCodeProblem = async (data: Partial<LeetCodeProblem>) => {
  const res = await fetchJSON<LeetCodeProblem>("/leetcode", { method: "POST", body: JSON.stringify(data) });
  notifyDataChanged();
  return res;
};

export const toggleLeetCodeProblem = async (data: Partial<LeetCodeProblem>): Promise<{ problem_number: number; solved: boolean; id: number | null }> => {
  const res = await fetchJSON<{ problem_number: number; solved: boolean; id: number | null }>("/leetcode/toggle", {
    method: "POST",
    body: JSON.stringify(data),
  });
  notifyDataChanged();
  return res;
};

export const submitSRSReview = async (problemId: number, quality: number) => {
  const res = await fetchJSON<LeetCodeProblem>(`/leetcode/${problemId}/review`, { method: "POST", body: JSON.stringify({ quality }) });
  notifyDataChanged();
  return res;
};

export const deleteLeetCodeProblem = async (problemId: number) => {
  const res = await fetchJSON<void>(`/leetcode/${problemId}`, { method: "DELETE" });
  notifyDataChanged();
  return res;
};

export const getLeetCodeStats = () => fetchJSON<LeetCodeStats>("/leetcode/stats");

// 6. Resources
export interface LearningResource {
  id: number;
  title: string;
  url: string;
  category: "article" | "documentation" | "course" | "video" | "paper" | "book";
  subject: string;
  rating: number;
  notes?: string;
  status: "bookmarked" | "reading" | "completed";
  created_at: string;
}

export const getResources = (category?: string) =>
  fetchJSON<LearningResource[]>(`/resources${category ? `?category=${category}` : ""}`);

export const createResource = async (data: Partial<LearningResource>) => {
  const res = await fetchJSON<LearningResource>("/resources", { method: "POST", body: JSON.stringify(data) });
  notifyDataChanged();
  return res;
};

export const updateResource = async (id: number, data: Partial<LearningResource>) => {
  const res = await fetchJSON<LearningResource>(`/resources/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  notifyDataChanged();
  return res;
};

export const deleteResource = async (id: number) => {
  const res = await fetchJSON<void>(`/resources/${id}`, { method: "DELETE" });
  notifyDataChanged();
  return res;
};

export interface RAGSource {
  document_id: number;
  filename: string;
  chunk_id?: number;
  page_number?: number;
  section?: string;
  similarity_score: number;
  snippet: string;
}

export interface ActionProposal {
  id: number;
  action_type: string;
  status: string;
  summary: string;
  payload: any;
  created_at?: string;
  expires_at?: string;
}

export interface ActionExecutionResult {
  status: string;
  proposal_id: number;
  action_type: string;
  message: string;
  details?: Record<string, any>;
}

// 7. AI Study Coach
export interface CoachMessage {
  id: number;
  conversation_id?: number;
  role: "user" | "assistant" | "system";
  content: string;
  grounding_source?: string;
  sources?: RAGSource[];
  rag_used?: boolean;
  evidence_sufficient?: boolean;
  proposed_actions?: ActionProposal[];
  inference_ms?: number;
  depth?: string;
  tags?: string;
  structured_plan?: string;
  created_at?: string;
}

export interface CoachConversation {
  id: number;
  title: string;
  track: string;
  messages: CoachMessage[];
}

export interface StudyPlanItem {
  title: string;
  subject: string;
  duration_minutes: number;
  priority: string;
  prerequisite?: string;
  completion_criteria: string;
}

export interface StructuredPlan {
  target_role: string;
  timeframe_days: number;
  daily_quota_hours: number;
  feasibility_score: number;
  is_realistic: boolean;
  assessment_notes: string;
  warnings: string[];
  proposed_tasks: StudyPlanItem[];
}

export const getCoachConversations = () => fetchJSON<CoachConversation[]>("/coach/conversations");

export const sendCoachMessage = (
  message: string,
  conversation_id?: number,
  response_preference?: "balanced" | "concise" | "step_by_step",
  knowledge_scope?: "both" | "documents" | "general",
  document_ids?: number[]
) =>
  fetchJSON<CoachMessage>("/coach/chat", {
    method: "POST",
    body: JSON.stringify({
      message,
      conversation_id,
      response_preference,
      knowledge_scope,
      ...(document_ids !== undefined ? { document_ids } : {}),
    }),
  });

export const getPendingActionProposals = () =>
  fetchJSON<ActionProposal[]>("/coach/actions/pending");

export const confirmActionProposal = async (proposalId: number): Promise<ActionExecutionResult> => {
  const res = await fetchJSON<ActionExecutionResult>(`/coach/actions/${proposalId}/confirm`, { method: "POST" });
  notifyDataChanged();
  return res;
};

export const rejectActionProposal = async (proposalId: number): Promise<ActionExecutionResult> => {
  const res = await fetchJSON<ActionExecutionResult>(`/coach/actions/${proposalId}/reject`, { method: "POST" });
  notifyDataChanged();
  return res;
};

// 8. RAG Knowledge Documents
export interface DocumentItem {
  id: number;
  user_id: number;
  filename: string;
  content_type: string;
  file_size_bytes: number;
  processing_status: "uploaded" | "processing" | "ready" | "failed";
  error_message?: string;
  chunk_count: number;
  created_at: string;
  updated_at: string;
}

export interface DocumentListResponse {
  documents: DocumentItem[];
  total: number;
}

export interface RAGSearchResultItem {
  chunk_id: number;
  document_id: number;
  document_title: string;
  chunk_text: string;
  page_number?: number;
  section?: string;
  similarity_score: number;
  distance: number;
}

export interface DocumentChunkPreview {
  id: number;
  chunk_index: number;
  page_number?: number;
  section?: string;
  chunk_text: string;
}

export interface DocumentPreview {
  document_id: number;
  filename: string;
  content_type: string;
  processing_status: string;
  chunk_count: number;
  chunks: DocumentChunkPreview[];
  total_chunks: number;
}

export const getDocuments = () => fetchJSON<DocumentListResponse>("/knowledge/documents");

export const getDocumentPreview = (documentId: number, limit = 10) =>
  fetchJSON<DocumentPreview>(`/knowledge/documents/${documentId}/preview?limit=${limit}`);

export const uploadDocument = async (file: File): Promise<DocumentItem> => {
  const formData = new FormData();
  formData.append("file", file);

  const apiBase = getApiBase();
  const token = getStoredToken();
  const headers: Record<string, string> = {};
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${apiBase}/knowledge/documents`, {
    method: "POST",
    body: formData,
    headers,
    credentials: "include",
  });

  if (!res.ok) {
    let errorDetail = `Failed to upload document (${res.status})`;
    try {
      const errJson = await res.json();
      if (errJson?.detail) errorDetail = errJson.detail;
    } catch {}
    throw new Error(errorDetail);
  }

  return res.json();
};

export const deleteDocument = (documentId: number) =>
  fetchJSON<{ status: string; message: string }>(`/knowledge/documents/${documentId}`, {
    method: "DELETE",
  });

export const reprocessDocument = (documentId: number) =>
  fetchJSON<DocumentItem>(`/knowledge/documents/${documentId}/reprocess`, {
    method: "POST",
  });

export const searchKnowledge = (query: string, top_k = 4) =>
  fetchJSON<{ query: string; results: RAGSearchResultItem[]; total_found: number }>("/knowledge/search", {
    method: "POST",
    body: JSON.stringify({ query, top_k }),
  });

export const generateCoachPlan = (data: {
  learning_goal: string;
  available_hours_per_day: number;
  deadline_days: number;
  current_skill_level: string;
  completed_topics: string[];
}) => fetchJSON<StructuredPlan>("/coach/plan", { method: "POST", body: JSON.stringify(data) });

export const applyCoachPlan = (plan: StructuredPlan) =>
  fetchJSON<{ status: string; tasks_created: number }>("/coach/plan/apply", {
    method: "POST",
    body: JSON.stringify(plan),
  });

export const resetCoachContext = () => fetchJSON<{ status: string }>("/coach/reset", { method: "POST" });

// 9. StudyPilot CodeLab — Online Compiler & Code Execution Engine
export interface CodeExecutionRequest {
  language: string;
  source_code: string;
  stdin?: string;
  cpu_time_limit?: number;
  memory_limit?: number;
}

export interface CodeExecutionResponse {
  token?: string;
  status: string;
  status_id: number;
  stdout?: string | null;
  stderr?: string | null;
  compile_output?: string | null;
  time?: number | null;
  memory?: number | null;
  exit_code?: number | null;
  language: string;
  created_at: string;
}

export interface SupportedLanguageItem {
  key: string;
  name: string;
  judge0_id: number;
  starter_code: string;
}

export const executeCode = (payload: CodeExecutionRequest): Promise<CodeExecutionResponse> =>
  fetchJSON<CodeExecutionResponse>("/code/execute", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const getCodeStatus = (token: string, language = "python"): Promise<CodeExecutionResponse> =>
  fetchJSON<CodeExecutionResponse>(`/code/status/${token}?language=${encodeURIComponent(language)}`);

export const getSupportedLanguages = (): Promise<SupportedLanguageItem[]> =>
  fetchJSON<SupportedLanguageItem[]>("/code/languages");

export interface CodeExplainRequest {
  source_code: string;
  language: string;
  problem_title?: string;
  problem_description?: string;
  execution_output?: string;
  execution_error?: string;
}

export interface CodeExplanationSections {
  overview: string;
  approach: string;
  step_by_step: string[];
  example_walkthrough?: string | null;
  key_concepts: string[];
  improvements: string[];
  summary: string;
}

export interface CodeExplainResponse {
  language: string;
  sections: CodeExplanationSections;
  model: string;
  has_execution_context: boolean;
  inference_ms: number;
}

export const explainCode = (payload: CodeExplainRequest): Promise<CodeExplainResponse> =>
  fetchJSON<CodeExplainResponse>("/code/explain", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export interface DebugTestCaseItem {
  input?: string;
  expected_output?: string;
  actual_output?: string;
  passed?: boolean;
  error?: string;
}

export interface CodeDebugRequest {
  source_code: string;
  language: string;
  problem_title?: string;
  problem_description?: string;
  compiler_error?: string;
  runtime_error?: string;
  execution_output?: string;
  expected_output?: string;
  actual_output?: string;
  test_results?: DebugTestCaseItem[];
  failed_test_cases?: DebugTestCaseItem[];
}

export interface DebugErrorLocation {
  line?: number | null;
  column?: number | null;
  snippet?: string | null;
}

export interface CodeDebugResponse {
  language: string;
  analysis_mode: "execution_backed" | "static_analysis";
  error_detected: boolean;
  error_category: "compilation" | "runtime" | "logical" | "potential" | "none";
  severity: "critical" | "high" | "medium" | "low" | "info";
  root_cause: string;
  error_location?: DebugErrorLocation | null;
  explanation: string;
  suggested_fix: string;
  corrected_code?: string | null;
  prevention_tips: string[];
  confidence: "high" | "medium" | "low";
  additional_notes?: string | null;
  model: string;
  inference_ms: number;
}

export const debugCode = (payload: CodeDebugRequest): Promise<CodeDebugResponse> =>
  fetchJSON<CodeDebugResponse>("/code/debug", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export interface CodeComplexityRequest {
  source_code: string;
  language: string;
  problem_title?: string;
  problem_description?: string;
}

export interface ComplexityDetail {
  big_o: string;
  explanation: string;
  assumptions: string[];
}

export interface BottleneckItem {
  section: string;
  line_start?: number | null;
  line_end?: number | null;
  reason: string;
  impact: string;
}

export interface OptimizationSuggestion {
  approach: string;
  expected_time?: string | null;
  expected_space?: string | null;
  trade_offs: string;
  pseudocode?: string | null;
}

export interface CodeComplexityResponse {
  language: string;
  overview: string;
  time_complexity: ComplexityDetail;
  space_complexity: ComplexityDetail;
  best_case?: ComplexityDetail | null;
  average_case?: ComplexityDetail | null;
  worst_case?: ComplexityDetail | null;
  reasoning: string;
  bottlenecks: BottleneckItem[];
  optimizations: OptimizationSuggestion[];
  assumptions: string[];
  confidence: "high" | "medium" | "low";
  summary: string;
  estimate_disclaimer: string;
  model: string;
  inference_ms: number;
}

export const analyzeComplexity = (payload: CodeComplexityRequest): Promise<CodeComplexityResponse> =>
  fetchJSON<CodeComplexityResponse>("/code/complexity", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export interface PreviousHintItem {
  hint_level: number;
  hint_title: string;
  hint_content: string;
}

export interface CodeHintRequest {
  problem_id: number;
  problem_title?: string;
  problem_description?: string;
  examples?: string[];
  constraints?: string[];
  difficulty?: string;
  topic?: string;
  pattern?: string;
  language: string;
  source_code?: string;
  failed_test_cases?: DebugTestCaseItem[];
  execution_error?: string;
  current_hint_level?: number;
  reveal_solution?: boolean;
  previous_hints?: PreviousHintItem[];
  user_question?: string;
}

export interface CodeHintHistoryItem {
  hint_level: number;
  hint_title: string;
  hint_content: string;
  learning_objective: string;
  next_step: string;
  is_solution_revealed: boolean;
  solution_content?: string | null;
  created_at?: string | null;
}

export interface HintAnalyticsSummary {
  hints_requested: number;
  highest_level: number;
  solution_revealed: boolean;
  is_solved: boolean;
  attempts: number;
}

export interface CodeHintResponse {
  problem_id: number;
  hint_level: number;
  hint_title: string;
  hint_content: string;
  learning_objective: string;
  next_step: string;
  is_solution_revealed: boolean;
  solution_content?: string | null;
  history: CodeHintHistoryItem[];
  analytics?: HintAnalyticsSummary | null;
  model: string;
  inference_ms: number;
}

export interface CodeHintSessionResponse {
  problem_id: number;
  highest_level: number;
  is_solution_revealed: boolean;
  hints: CodeHintHistoryItem[];
  analytics?: HintAnalyticsSummary | null;
}

export const requestCodeHint = (payload: CodeHintRequest): Promise<CodeHintResponse> =>
  fetchJSON<CodeHintResponse>("/code/hints", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const getCodeHintSession = (problemId: number): Promise<CodeHintSessionResponse> =>
  fetchJSON<CodeHintSessionResponse>(`/code/hints/${problemId}`);

export const resetCodeHintSession = (problemId: number): Promise<{ status: string; problem_id: number }> =>
  fetchJSON<{ status: string; problem_id: number }>("/code/hints/reset", {
    method: "POST",
    body: JSON.stringify({ problem_id: problemId }),
  });

export type TestCategoryType = "normal" | "edge" | "boundary" | "stress";
export type ExpectedOutputStatusType = "verified" | "inferred" | "unavailable";
export type TestExecutionVerdictType =
  | "passed"
  | "failed"
  | "compilation_error"
  | "runtime_error"
  | "comparison_unavailable"
  | "timeout";

export interface GeneratedTestCase {
  test_case_id: string;
  category: TestCategoryType;
  title: string;
  description: string;
  input: string;
  expected_output?: string | null;
  explanation: string;
  difficulty: string;
  constraints_checked: string[];
  confidence: "high" | "medium" | "low";
  expected_output_status: ExpectedOutputStatusType;
  comparison_mode: "exact" | "unordered_tokens" | "numeric_tolerance";
}

export interface TestGenerateRequest {
  problem_id: number;
  problem_title?: string;
  problem_description?: string;
  constraints?: string[];
  examples?: { input: string; expected_output: string }[];
  difficulty?: string;
  language: string;
  source_code?: string;
  max_cases?: number;
  regenerate?: boolean;
}

export interface TestGenerateResponse {
  problem_id: number;
  language: string;
  test_cases: GeneratedTestCase[];
  missing_context_warning?: string | null;
  model: string;
  inference_ms: number;
}

export interface TestCaseExecutionResult {
  test_case_id: string;
  title: string;
  category: TestCategoryType;
  input: string;
  expected_output?: string | null;
  expected_output_status: ExpectedOutputStatusType;
  actual_output?: string | null;
  verdict: TestExecutionVerdictType;
  status: string;
  status_id: number;
  compiler_error?: string | null;
  runtime_error?: string | null;
  time?: string | null;
  memory?: number | null;
  failure_explanation?: string | null;
}

export interface TestRunResponse {
  problem_id: number;
  language: string;
  total: number;
  passed_count: number;
  failed_count: number;
  error_count: number;
  unavailable_count: number;
  results: TestCaseExecutionResult[];
}

export interface TestSessionResponse {
  problem_id: number;
  language?: string | null;
  test_cases: GeneratedTestCase[];
  last_run?: TestRunResponse | null;
}

export const generateTestCases = (payload: TestGenerateRequest): Promise<TestGenerateResponse> =>
  fetchJSON<TestGenerateResponse>("/code/tests/generate", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const getGeneratedTests = (problemId: number): Promise<TestSessionResponse> =>
  fetchJSON<TestSessionResponse>(`/code/tests/${problemId}`);

export const runGeneratedTests = (payload: {
  problem_id: number;
  language: string;
  source_code: string;
  test_case_ids?: string[];
}): Promise<TestRunResponse> =>
  fetchJSON<TestRunResponse>("/code/tests/run", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export type ReviewSeverityType = "critical" | "high" | "medium" | "low" | "informational";
export type ReviewCategoryType =
  | "readability"
  | "maintainability"
  | "performance"
  | "best_practices"
  | "error_handling"
  | "security"
  | "code_smell";

export interface CodeReviewRequest {
  source_code: string;
  language: string;
  problem_id?: number;
  problem_title?: string;
  problem_description?: string;
  execution_output?: string;
  execution_error?: string;
  complexity_summary?: string;
}

export interface CodeReviewFinding {
  finding_id: string;
  title: string;
  category: ReviewCategoryType;
  severity: ReviewSeverityType;
  description: string;
  why_it_matters: string;
  suggested_improvement: string;
  line_start?: number | null;
  line_end?: number | null;
  confidence: "high" | "medium" | "low";
}

export interface CodeReviewResponse {
  language: string;
  overall_assessment: string;
  overall_quality: "excellent" | "good" | "fair" | "needs_work";
  strengths: string[];
  findings: CodeReviewFinding[];
  suggested_refactoring?: string | null;
  summary: string;
  review_disclaimer: string;
  model: string;
  inference_ms: number;
}

export const reviewCode = (payload: CodeReviewRequest): Promise<CodeReviewResponse> =>
  fetchJSON<CodeReviewResponse>("/code/review", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export type InterviewType = "dsa" | "coding_fundamentals" | "problem_solving";
export type InterviewDifficulty = "Easy" | "Medium" | "Hard";
export type InterviewStyle = "practice" | "timed";
export type InterviewStage =
  | "introduction"
  | "problem_discussion"
  | "approach_evaluation"
  | "coding"
  | "follow_up"
  | "final_evaluation"
  | "completed";

export interface InterviewMessageItem {
  role: "interviewer" | "candidate";
  content: string;
  stage: InterviewStage;
  created_at?: string | null;
}

export interface InterviewEvaluation {
  overall_assessment: string;
  evaluation_criteria_note: string;
  strengths: string[];
  weaknesses: string[];
  missed_edge_cases: string[];
  approach_quality: string;
  code_quality: string;
  complexity_analysis: string;
  communication_feedback: string;
  recommended_topics: string[];
  suggested_next_problems: string[];
  code_correctness_grounded: boolean;
}

export interface InterviewSessionResponse {
  session_id: number;
  interview_type: InterviewType;
  difficulty: InterviewDifficulty;
  topic: string;
  language: string;
  duration_minutes: number;
  style: InterviewStyle;
  stage: InterviewStage;
  status: "active" | "completed" | "interrupted";
  problem_id?: number | null;
  problem_title: string;
  problem_description: string;
  examples: { input: string; expected_output: string }[];
  constraints: string[];
  messages: InterviewMessageItem[];
  latest_code?: string | null;
  latest_execution?: Record<string, any> | null;
  evaluation?: InterviewEvaluation | null;
  started_at?: string | null;
  updated_at?: string | null;
}

export interface InterviewListItem {
  session_id: number;
  problem_title: string;
  difficulty: InterviewDifficulty;
  topic: string;
  language: string;
  stage: InterviewStage;
  status: "active" | "completed" | "interrupted";
  started_at?: string | null;
}

export const startInterview = (payload: {
  interview_type: InterviewType;
  difficulty: InterviewDifficulty;
  topic: string;
  language: string;
  duration_minutes: number;
  style: InterviewStyle;
  problem_id?: number;
  problem_title?: string;
  problem_description?: string;
  examples?: { input: string; expected_output: string }[];
  constraints?: string[];
}): Promise<InterviewSessionResponse> =>
  fetchJSON<InterviewSessionResponse>("/code/interview/start", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const listInterviews = (): Promise<InterviewListItem[]> =>
  fetchJSON<InterviewListItem[]>("/code/interview");

export const getInterview = (sessionId: number): Promise<InterviewSessionResponse> =>
  fetchJSON<InterviewSessionResponse>(`/code/interview/${sessionId}`);

export const respondInterview = (
  sessionId: number,
  payload: { message: string; source_code?: string; request_hint?: boolean }
): Promise<InterviewSessionResponse> =>
  fetchJSON<InterviewSessionResponse>(`/code/interview/${sessionId}/respond`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const submitInterviewCode = (
  sessionId: number,
  payload: { source_code: string; stdin?: string; language?: string }
): Promise<InterviewSessionResponse> =>
  fetchJSON<InterviewSessionResponse>(`/code/interview/${sessionId}/submit-code`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const endInterview = (sessionId: number): Promise<InterviewSessionResponse> =>
  fetchJSON<InterviewSessionResponse>(`/code/interview/${sessionId}/end`, {
    method: "POST",
  });

// 10. StudyPilot CodeLab — Stage 8: Coding Performance & Learning Insights
export interface CodingActivityItem {
  id: number;
  problem_number?: number | null;
  problem_title?: string | null;
  topic?: string | null;
  difficulty?: string | null;
  language: string;
  event_type: string;
  outcome: string;
  error_category?: string | null;
  mistake_tag?: string | null;
  duration_seconds?: number | null;
  created_at?: string | null;
}

export interface CodingOverviewResponse {
  has_activity: boolean;
  range_days: number;
  problems_attempted: number;
  problems_solved: number;
  problems_failed: number;
  problems_partial: number;
  problems_abandoned: number;
  overall_success_rate: number;
  current_streak_days: number;
  longest_streak_days: number;
  total_practice_seconds?: number | null;
  total_submissions: number;
  languages_used: Record<string, number>;
  hints_used_count: number;
  debug_sessions_count: number;
  interviews_completed: number;
  recent_activity: CodingActivityItem[];
}

export interface TopicPerformanceItem {
  topic: string;
  attempted: number;
  solved: number;
  success_rate: number;
  recent_performance: string;
  mastery_status: "insufficient_data" | "needs_focus" | "developing" | "proficient" | "mastered";
}

export interface DifficultyPerformanceItem {
  difficulty: string;
  attempted: number;
  solved: number;
  success_rate: number;
  trend: string;
}

export interface HeatmapDayItem {
  date: string;
  attempted: number;
  solved: number;
  sessions: number;
  practice_minutes: number;
}

export interface TrendPointItem {
  period_label: string;
  attempted: number;
  solved: number;
  success_rate: number;
  attempt_to_success_ratio?: number | null;
}

export interface CodingTrendsResponse {
  trends: TrendPointItem[];
  interview_sessions_total: number;
  interview_grounded_passes: number;
  avg_solving_seconds?: number | null;
}

export interface WeaknessItem {
  area: string;
  weakness_type: "observed" | "possible";
  confidence: "high" | "medium" | "low";
  reason: string;
  evidence_count: number;
}

export interface RecurringMistakeItem {
  mistake: string;
  source_type: "observed" | "ai_suggested";
  occurrences: number;
  description: string;
}

export interface LearningRecommendationItem {
  recommended_topic: string;
  reason: string;
  suggested_difficulty: InterviewDifficulty;
  recommended_problems_count: number;
  suggested_resources: string[];
  suggested_task_title: string;
}

export interface RecommendationsResponse {
  insufficient_data: boolean;
  message?: string | null;
  recommendations: LearningRecommendationItem[];
}

export interface CodingProgressReportResponse {
  report_id?: number | null;
  period: "weekly" | "monthly";
  insufficient_data: boolean;
  overall_summary: string;
  problems_attempted: number;
  problems_solved: number;
  strongest_topics: string[];
  weakest_topics: string[];
  recently_improved: string[];
  recurring_mistakes: string[];
  difficulty_summary: Record<string, any>;
  interview_summary?: string | null;
  recommended_next_steps: string[];
  cached: boolean;
  generated_at?: string | null;
}

export const recordCodingActivity = (payload: {
  problem_number?: number;
  problem_title?: string;
  topic?: string;
  difficulty?: string;
  language: string;
  event_type: "execute" | "submit" | "test_run" | "debug" | "hint" | "complexity" | "review" | "interview";
  outcome: "solved" | "passed" | "failed" | "compilation_error" | "runtime_error" | "timeout" | "partial" | "abandoned" | "info";
  source_code?: string;
}) =>
  fetchJSON<CodingActivityItem>("/codelab/insights/activity", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const getCodingOverview = (rangeDays = 30) =>
  fetchJSON<CodingOverviewResponse>(`/codelab/insights/overview?range_days=${rangeDays}`);

export const getTopicPerformance = (rangeDays = 90) =>
  fetchJSON<TopicPerformanceItem[]>(`/codelab/insights/topics?range_days=${rangeDays}`);

export const getDifficultyPerformance = (rangeDays = 90) =>
  fetchJSON<DifficultyPerformanceItem[]>(`/codelab/insights/difficulty?range_days=${rangeDays}`);

export const getCodingHeatmap = (rangeDays = 90) =>
  fetchJSON<HeatmapDayItem[]>(`/codelab/insights/heatmap?range_days=${rangeDays}`);

export const getCodingTrends = (rangeDays = 30) =>
  fetchJSON<CodingTrendsResponse>(`/codelab/insights/trends?range_days=${rangeDays}`);

export const getCodingWeaknesses = () =>
  fetchJSON<WeaknessItem[]>("/codelab/insights/weaknesses");

export const getRecurringMistakes = () =>
  fetchJSON<RecurringMistakeItem[]>("/codelab/insights/mistakes");

export const generateCodingRecommendations = () =>
  fetchJSON<RecommendationsResponse>("/codelab/insights/recommendations", { method: "POST" });

export const createTaskFromRecommendation = (payload: {
  title: string;
  subject?: string;
  description?: string;
  priority?: "P0" | "P1" | "P2";
  estimated_minutes?: number;
  confirmed: boolean;
}) =>
  fetchJSON<{ status: string; task_id: number; title: string; subject: string }>(
    "/codelab/insights/recommendations/create-task",
    { method: "POST", body: JSON.stringify(payload) }
  );

export const generateCodingReport = (period: "weekly" | "monthly", forceRefresh = false) =>
  fetchJSON<CodingProgressReportResponse>("/codelab/insights/reports/generate", {
    method: "POST",
    body: JSON.stringify({ period, force_refresh: forceRefresh }),
  });

export const listCodingReports = () =>
  fetchJSON<CodingProgressReportResponse[]>("/codelab/insights/reports");

