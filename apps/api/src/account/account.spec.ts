import {
  BadRequestException,
  type MiddlewareConsumer,
  Module,
  type NestModule,
} from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { ThrottlerModule } from "@nestjs/throttler";
import cookieParser from "cookie-parser";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE_ACCOUNT_MISMATCH, dataExportSchema } from "@margem/shared";
import { AuthService } from "../auth/auth.service";
import { SESSION_COOKIE_NAME } from "../auth/session";
import { REDIS_CLIENT } from "../health/redis.health";
import { AuditService } from "../observability/audit.service";
import { captureAccountCleanupFailure } from "../observability/sentry";
import { SecurityEventsService } from "../observability/security-events.service";
import { PoliciesModule } from "../policies/policies.module";
import { PrismaService } from "../prisma/prisma.service";
import { hashForLogs } from "../security/client-fingerprint";
import { ALLOWED_ORIGIN } from "../security/csrf-origin.guard";
import { RequestContextMiddleware } from "../security/request-context";
import { GLOBAL_GUARDS } from "../security/security.module";
import { createThrottlers } from "../security/throttlers";
import type { SearchIndexService } from "../search/search-index.service";
import type { SourceIngestQueue } from "../sources/source-ingest.queue";
import type { StorageService } from "../sources/storage.service";
import { FakeCascadeDb } from "../testing/fake-cascade-db";
import { FakeRedis } from "../testing/fake-redis";
import { AccountCleanupQueue, type AccountCleanupTask } from "./account-cleanup.queue";
import { AccountController } from "./account.controller";
import { AccountExportService } from "./account-export.service";
import { AccountService } from "./account.service";
import { ExportLimitGuard } from "./export-limit.guard";

vi.mock("../observability/sentry", () => ({ captureAccountCleanupFailure: vi.fn() }));

function seedUser(db: FakeCascadeDb, id: string, email: string): void {
  db.insert("User", { id, email });
  db.insert("Session", { id: `${id}-session`, userId: id, tokenHash: `${id}-hash` });
  db.insert("AuthAccount", { id: `${id}-google`, userId: id, provider: "google" });
  db.insert("AiSettings", { id: `${id}-ai`, userId: id });
  db.insert("AiCredential", { id: `${id}-groq`, userId: id, provider: "groq" });
  db.insert("AiUsage", { id: `${id}-usage`, userId: id });
  db.insert("AuditLog", { id: `${id}-login`, userId: id, action: "auth.login" });
  for (const suffix of ["live", "trashed"]) {
    const notebookId = `${id}-nb-${suffix}`;
    db.insert("Notebook", { id: notebookId, ownerId: id });
    db.insert("Source", {
      id: `${notebookId}-pdf`,
      notebookId,
      type: "file",
      storageKey: `sources/${notebookId}/file.pdf`,
      deletedAt: suffix === "trashed" ? new Date() : null,
    });
    db.insert("Source", { id: `${notebookId}-link`, notebookId, type: "link", storageKey: null });
    db.insert("SourceChunk", { id: `${notebookId}-chunk`, sourceId: `${notebookId}-pdf` });
    db.insert("PracticeItem", {
      id: `${notebookId}-practice`,
      notebookId,
      sourceId: `${notebookId}-pdf`,
      sourceChunkId: `${notebookId}-chunk`,
    });
    db.insert("Note", {
      id: `${notebookId}-note`,
      notebookId,
      authorId: id,
      sourceId: `${notebookId}-pdf`,
    });
    db.insert("Anchor", { id: `${notebookId}-anchor`, noteId: `${notebookId}-note` });
    db.insert("Cloze", {
      id: `${notebookId}-cloze`,
      noteId: `${notebookId}-note`,
      anchorId: `${notebookId}-anchor`,
    });
    db.insert("Question", {
      id: `${notebookId}-question`,
      noteId: `${notebookId}-note`,
      anchorId: `${notebookId}-anchor`,
      authorId: id,
    });
  }
  db.insert("ReviewItem", { id: `${id}-review`, userId: id });
  db.insert("ReviewLog", { id: `${id}-review-log`, reviewItemId: `${id}-review` });
}

function userDataMentioning(db: FakeCascadeDb, needle: string): string[] {
  return [...db.tables]
    .filter(([model]) => model !== "AuditLog")
    .flatMap(([model, rows]) =>
      rows.filter((row) => JSON.stringify(row).includes(needle)).map((row) => `${model}:${row.id}`),
    );
}

function setup() {
  const db = new FakeCascadeDb();
  seedUser(db, "ana", "ana@exemplo.com");
  seedUser(db, "bia", "bia@exemplo.com");
  const prisma = db.client() as unknown as PrismaService;

  const deletedKeys: string[] = [];
  const storage = {
    deleteObject: vi.fn(async (key: string) => {
      deletedKeys.push(key);
    }),
  };
  const searchIndex = {
    isConfigured: vi.fn(() => true),
    deleteByNotebookIds: vi.fn(async (_ids: string[]) => true),
  };
  const ingestQueue = { discardJobs: vi.fn(async (_ids: string[]) => undefined) };
  const cleanup = new AccountCleanupQueue(
    storage as unknown as StorageService,
    searchIndex as unknown as SearchIndexService,
  );
  const service = new AccountService(prisma, cleanup, ingestQueue as unknown as SourceIngestQueue);
  return { db, prisma, storage, deletedKeys, searchIndex, ingestQueue, cleanup, service };
}

function fakeQueue() {
  return { add: vi.fn(async (_name: string, _data: AccountCleanupTask, _opts: unknown) => ({})) };
}

describe("AccountService.deleteAccount", () => {
  beforeEach(() => {
    vi.mocked(captureAccountCleanupFailure).mockClear();
  });

  it("removes the user and every row that belongs to them, leaving other people intact", async () => {
    const { db, service } = setup();
    const before = userDataMentioning(db, "bia");

    await service.deleteAccount("ana", "ANA@exemplo.com ");

    expect(userDataMentioning(db, "ana")).toEqual([]);
    expect(userDataMentioning(db, "bia")).toEqual(before);
  });

  it("unlinks old audit entries and records account.deleted with only the e-mail hash", async () => {
    const { db, service } = setup();

    await service.deleteAccount("ana", "ana@exemplo.com");

    const audit = db.rows("AuditLog");
    expect(audit.find((row) => row.id === "ana-login")?.userId).toBeNull();
    const deleted = audit.find((row) => row.action === "account.deleted");
    expect(deleted).toMatchObject({
      userId: null,
      metadata: { emailHash: hashForLogs("ana@exemplo.com") },
    });
    expect(JSON.stringify(deleted)).not.toContain("ana@exemplo.com");
  });

  it("refuses a confirmation that is not the account e-mail and deletes nothing", async () => {
    const { db, service, storage } = setup();
    const before = userDataMentioning(db, "ana");

    const attempt = service.deleteAccount("ana", "apagar");

    await expect(attempt).rejects.toBeInstanceOf(BadRequestException);
    await expect(attempt).rejects.toMatchObject({
      response: { code: DELETE_ACCOUNT_MISMATCH },
    });
    expect(userDataMentioning(db, "ana")).toEqual(before);
    expect(storage.deleteObject).not.toHaveBeenCalled();
  });

  it("hands the bucket and index cleanup to the queue instead of doing it in the request", async () => {
    const { service, cleanup, storage, searchIndex, ingestQueue } = setup();
    const queue = fakeQueue();
    Object.assign(cleanup, { queue });

    await service.deleteAccount("ana", "ana@exemplo.com");

    expect(storage.deleteObject).not.toHaveBeenCalled();
    expect(searchIndex.deleteByNotebookIds).not.toHaveBeenCalled();
    const task = queue.add.mock.calls[0]?.[1];
    expect(task?.storageKeys.sort()).toEqual([
      "sources/ana-nb-live/file.pdf",
      "sources/ana-nb-trashed/file.pdf",
    ]);
    expect(task?.notebookIds).toEqual(["ana-nb-live", "ana-nb-trashed"]);
    expect(queue.add.mock.calls[0]?.[2]).not.toHaveProperty("delay");
    expect(vi.mocked(ingestQueue.discardJobs).mock.calls[0]?.[0].sort()).toEqual([
      "ana-nb-live-link",
      "ana-nb-live-pdf",
      "ana-nb-trashed-link",
      "ana-nb-trashed-pdf",
    ]);
  });

  it("cleans up inline when there is no queue", async () => {
    const { service, deletedKeys, searchIndex } = setup();

    await service.deleteAccount("ana", "ana@exemplo.com");

    expect(deletedKeys.sort()).toEqual([
      "sources/ana-nb-live/file.pdf",
      "sources/ana-nb-trashed/file.pdf",
    ]);
    expect(searchIndex.deleteByNotebookIds).toHaveBeenCalledWith(["ana-nb-live", "ana-nb-trashed"]);
  });

  it("does not touch the bucket or the index when the transaction fails", async () => {
    const { db, prisma, service, storage, searchIndex } = setup();
    const userDelegate = (prisma as unknown as { user: { delete: () => Promise<unknown> } }).user;
    userDelegate.delete = async () => {
      throw new Error("deadlock");
    };

    await expect(service.deleteAccount("ana", "ana@exemplo.com")).rejects.toThrow("deadlock");

    expect(db.rows("User").map((row) => row.id)).toContain("ana");
    expect(db.rows("Session").map((row) => row.id)).toContain("ana-session");
    expect(storage.deleteObject).not.toHaveBeenCalled();
    expect(searchIndex.deleteByNotebookIds).not.toHaveBeenCalled();
  });

  it("does not hang the request when Redis never answers and cleans up inline instead", async () => {
    vi.useFakeTimers();
    try {
      const { service, cleanup, deletedKeys } = setup();
      const queue = fakeQueue();
      queue.add.mockReturnValue(new Promise(() => undefined));
      Object.assign(cleanup, { queue });

      const deletion = service.deleteAccount("ana", "ana@exemplo.com");
      await vi.advanceTimersByTimeAsync(5_000);

      await expect(deletion).resolves.toBeUndefined();
      expect(deletedKeys).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("cleans up inline when the queue rejects the job and still finishes the deletion", async () => {
    const { db, service, cleanup, deletedKeys } = setup();
    const queue = fakeQueue();
    queue.add.mockRejectedValue(new Error("redis down"));
    Object.assign(cleanup, { queue });

    await expect(service.deleteAccount("ana", "ana@exemplo.com")).resolves.toBeUndefined();

    expect(db.rows("User").map((row) => row.id)).toEqual(["bia"]);
    expect(deletedKeys).toHaveLength(2);
    expect(captureAccountCleanupFailure).not.toHaveBeenCalled();
  });

  it("sweeps the search index again later to catch an ingest job that was still running", async () => {
    const { service, cleanup } = setup();
    const queue = fakeQueue();
    Object.assign(cleanup, { queue });

    await service.deleteAccount("ana", "ana@exemplo.com");

    expect(queue.add).toHaveBeenCalledTimes(2);
    expect(queue.add.mock.calls[1]?.[1]).toEqual({
      storageKeys: [],
      notebookIds: ["ana-nb-live", "ana-nb-trashed"],
    });
    expect(queue.add.mock.calls[1]?.[2]).toMatchObject({ delay: expect.any(Number) });
  });

  it("reports to Sentry when the cleanup fails and no queue is available", async () => {
    const { service, searchIndex } = setup();
    searchIndex.deleteByNotebookIds.mockResolvedValue(false);

    await service.deleteAccount("ana", "ana@exemplo.com");

    expect(captureAccountCleanupFailure).toHaveBeenCalledWith(expect.any(Error), {
      stage: "queue_unavailable",
      storageKeys: 0,
      notebookIds: 2,
    });
  });

  it("does not wait for the ingest queue to discard jobs before answering", async () => {
    const { service, ingestQueue } = setup();
    ingestQueue.discardJobs.mockReturnValue(new Promise(() => undefined));

    await expect(service.deleteAccount("ana", "ana@exemplo.com")).resolves.toBeUndefined();
  });

  it("finishes the deletion even if discarding queued jobs fails", async () => {
    const { db, service, ingestQueue } = setup();
    ingestQueue.discardJobs.mockRejectedValue(new Error("redis down"));

    await service.deleteAccount("ana", "ana@exemplo.com");

    expect(db.rows("User").map((row) => row.id)).toEqual(["bia"]);
  });
});

describe("AccountCleanupQueue", () => {
  beforeEach(() => {
    vi.mocked(captureAccountCleanupFailure).mockClear();
  });

  it("skips the search index when Elasticsearch is not configured", async () => {
    const { cleanup, searchIndex } = setup();
    searchIndex.isConfigured.mockReturnValue(false);

    const left = await cleanup.run({ storageKeys: [], notebookIds: ["nb-1"] });

    expect(searchIndex.deleteByNotebookIds).not.toHaveBeenCalled();
    expect(left).toEqual({ storageKeys: [], notebookIds: [] });
  });

  it("keeps only the failed part on a retry and reports when attempts run out", async () => {
    const { cleanup, storage } = setup();
    storage.deleteObject.mockImplementation(async (key: string) => {
      if (key === "b") throw new Error("S3 timeout");
    });
    const job = {
      data: { storageKeys: ["a", "b"], notebookIds: [] } as AccountCleanupTask,
      opts: { attempts: 5 },
      attemptsMade: 0,
      updateData: vi.fn(async (data: AccountCleanupTask) => {
        job.data = data;
      }),
    };
    const internals = cleanup as unknown as {
      processJob: (job: unknown) => Promise<void>;
      handleJobFailure: (job: unknown, err: Error) => Promise<void>;
    };

    await expect(internals.processJob(job)).rejects.toThrow();
    expect(job.data).toEqual({ storageKeys: ["b"], notebookIds: [] });

    job.attemptsMade = 4;
    await internals.handleJobFailure(job, new Error("incomplete"));
    expect(captureAccountCleanupFailure).not.toHaveBeenCalled();

    job.attemptsMade = 5;
    await internals.handleJobFailure(job, new Error("incomplete"));
    expect(captureAccountCleanupFailure).toHaveBeenCalledWith(expect.any(Error), {
      stage: "retry_exhausted",
      storageKeys: 1,
      notebookIds: 0,
    });
  });
});

const APP_ORIGIN = "http://localhost:3000";

function sessionTokenFor(userId: string): string {
  return userId.padEnd(43, "_");
}

function sessionCookieFor(userId: string): string {
  return `${SESSION_COOKIE_NAME}=${sessionTokenFor(userId)}`;
}

async function createApp(options: {
  prisma: PrismaService;
  userIds: string[];
  accountService?: AccountService;
  securityEvents?: Pick<SecurityEventsService, "report">;
}): Promise<NestExpressApplication> {
  const authService = {
    findSessionUser: vi.fn(async (token: string) => {
      const userId = options.userIds.find((id) => sessionTokenFor(id) === token);
      return userId
        ? {
            sessionId: `${userId}-session`,
            user: { id: userId, email: `${userId}@margem.local`, name: null, avatarUrl: null },
          }
        : null;
    }),
  };

  @Module({
    imports: [PoliciesModule, ThrottlerModule.forRoot({ throttlers: createThrottlers() })],
    controllers: [AccountController],
    providers: [
      { provide: ALLOWED_ORIGIN, useValue: APP_ORIGIN },
      ...GLOBAL_GUARDS,
      {
        provide: SecurityEventsService,
        useValue: options.securityEvents ?? { report: vi.fn(async () => undefined) },
      },
      { provide: REDIS_CLIENT, useValue: new FakeRedis() },
      { provide: AuthService, useValue: authService },
      { provide: PrismaService, useValue: options.prisma },
      { provide: AccountService, useValue: options.accountService ?? {} },
      AccountExportService,
      ExportLimitGuard,
      AuditService,
    ],
  })
  class TestAccountModule implements NestModule {
    configure(consumer: MiddlewareConsumer) {
      consumer.apply(RequestContextMiddleware).forRoutes("*");
    }
  }

  const moduleRef = await Test.createTestingModule({ imports: [TestAccountModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  app.set("trust proxy", true);
  app.use(cookieParser());
  await app.init();
  return app;
}

describe("DELETE /me", () => {
  let app: NestExpressApplication;
  let db: FakeCascadeDb;

  beforeEach(async () => {
    const context = setup();
    db = context.db;
    app = await createApp({
      prisma: context.prisma,
      userIds: ["ana"],
      accountService: context.service,
    });
  });

  afterEach(async () => {
    await app.close();
  });

  const deleteAs = (cookie: string | null, body: object, origin = APP_ORIGIN) => {
    const req = request(app.getHttpServer()).delete("/me").set("Origin", origin);
    return (cookie ? req.set("Cookie", cookie) : req).send(body);
  };

  it("deletes the account and clears the session cookie", async () => {
    const res = await deleteAs(sessionCookieFor("ana"), { confirmation: "ana@exemplo.com" }).expect(
      200,
    );

    expect(res.body).toEqual({ ok: true });
    const cookies = res.headers["set-cookie"] as unknown as string[];
    expect(cookies.some((cookie) => cookie.startsWith(`${SESSION_COOKIE_NAME}=;`))).toBe(true);
    expect(db.rows("User").map((row) => row.id)).toEqual(["bia"]);
  });

  it("answers 400 confirmation_mismatch without deleting", async () => {
    const res = await deleteAs(sessionCookieFor("ana"), { confirmation: "bia@exemplo.com" }).expect(
      400,
    );

    expect(res.body.code).toBe(DELETE_ACCOUNT_MISMATCH);
    expect(db.rows("User").map((row) => row.id)).toEqual(["ana", "bia"]);
  });

  it("rejects a missing confirmation, a cross-site request and an anonymous one", async () => {
    await deleteAs(sessionCookieFor("ana"), {}).expect(400);
    await deleteAs(
      sessionCookieFor("ana"),
      { confirmation: "ana@exemplo.com" },
      "https://evil.example",
    ).expect(403);
    await deleteAs(null, { confirmation: "ana@exemplo.com" }).expect(401);

    expect(db.rows("User").map((row) => row.id)).toEqual(["ana", "bia"]);
  });
});

type Row = Record<string, unknown>;

const NOW = new Date("2026-12-09T12:00:00.000Z");
const EARLIER = new Date("2026-12-01T10:00:00.000Z");

function isPlainObject(value: unknown): value is Row {
  return typeof value === "object" && value !== null && !(value instanceof Date);
}

function matches(row: Row | null | undefined, where: Row): boolean {
  if (!row) return false;
  return Object.entries(where).every(([key, expected]) => {
    const actual = row[key];
    if (expected === null) return actual === null || actual === undefined;
    if (isPlainObject(expected)) return isPlainObject(actual) && matches(actual, expected);
    return actual === expected;
  });
}

function seed() {
  const users: Row[] = [
    {
      id: "user-a",
      email: "a@margem.local",
      name: "Ana",
      avatarUrl: "https://example.com/a.png",
      deletedAt: null,
      createdAt: EARLIER,
    },
    {
      id: "user-b",
      email: "b@margem.local",
      name: null,
      avatarUrl: null,
      deletedAt: null,
      createdAt: EARLIER,
    },
  ];
  const base = { deletedAt: null, createdAt: EARLIER, updatedAt: EARLIER };
  const nbA = { id: "nb-a", ownerId: "user-a", name: "Redes", color: "bic", ...base };
  const nbAGone = { ...nbA, id: "nb-a-gone", name: "Antigo", deletedAt: NOW };
  const nbB = { id: "nb-b", ownerId: "user-b", name: "Segredo de B", color: "ink", ...base };
  const notebooks = [nbA, nbAGone, nbB];

  const note = (id: string, notebook: Row, authorId: string, extra: Row = {}) => ({
    id,
    notebookId: notebook.id,
    notebook,
    authorId,
    title: `Título ${id}`,
    doc: { type: "doc", content: [] },
    materialOpenedAt: null,
    sourceId: null,
    ...base,
    ...extra,
  });
  const noteA = note("note-a", nbA, "user-a", {
    materialOpenedAt: EARLIER,
    sourceId: "src-a-file",
  });
  const noteAGone = note("note-a-gone", nbA, "user-a", { deletedAt: NOW });
  const noteInGoneNotebook = note("note-a-in-gone", nbAGone, "user-a");
  const noteB = note("note-b", nbB, "user-b");
  const notes = [noteA, noteAGone, noteInGoneNotebook, noteB];

  const source = (id: string, notebook: Row, extra: Row = {}) => ({
    id,
    notebookId: notebook.id,
    notebook,
    type: "text",
    title: `Fonte ${id}`,
    content: null,
    storageKey: null,
    sizeBytes: null,
    url: null,
    status: "ready",
    failureReason: null,
    chunks: [],
    ...base,
    ...extra,
  });
  const sources = [
    source("src-a-file", nbA, {
      type: "file",
      title: "Aula.pdf",
      storageKey: "sources/nb-a/secret-uuid.pdf",
      sizeBytes: 2048,
      chunks: [
        { ord: 0, page: 1, text: "Primeira página" },
        { ord: 1, page: 2, text: "Segunda página" },
      ],
    }),
    source("src-a-text", nbA, {
      content: "Texto colado",
      chunks: [{ ord: 0, page: null, text: "Texto colado" }],
    }),
    source("src-a-gone", nbA, { deletedAt: NOW }),
    source("src-b", nbB, { content: "Fonte de B" }),
  ];

  const anchor = (id: string, noteRow: Row, extra: Row = {}) => ({
    id,
    noteId: noteRow.id,
    note: noteRow,
    blockId: "b1",
    quote: `trecho ${id}`,
    prefix: "",
    suffix: "",
    status: "active",
    ...base,
    ...extra,
  });
  const anchors = [
    anchor("anc-a", noteA),
    anchor("anc-a-gone", noteA, { deletedAt: NOW }),
    anchor("anc-a-on-gone-note", noteAGone),
    anchor("anc-b", noteB),
  ];

  const clozes = [
    { id: "cz-a", noteId: "note-a", note: noteA, anchorId: "anc-a", active: true, ...base },
    {
      id: "cz-a-gone",
      noteId: "note-a",
      note: noteA,
      anchorId: "anc-a",
      active: true,
      ...base,
      deletedAt: NOW,
    },
    { id: "cz-b", noteId: "note-b", note: noteB, anchorId: "anc-b", active: true, ...base },
  ];

  const question = (id: string, noteRow: Row, extra: Row = {}) => ({
    id,
    noteId: noteRow.id,
    note: noteRow,
    anchorId: null,
    authorType: "self",
    authorId: noteRow.authorId,
    text: `Pergunta ${id}`,
    answer: `Resposta ${id}`,
    status: "approved",
    ...base,
    ...extra,
  });
  const questions = [
    question("q-a", noteA, { anchorId: "anc-a" }),
    question("q-a-gone", noteA, { deletedAt: NOW }),
    question("q-a-on-gone-note", noteAGone),
    question("q-b", noteB),
  ];

  const practiceItems = [
    {
      id: "p-a",
      notebookId: "nb-a",
      notebook: nbA,
      sourceId: "src-a-file",
      source: sources[0],
      sourceChunkId: null,
      kind: "quiz",
      prompt: "Quiz de A",
      answer: "Resposta de A",
      createdBy: "ai",
      status: "approved",
      ...base,
    },
    {
      id: "p-a-on-gone-source",
      notebookId: "nb-a",
      notebook: nbA,
      sourceId: "src-a-gone",
      source: sources[2],
      sourceChunkId: null,
      kind: "flashcard",
      prompt: "Fonte apagada",
      answer: "x",
      createdBy: "ai",
      status: "approved",
      ...base,
    },
    {
      id: "p-b",
      notebookId: "nb-b",
      notebook: nbB,
      sourceId: "src-b",
      source: sources[3],
      sourceChunkId: null,
      kind: "quiz",
      prompt: "Quiz de B",
      answer: "Resposta de B",
      createdBy: "self",
      status: "approved",
      ...base,
    },
  ];

  const reviewItem = (id: string, userId: string, refId: string, extra: Row = {}) => ({
    id,
    userId,
    kind: "question",
    refId,
    due: NOW,
    stability: 2.5,
    difficulty: 5,
    scheduledDays: 3,
    learningSteps: 0,
    reps: 2,
    lapses: 1,
    state: 2,
    lastReview: EARLIER,
    archivedAt: null,
    logs: [
      { id: `${id}-log`, rating: "hard", reviewedAt: EARLIER, previousState: { secret: true } },
    ],
    ...base,
    ...extra,
  });
  const reviewItems = [
    reviewItem("r-a", "user-a", "q-a"),
    reviewItem("r-a-cloze", "user-a", "cz-a", { kind: "cloze" }),
    reviewItem("r-a-practice", "user-a", "p-a", { kind: "practice" }),
    reviewItem("r-a-gone", "user-a", "q-a-gone", { deletedAt: NOW }),
    reviewItem("r-a-archived", "user-a", "q-a-gone", { archivedAt: NOW }),
    reviewItem("r-a-on-gone-note", "user-a", "q-a-on-gone-note"),
    reviewItem("r-a-on-gone-source", "user-a", "p-a-on-gone-source", { kind: "practice" }),
    reviewItem("r-a-gone-cloze", "user-a", "cz-a-gone", { kind: "cloze" }),
    reviewItem("r-a-link", "user-a", "note-a", { kind: "link" }),
    reviewItem("r-a-other-kind-id", "user-a", "p-a", { kind: "question" }),
    reviewItem("r-b", "user-b", "q-b"),
  ];

  const aiSettings = [
    {
      id: "ais-a",
      userId: "user-a",
      enabled: false,
      promptTarget: "claude",
      features: { gradeAnswers: false },
    },
  ];
  const aiCredentials = [
    {
      id: "cred-a",
      userId: "user-a",
      provider: "groq",
      encryptedKey: "v1.iv.tag.cipher-of-user-a",
      keyLast4: "AAAA",
      createdAt: EARLIER,
      updatedAt: EARLIER,
    },
    {
      id: "cred-b",
      userId: "user-b",
      provider: "openrouter",
      encryptedKey: "v1.iv.tag.cipher-of-user-b",
      keyLast4: "BBBB",
      createdAt: EARLIER,
      updatedAt: EARLIER,
    },
  ];
  const aiUsages = [
    { userId: "user-a", feature: "grade-answer", provider: "groq", tokensIn: 10, tokensOut: 4 },
    { userId: "user-a", feature: "grade-answer", provider: "groq", tokensIn: 6, tokensOut: 2 },
    { userId: "user-a", feature: "memory-gaps", provider: "local", tokensIn: 1, tokensOut: 1 },
    { userId: "user-b", feature: "ask-notebook", provider: "groq", tokensIn: 99, tokensOut: 99 },
  ];

  return {
    users,
    notebooks,
    notes,
    sources,
    anchors,
    clozes,
    questions,
    practiceItems,
    reviewItems,
    aiSettings,
    aiCredentials,
    aiUsages,
  };
}

function makeFakePrisma(db: ReturnType<typeof seed>) {
  const table = (rows: Row[]) => ({
    findMany: vi.fn(async ({ where }: { where: Row }) => rows.filter((row) => matches(row, where))),
    findUnique: vi.fn(
      async ({ where }: { where: Row }) => rows.find((row) => matches(row, where)) ?? null,
    ),
  });
  const auditLogs: Row[] = [];
  return {
    auditLogs,
    prisma: {
      user: table(db.users),
      notebook: table(db.notebooks),
      note: table(db.notes),
      source: table(db.sources),
      anchor: table(db.anchors),
      cloze: table(db.clozes),
      question: table(db.questions),
      practiceItem: table(db.practiceItems),
      reviewItem: table(db.reviewItems),
      aiSettings: table(db.aiSettings),
      aiCredential: table(db.aiCredentials),
      aiUsage: {
        groupBy: vi.fn(async ({ where }: { where: Row }) => {
          const groups = new Map<string, Row & { _count: { _all: number }; _sum: Row }>();
          for (const row of db.aiUsages.filter((usage) => matches(usage, where))) {
            const key = `${row.feature}:${row.provider}`;
            const group = groups.get(key) ?? {
              feature: row.feature,
              provider: row.provider,
              _count: { _all: 0 },
              _sum: { tokensIn: 0, tokensOut: 0 },
            };
            group._count._all += 1;
            group._sum.tokensIn = (group._sum.tokensIn as number) + row.tokensIn;
            group._sum.tokensOut = (group._sum.tokensOut as number) + row.tokensOut;
            groups.set(key, group);
          }
          return [...groups.values()];
        }),
      },
      auditLog: {
        create: vi.fn(async ({ data }: { data: Row }) => {
          auditLogs.push(data);
          return data;
        }),
      },
      session: { findMany: vi.fn() },
    },
  };
}

describe("GET /me/export", () => {
  let app: NestExpressApplication;
  let fake: ReturnType<typeof makeFakePrisma>;
  const securityEvents = { report: vi.fn(async () => undefined) };

  beforeEach(async () => {
    securityEvents.report.mockClear();
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    fake = makeFakePrisma(seed());
    app = await createApp({
      prisma: fake.prisma as unknown as PrismaService,
      userIds: ["user-a", "user-b", "user-ghost"],
      securityEvents,
    });
  });

  afterEach(async () => {
    await app.close();
    vi.useRealTimers();
  });

  const exportAs = (userId: string, ip = "203.0.113.10") =>
    request(app.getHttpServer())
      .get("/me/export")
      .set("Cookie", sessionCookieFor(userId))
      .set("x-forwarded-for", ip);

  it("requires a session", async () => {
    await request(app.getHttpServer()).get("/me/export").expect(401);
    expect(fake.auditLogs).toEqual([]);
  });

  it("downloads a dated JSON attachment that matches the shared schema", async () => {
    const res = await exportAs("user-a").expect(200);

    expect(res.headers["content-type"]).toMatch(/^application\/json/);
    expect(res.headers["content-disposition"]).toBe(
      'attachment; filename="margem-export-2026-12-09.json"',
    );
    expect(res.headers["cache-control"]).toBe("no-store");
    const data = dataExportSchema.parse(JSON.parse(res.text));
    expect(data.version).toBe(1);
    expect(data.exportedAt).toBe(NOW.toISOString());
  });

  it("exports the person's own content without soft-deleted items", async () => {
    const data = dataExportSchema.parse(JSON.parse((await exportAs("user-a").expect(200)).text));

    expect(data.profile).toEqual({
      name: "Ana",
      email: "a@margem.local",
      avatarUrl: "https://example.com/a.png",
      createdAt: EARLIER.toISOString(),
    });
    expect(data.notebooks.map((item) => item.id)).toEqual(["nb-a"]);
    expect(data.notes.map((item) => item.id)).toEqual(["note-a"]);
    expect(data.notes[0]).toMatchObject({
      sourceId: "src-a-file",
      materialOpenedAt: EARLIER.toISOString(),
      doc: { type: "doc", content: [] },
    });
    expect(data.sources.map((item) => item.id)).toEqual(["src-a-file", "src-a-text"]);
    expect(data.anchors.map((item) => item.id)).toEqual(["anc-a"]);
    expect(data.clozes.map((item) => item.id)).toEqual(["cz-a"]);
    expect(data.questions.map((item) => item.id)).toEqual(["q-a"]);
    expect(data.practiceItems.map((item) => item.id)).toEqual(["p-a"]);
    expect(data.reviewItems.map((item) => item.id)).toEqual(["r-a", "r-a-cloze", "r-a-practice"]);
    expect(data.reviewItems[0]!.history).toEqual([
      { rating: "hard", reviewedAt: EARLIER.toISOString() },
    ]);
  });

  it("describes uploaded files by name, size and type and keeps the extracted text", async () => {
    const data = dataExportSchema.parse(JSON.parse((await exportAs("user-a").expect(200)).text));

    const file = data.sources.find((item) => item.id === "src-a-file")!;
    expect(file.file).toEqual({ name: "Aula.pdf", sizeBytes: 2048, mimeType: "application/pdf" });
    expect(file.extractedText).toEqual([
      { page: 1, text: "Primeira página" },
      { page: 2, text: "Segunda página" },
    ]);
    const text = data.sources.find((item) => item.id === "src-a-text")!;
    expect(text.file).toBeNull();
    expect(text.content).toBe("Texto colado");
  });

  it("exports AI settings and usage counts without the key", async () => {
    const res = await exportAs("user-a").expect(200);
    const data = dataExportSchema.parse(JSON.parse(res.text));

    expect(data.ai).toEqual({
      enabled: false,
      promptTarget: "claude",
      features: {
        suggestClozesQuestions: true,
        gradeAnswers: false,
        explainAfterError: true,
        askNotebook: true,
      },
      credentials: [{ provider: "groq", keyLast4: "AAAA", createdAt: EARLIER.toISOString() }],
      usage: [
        { feature: "grade-answer", provider: "groq", calls: 2, tokensIn: 16, tokensOut: 6 },
        { feature: "memory-gaps", provider: "local", calls: 1, tokensIn: 1, tokensOut: 1 },
      ],
    });
    expect(res.text).not.toContain("cipher-of-user-a");
    expect(res.text).not.toContain("encryptedKey");
    expect(res.text).not.toContain("storageKey");
    expect(res.text).not.toContain("secret-uuid");
    expect(res.text).not.toContain("previousState");
    expect(fake.prisma.session.findMany).not.toHaveBeenCalled();
  });

  it("uses default AI settings when the person never opened them", async () => {
    const data = dataExportSchema.parse(JSON.parse((await exportAs("user-b").expect(200)).text));

    expect(data.ai.enabled).toBe(true);
    expect(data.ai.promptTarget).toBe("chatgpt");
    expect(data.ai.credentials).toEqual([
      { provider: "openrouter", keyLast4: "BBBB", createdAt: EARLIER.toISOString() },
    ]);
  });

  it("never includes another person's data", async () => {
    const res = await exportAs("user-b").expect(200);
    const data = dataExportSchema.parse(JSON.parse(res.text));

    expect(data.profile.email).toBe("b@margem.local");
    expect(data.notebooks.map((item) => item.id)).toEqual(["nb-b"]);
    expect(data.notes.map((item) => item.id)).toEqual(["note-b"]);
    expect(data.sources.map((item) => item.id)).toEqual(["src-b"]);
    expect(data.anchors.map((item) => item.id)).toEqual(["anc-b"]);
    expect(data.clozes.map((item) => item.id)).toEqual(["cz-b"]);
    expect(data.questions.map((item) => item.id)).toEqual(["q-b"]);
    expect(data.practiceItems.map((item) => item.id)).toEqual(["p-b"]);
    expect(data.reviewItems.map((item) => item.id)).toEqual(["r-b"]);
    expect(data.ai.usage).toEqual([
      { feature: "ask-notebook", provider: "groq", calls: 1, tokensIn: 99, tokensOut: 99 },
    ]);
    for (const leaked of ["user-a", "a@margem.local", "Redes", "nb-a", "AAAA", "Quiz de A"]) {
      expect(res.text).not.toContain(leaked);
    }
  });

  it("answers 404 when the account no longer exists", async () => {
    await exportAs("user-ghost").expect(404);
    expect(fake.auditLogs).toEqual([]);
  });

  it("records account.exported in the audit log", async () => {
    await exportAs("user-a").expect(200);

    expect(fake.auditLogs).toEqual([
      expect.objectContaining({ userId: "user-a", action: "account.exported" }),
    ]);
  });

  it("limits each person to 5 exports per hour", async () => {
    for (let i = 0; i < 5; i++) await exportAs("user-a").expect(200);
    await exportAs("user-a").expect(429);
    expect(fake.auditLogs).toHaveLength(5);
    expect(securityEvents.report).toHaveBeenCalledWith(
      "rate_limited",
      expect.objectContaining({ route: "AccountController.export", throttler: "account-export" }),
      "rate_limited.account-export",
    );
  });

  it("does not share the limit between two people on the same IP", async () => {
    for (let i = 0; i < 5; i++) await exportAs("user-a", "198.51.100.7").expect(200);
    await exportAs("user-a", "198.51.100.7").expect(429);
    await exportAs("user-b", "198.51.100.7").expect(200);
  });

  it("shares the limit for the same person across IPs", async () => {
    for (let i = 0; i < 5; i++) await exportAs("user-a", `198.51.100.${i + 1}`).expect(200);
    await exportAs("user-a", "192.0.2.99").expect(429);
  });

  it("lets the person export again after the hour", async () => {
    for (let i = 0; i < 5; i++) await exportAs("user-a").expect(200);
    await exportAs("user-a").expect(429);
    vi.setSystemTime(new Date(NOW.getTime() + 60 * 60 * 1000 + 1));
    await exportAs("user-a").expect(200);
  });
});
