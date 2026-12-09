import {
  authUserSchema,
  dataExportFileName,
  nextCursorSchema,
  noteSummarySchema,
  quotaExceededErrorSchema,
  type NoteSummary,
  type QuotaExceededError,
  CreateQuestionInput,
  notebookSchema,
  noteSchema,
  QuestionDto,
  questionSchema,
  reviewCardSchema,
  sourceSchema,
  type AuthUser,
  type CreateLinkSourceInput,
  type CreateNotebookInput,
  type CreateNoteInput,
  type CreateTextSourceInput,
  type NotebookDto,
  type NoteDto,
  type ReviewCardDto,
  type ReviewRating,
  type SourceDto,
  type UpdateNotebookInput,
  type UpdateNoteInput,
  SearchHitDto,
  searchHitSchema,
  aiMemoryGapSchema,
  type AiMemoryGapDto,
  aiCredentialSummarySchema,
  aiCredentialTestFailureSchema,
  aiSettingsSchema,
  type AiCredentialSummary,
  type AiSettings,
  type UpdateAiSettingsInput,
  aiUnavailableErrorSchema,
  openRouterConnectFailureSchema,
  type OpenRouterConnectFailure,
  questionSuggestionsSchema,
  type AiUnavailableReason,
  type QuestionSuggestionsDto,
  gradedAnswerSchema,
  type GradeAnswersInput,
  type GradedAnswerDto,
  studioNotebooksSchema,
  studioOverviewSchema,
  type StudioNotebooksDto,
  type StudioOverviewDto,
  sourceChunksSchema,
  type SourceChunksDto,
  practiceItemSchema,
  type PracticeItemDto,
  type PracticeKind,
  askNotebookResultSchema,
  type AskNotebookInput,
  type AskNotebookResultDto,
  studioSessionSchema,
  type StudioSessionDto,
  type StudioSessionRequest,
} from "@margem/shared";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

/** Safety net for "fetch every page" loops; per-user caps keep real lists far below it. */
const MAX_PAGES = 200;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** Set when the API answered 422 because a per-user cap was reached. */
    readonly quota?: QuotaExceededError,
    readonly aiUnavailable?: AiUnavailableReason,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function isAiUnavailable(error: unknown): boolean {
  return error instanceof ApiError && error.aiUnavailable !== undefined;
}

async function failed(res: Response, label: string): Promise<never> {
  let quota: QuotaExceededError | undefined;
  let aiUnavailable: AiUnavailableReason | undefined;
  if (res.status === 422 || res.status === 429 || res.status === 503) {
    const body: unknown = await res.json().catch(() => null);
    const quotaBody = quotaExceededErrorSchema.safeParse(body);
    if (quotaBody.success) quota = quotaBody.data;
    const aiBody = aiUnavailableErrorSchema.safeParse(body);
    if (aiBody.success) aiUnavailable = aiBody.data.reason;
  }
  throw new ApiError(`${label} failed with status ${res.status}`, res.status, quota, aiUnavailable);
}

function pageQuery(cursor: string | null): string {
  return cursor ? `?limit=100&cursor=${encodeURIComponent(cursor)}` : "?limit=100";
}

/** Walks a cursor-paginated endpoint until the last page. */
async function fetchAllPages<T>(
  fetchPage: (cursor: string | null) => Promise<{ items: T[]; nextCursor: string | null }>,
): Promise<T[]> {
  const all: T[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { items, nextCursor } = await fetchPage(cursor);
    all.push(...items);
    if (!nextCursor) break;
    cursor = nextCursor;
  }
  return all;
}

async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`${API_URL}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });
}

export async function requestMagicLink(email: string): Promise<void> {
  const res = await apiFetch("/auth/magic-link", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
  if (!res.ok) {
    throw new Error(`Request failed with status ${res.status}`);
  }
}

export async function verifyMagicLink(token: string): Promise<AuthUser> {
  const res = await apiFetch("/auth/verify", {
    method: "POST",
    body: JSON.stringify({ token }),
  });
  if (!res.ok) {
    throw new Error(`Verify failed with status ${res.status}`);
  }
  const data = (await res.json()) as { user: unknown };
  return authUserSchema.parse(data.user);
}

export async function downloadDataExport(): Promise<{ blob: Blob; fileName: string }> {
  const res = await apiFetch("/me/export", { method: "GET" });
  if (!res.ok) return failed(res, "Export data");
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const fileName = /filename="([^"]+)"/.exec(disposition)?.[1] ?? dataExportFileName(new Date());
  return { blob: await res.blob(), fileName };
}

export async function fetchCurrentUser(): Promise<AuthUser | null> {
  const res = await apiFetch("/auth/me", { method: "GET" });
  if (res.status === 401) return null;
  if (!res.ok) {
    throw new Error(`Fetch user failed with status ${res.status}`);
  }
  const data = (await res.json()) as { user: unknown };
  return authUserSchema.parse(data.user);
}

export async function logout(): Promise<void> {
  const res = await apiFetch("/auth/logout", { method: "POST" });
  if (!res.ok) {
    throw new Error(`Logout failed with status ${res.status}`);
  }
}

export async function logoutAll(): Promise<void> {
  const res = await apiFetch("/auth/logout-all", { method: "POST" });
  if (!res.ok) {
    throw new Error(`Logout all failed with status ${res.status}`);
  }
}

export function fetchNotebooks(): Promise<NotebookDto[]> {
  return fetchAllPages(async (cursor) => {
    const res = await apiFetch(`/notebooks${pageQuery(cursor)}`, { method: "GET" });
    if (!res.ok) await failed(res, "Fetch notebooks");
    const data = (await res.json()) as { notebooks: unknown[]; nextCursor: unknown };
    return {
      items: data.notebooks.map((item) => notebookSchema.parse(item)),
      nextCursor: nextCursorSchema.parse(data.nextCursor),
    };
  });
}

/** One page of a notebook's notes, after the note with id `cursor`. */
export async function fetchNotebookNotes(
  notebookId: string,
  cursor: string | null,
): Promise<{ notes: NoteSummary[]; nextCursor: string | null }> {
  const res = await apiFetch(
    `/notebooks/${encodeURIComponent(notebookId)}/notes${pageQuery(cursor)}`,
    { method: "GET" },
  );
  if (!res.ok) await failed(res, "Fetch notebook notes");
  const data = (await res.json()) as { notes: unknown[]; nextCursor: unknown };
  return {
    notes: data.notes.map((item) => noteSummarySchema.parse(item)),
    nextCursor: nextCursorSchema.parse(data.nextCursor),
  };
}

export async function createNotebook(input: CreateNotebookInput): Promise<NotebookDto> {
  const res = await apiFetch("/notebooks", {
    method: "POST",
    body: JSON.stringify(input),
  });
  if (!res.ok) await failed(res, "Create notebook");
  const data = (await res.json()) as { notebook: unknown };
  return notebookSchema.parse(data.notebook);
}

export async function updateNotebook(id: string, input: UpdateNotebookInput): Promise<NotebookDto> {
  const res = await apiFetch(`/notebooks/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(`Update notebook failed with status ${res.status}`);
  }
  const data = (await res.json()) as { notebook: unknown };
  return notebookSchema.parse(data.notebook);
}

export async function deleteNotebook(id: string): Promise<void> {
  const res = await apiFetch(`/notebooks/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    throw new Error(`Delete notebook failed with status ${res.status}`);
  }
}

export async function fetchNote(id: string): Promise<NoteDto> {
  const res = await apiFetch(`/notes/${encodeURIComponent(id)}`, { method: "GET" });
  if (!res.ok) await failed(res, "Fetch note");
  const data = (await res.json()) as { note: unknown };
  return noteSchema.parse(data.note);
}

export async function createNote(input: CreateNoteInput): Promise<NoteDto> {
  const res = await apiFetch("/notes", {
    method: "POST",
    body: JSON.stringify(input),
  });
  if (!res.ok) await failed(res, "Create note");
  const data = (await res.json()) as { note: unknown };
  return noteSchema.parse(data.note);
}

export async function updateNote(id: string, input: UpdateNoteInput): Promise<NoteDto> {
  const res = await apiFetch(`/notes/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(`Update note failed with status ${res.status}`);
  }
  const data = (await res.json()) as { note: unknown };
  return noteSchema.parse(data.note);
}

export async function deleteNote(id: string): Promise<void> {
  const res = await apiFetch(`/notes/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    throw new Error(`Delete note failed with status ${res.status}`);
  }
}

export function fetchQuestions(noteId: string): Promise<QuestionDto[]> {
  return fetchAllPages(async (cursor) => {
    const res = await apiFetch(
      `/notes/${encodeURIComponent(noteId)}/questions${pageQuery(cursor)}`,
      { method: "GET" },
    );
    if (!res.ok) await failed(res, "Fetch questions");
    const data = (await res.json()) as { questions: unknown[]; nextCursor: unknown };
    return {
      items: data.questions.map((item) => questionSchema.parse(item)),
      nextCursor: nextCursorSchema.parse(data.nextCursor),
    };
  });
}

export async function createQuestion(
  noteId: string,
  input: CreateQuestionInput,
): Promise<QuestionDto> {
  const res = await apiFetch(`/notes/${encodeURIComponent(noteId)}/questions`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  if (!res.ok) await failed(res, "Create question");
  const data = (await res.json()) as { question: unknown };
  return questionSchema.parse(data.question);
}

export async function deleteQuestion(questionId: string): Promise<void> {
  const res = await apiFetch(`/questions/${encodeURIComponent(questionId)}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    throw new Error(`Delete question failed with status ${res.status}`);
  }
}

export async function fetchDueReviews(): Promise<ReviewCardDto[]> {
  const res = await apiFetch("/reviews/due", { method: "GET" });
  if (!res.ok) {
    throw new Error(`Fetch due reviews failed with status ${res.status}`);
  }
  const data = (await res.json()) as { cards: unknown[] };
  return data.cards.map((item) => reviewCardSchema.parse(item));
}

export async function submitReview(
  reviewItemId: string,
  rating: ReviewRating,
): Promise<{ ok: true; nextDue: string; scheduledDays: number }> {
  const res = await apiFetch(`/reviews/${encodeURIComponent(reviewItemId)}/submit`, {
    method: "POST",
    body: JSON.stringify({ rating }),
  });
  if (!res.ok) {
    throw new Error(`Submit review failed with status ${res.status}`);
  }
  return (await res.json()) as { ok: true; nextDue: string; scheduledDays: number };
}

export async function enqueueStudyErrors(
  noteId: string,
  questionIds: string[],
): Promise<{ enqueued: number }> {
  const res = await apiFetch("/reviews/study-errors", {
    method: "POST",
    body: JSON.stringify({ noteId, questionIds }),
  });
  if (!res.ok) {
    throw new Error(`Enqueue study errors failed with status ${res.status}`);
  }
  return (await res.json()) as { enqueued: number };
}

export async function createTextSource(input: CreateTextSourceInput): Promise<SourceDto> {
  const res = await apiFetch("/sources/text", {
    method: "POST",
    body: JSON.stringify(input),
  });
  if (!res.ok) await failed(res, "Create source");
  const data = (await res.json()) as { source: unknown };
  return sourceSchema.parse(data.source);
}

export async function fetchSource(sourceId: string): Promise<SourceDto> {
  const res = await apiFetch(`/sources/${encodeURIComponent(sourceId)}`, { method: "GET" });
  if (!res.ok) {
    throw new Error(`Fetch source failed with status ${res.status}`);
  }
  const data = (await res.json()) as { source: unknown };
  return sourceSchema.parse(data.source);
}

export async function uploadFileSource(input: {
  notebookId: string;
  file: File;
  title?: string;
}): Promise<SourceDto> {
  const form = new FormData();
  form.append("notebookId", input.notebookId);
  if (input.title?.trim()) {
    form.append("title", input.title.trim());
  }
  form.append("file", input.file);

  const res = await fetch(`${API_URL}/sources/file`, {
    method: "POST",
    credentials: "include",
    body: form,
  });
  if (!res.ok) await failed(res, "Upload PDF source");
  const data = (await res.json()) as { source: unknown };
  return sourceSchema.parse(data.source);
}

export async function fetchSourceFileUrl(sourceId: string): Promise<string> {
  const res = await apiFetch(`/sources/${encodeURIComponent(sourceId)}/file`, { method: "GET" });
  if (!res.ok) await failed(res, "Fetch source file URL");
  const data = (await res.json()) as { url: string };
  return data.url;
}

export async function createLinkSource(input: CreateLinkSourceInput): Promise<SourceDto> {
  const res = await apiFetch("/sources/link", {
    method: "POST",
    body: JSON.stringify(input),
  });
  if (!res.ok) await failed(res, "Create link source");
  const data = (await res.json()) as { source: unknown };
  return sourceSchema.parse(data.source);
}

export async function deleteSource(sourceId: string): Promise<void> {
  const res = await apiFetch(`/sources/${encodeURIComponent(sourceId)}`, {
    method: "DELETE",
  });
  if (!res.ok) await failed(res, "Delete source");
}

export async function searchNotebook(
  notebookId: string,
  q: string,
  limit = 10,
): Promise<SearchHitDto[]> {
  const params = new URLSearchParams({
    notebookId,
    q,
    limit: String(limit),
  });
  const res = await apiFetch(`/search?${params.toString()}`, { method: "GET" });
  if (!res.ok) await failed(res, "Search notebook");
  const data = (await res.json()) as { hits: unknown[] };
  return data.hits.map((hit) => searchHitSchema.parse(hit));
}

export type AiCredentialFailure =
  "invalid_key" | "provider_unreachable" | "keys_unavailable" | "unknown";

export class AiCredentialError extends Error {
  constructor(readonly reason: AiCredentialFailure) {
    super(`Save AI credential failed: ${reason}`);
    this.name = "AiCredentialError";
  }
}

export async function fetchAiSettings(): Promise<AiSettings> {
  const res = await apiFetch("/ai/settings", { method: "GET" });
  if (!res.ok) await failed(res, "Fetch AI settings");
  const data = (await res.json()) as { settings: unknown };
  return aiSettingsSchema.parse(data.settings);
}

export async function updateAiSettings(input: UpdateAiSettingsInput): Promise<AiSettings> {
  const res = await apiFetch("/ai/settings", { method: "PUT", body: JSON.stringify(input) });
  if (!res.ok) await failed(res, "Update AI settings");
  const data = (await res.json()) as { settings: unknown };
  return aiSettingsSchema.parse(data.settings);
}

export async function saveGroqKey(apiKey: string): Promise<AiCredentialSummary> {
  const res = await apiFetch("/ai/credentials", {
    method: "POST",
    body: JSON.stringify({ provider: "groq", apiKey }),
  });
  if (!res.ok) throw new AiCredentialError(await credentialFailure(res));
  const data = (await res.json()) as { credential: unknown };
  return aiCredentialSummarySchema.parse(data.credential);
}

export async function removeAiCredential(provider: AiCredentialSummary["provider"]): Promise<void> {
  const res = await apiFetch(`/ai/credentials/${encodeURIComponent(provider)}`, {
    method: "DELETE",
  });
  if (!res.ok && res.status !== 404) await failed(res, "Remove AI credential");
}

async function credentialFailure(res: Response): Promise<AiCredentialFailure> {
  const body: unknown = await res.json().catch(() => null);
  const known = aiCredentialTestFailureSchema.safeParse(body);
  if (known.success) return known.data.code;
  if (
    res.status === 503 &&
    typeof body === "object" &&
    body !== null &&
    (body as { message?: unknown }).message === "ai_keys_unavailable"
  ) {
    return "keys_unavailable";
  }
  return "unknown";
}

export async function suggestQuestions(noteId: string): Promise<QuestionSuggestionsDto> {
  const res = await apiFetch(`/notes/${encodeURIComponent(noteId)}/questions/suggestions`, {
    method: "POST",
  });
  if (!res.ok) await failed(res, "Suggest questions");
  return questionSuggestionsSchema.parse(await res.json());
}

export async function approveQuestion(questionId: string): Promise<QuestionDto> {
  const res = await apiFetch(`/questions/${encodeURIComponent(questionId)}/approve`, {
    method: "POST",
  });
  if (!res.ok) await failed(res, "Approve question");
  const data = (await res.json()) as { question: unknown };
  return questionSchema.parse(data.question);
}

export async function discardQuestion(questionId: string): Promise<void> {
  const res = await apiFetch(`/questions/${encodeURIComponent(questionId)}/discard`, {
    method: "POST",
  });
  if (!res.ok && res.status !== 404) await failed(res, "Discard question");
}

export async function gradeAnswers(items: GradeAnswersInput["items"]): Promise<GradedAnswerDto[]> {
  const res = await apiFetch("/questions/grade", {
    method: "POST",
    body: JSON.stringify({ items }),
  });
  if (!res.ok) await failed(res, "Grade answers");
  const data = (await res.json()) as { results: unknown[] };
  return data.results.map((item) => gradedAnswerSchema.parse(item));
}

export async function explainAnswer(questionId: string, answer: string): Promise<string> {
  const res = await apiFetch(`/questions/${encodeURIComponent(questionId)}/explain`, {
    method: "POST",
    body: JSON.stringify({ answer }),
  });
  if (!res.ok) await failed(res, "Explain answer");
  const data = (await res.json()) as { explanation: unknown };
  if (typeof data.explanation !== "string") throw new ApiError("Explain answer: bad body", 500);
  return data.explanation;
}

export async function checkMemoryGapsWithAi(
  noteId: string,
): Promise<{ gaps: AiMemoryGapDto[]; hasMemoryText: boolean }> {
  const res = await apiFetch("/sources/memory-gaps/check", {
    method: "POST",
    body: JSON.stringify({ noteId }),
  });
  if (!res.ok) await failed(res, "Check memory gaps with AI");
  const data = (await res.json()) as { gaps: unknown[]; hasMemoryText: boolean };
  return {
    gaps: data.gaps.map((item) => aiMemoryGapSchema.parse(item)),
    hasMemoryText: Boolean(data.hasMemoryText),
  };
}

export type OpenRouterFailure = OpenRouterConnectFailure["code"] | "unknown";

export class OpenRouterConnectError extends Error {
  constructor(readonly reason: OpenRouterFailure) {
    super(`Connect OpenRouter failed: ${reason}`);
    this.name = "OpenRouterConnectError";
  }
}

export async function startOpenRouterConnection(): Promise<string> {
  const res = await apiFetch("/ai/openrouter/connect", { method: "POST" });
  if (!res.ok) await failed(res, "Start OpenRouter connection");
  const data = (await res.json()) as { url?: unknown };
  const url = typeof data.url === "string" ? new URL(data.url) : null;
  if (!url || url.origin !== "https://openrouter.ai") {
    throw new OpenRouterConnectError("unknown");
  }
  return url.toString();
}

export async function finishOpenRouterConnection(
  state: string,
  code: string,
): Promise<AiCredentialSummary> {
  const res = await apiFetch("/ai/openrouter/finish", {
    method: "POST",
    body: JSON.stringify({ state, code }),
  });
  if (res.status === 401) await failed(res, "Finish OpenRouter connection");
  if (!res.ok) {
    const parsed = openRouterConnectFailureSchema.safeParse(await res.json().catch(() => null));
    throw new OpenRouterConnectError(parsed.success ? parsed.data.code : "unknown");
  }
  const data = (await res.json()) as { credential: unknown };
  return aiCredentialSummarySchema.parse(data.credential);
}

export async function fetchStudioOverview(notebookId: string): Promise<StudioOverviewDto> {
  const res = await apiFetch(`/notebooks/${encodeURIComponent(notebookId)}/studio`);
  if (!res.ok) await failed(res, "Studio overview");
  return studioOverviewSchema.parse(await res.json());
}

export async function fetchStudioNotebooks(): Promise<StudioNotebooksDto> {
  const res = await apiFetch("/studio");
  if (!res.ok) await failed(res, "Studio notebooks");
  return studioNotebooksSchema.parse(await res.json());
}

export async function fetchSourceChunks(sourceId: string): Promise<SourceChunksDto> {
  const res = await apiFetch(`/sources/${encodeURIComponent(sourceId)}/chunks`);
  if (!res.ok) await failed(res, "Source chunks");
  return sourceChunksSchema.parse(await res.json());
}

const practiceListSchema = practiceItemSchema.array();

export async function fetchSourcePractice(sourceId: string): Promise<PracticeItemDto[]> {
  const res = await apiFetch(`/sources/${encodeURIComponent(sourceId)}/practice`);
  if (!res.ok) await failed(res, "Source practice");
  const data = (await res.json()) as { items: unknown };
  return practiceListSchema.parse(data.items);
}

export async function generatePractice(
  sourceId: string,
  kinds: PracticeKind[],
): Promise<PracticeItemDto[]> {
  const res = await apiFetch(`/sources/${encodeURIComponent(sourceId)}/practice/generate`, {
    method: "POST",
    body: JSON.stringify({ kinds }),
  });
  if (!res.ok) await failed(res, "Generate practice");
  const data = (await res.json()) as { items: unknown };
  return practiceListSchema.parse(data.items);
}

export async function approvePractice(practiceId: string): Promise<PracticeItemDto> {
  const res = await apiFetch(`/practice/${encodeURIComponent(practiceId)}/approve`, {
    method: "POST",
  });
  if (!res.ok) await failed(res, "Approve practice");
  const data = (await res.json()) as { item: unknown };
  return practiceItemSchema.parse(data.item);
}

export async function discardPractice(practiceId: string): Promise<void> {
  const res = await apiFetch(`/practice/${encodeURIComponent(practiceId)}/discard`, {
    method: "POST",
  });
  if (!res.ok) await failed(res, "Discard practice");
}

export async function askNotebook(
  notebookId: string,
  input: AskNotebookInput,
): Promise<AskNotebookResultDto> {
  const res = await apiFetch(`/notebooks/${encodeURIComponent(notebookId)}/ask`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  if (!res.ok) await failed(res, "Ask notebook");
  return askNotebookResultSchema.parse(await res.json());
}

export async function buildStudioSession(
  notebookId: string,
  input: StudioSessionRequest,
): Promise<StudioSessionDto> {
  const res = await apiFetch(`/notebooks/${encodeURIComponent(notebookId)}/studio/session`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  if (!res.ok) await failed(res, "Studio session");
  return studioSessionSchema.parse(await res.json());
}
