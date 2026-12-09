import {
  BadRequestException,
  type MiddlewareConsumer,
  Module,
  type NestModule,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { ThrottlerModule } from "@nestjs/throttler";
import cookieParser from "cookie-parser";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE_ACCOUNT_MISMATCH } from "@margem/shared";
import { AuthService } from "../auth/auth.service";
import { REDIS_CLIENT } from "../health/redis.health";
import { captureAccountCleanupFailure } from "../observability/sentry";
import { SecurityEventsService } from "../observability/security-events.service";
import { PoliciesModule } from "../policies/policies.module";
import { PrismaService } from "../prisma/prisma.service";
import { hashEmailForLogs } from "../security/client-fingerprint";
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
import { AccountService } from "./account.service";

vi.mock("../observability/sentry", () => ({ captureAccountCleanupFailure: vi.fn() }));

const APP_ORIGIN = "http://localhost:3000";
const SESSION_TOKEN = "a".repeat(43);

function seedUser(db: FakeCascadeDb, id: string, email: string): void {
  db.insert("User", { id, email });
  db.insert("Session", { id: `${id}-session`, userId: id, tokenHash: `${id}-hash` });
  db.insert("AuthAccount", { id: `${id}-google`, userId: id, provider: "google" });
  db.insert("AiSettings", { id: `${id}-ai`, userId: id });
  db.insert("AiCredential", { id: `${id}-groq`, userId: id, provider: "groq" });
  db.insert("AiUsage", { id: `${id}-usage`, userId: id });
  db.insert("MagicLinkToken", { id: `${id}-link`, email, tokenHash: `${id}-link-hash` });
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
      metadata: { emailHash: hashEmailForLogs("ana@exemplo.com") },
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
    expect(db.rows("MagicLinkToken").map((row) => row.id)).toContain("ana-link");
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

describe("DELETE /me", () => {
  async function createApp() {
    const { service, db } = setup();
    const authService = {
      findSessionUser: vi.fn(async (token: string) =>
        token === SESSION_TOKEN
          ? {
              sessionId: "ana-session",
              user: { id: "ana", email: "ana@exemplo.com", name: null, avatarUrl: null },
            }
          : null,
      ),
    };

    @Module({
      imports: [PoliciesModule, ThrottlerModule.forRoot({ throttlers: createThrottlers() })],
      controllers: [AccountController],
      providers: [
        { provide: ALLOWED_ORIGIN, useValue: APP_ORIGIN },
        ...GLOBAL_GUARDS,
        SecurityEventsService,
        { provide: REDIS_CLIENT, useValue: new FakeRedis() },
        { provide: AuthService, useValue: authService },
        { provide: AccountService, useValue: service },
      ],
    })
    class TestAccountModule implements NestModule {
      configure(consumer: MiddlewareConsumer) {
        consumer.apply(RequestContextMiddleware).forRoutes("*");
      }
    }

    const moduleRef = await Test.createTestingModule({ imports: [TestAccountModule] }).compile();
    const app = moduleRef.createNestApplication();
    app.use(cookieParser());
    await app.init();
    return { app, db };
  }

  it("deletes the account and clears the session cookie", async () => {
    const { app, db } = await createApp();

    const res = await request(app.getHttpServer())
      .delete("/me")
      .set("Origin", APP_ORIGIN)
      .set("Cookie", `margem_session=${SESSION_TOKEN}`)
      .send({ confirmation: "ana@exemplo.com" })
      .expect(200);

    expect(res.body).toEqual({ ok: true });
    const cookies = res.headers["set-cookie"] as unknown as string[];
    expect(cookies.some((cookie) => cookie.startsWith("margem_session=;"))).toBe(true);
    expect(db.rows("User").map((row) => row.id)).toEqual(["bia"]);
  });

  it("answers 400 confirmation_mismatch without deleting", async () => {
    const { app, db } = await createApp();

    const res = await request(app.getHttpServer())
      .delete("/me")
      .set("Origin", APP_ORIGIN)
      .set("Cookie", `margem_session=${SESSION_TOKEN}`)
      .send({ confirmation: "bia@exemplo.com" })
      .expect(400);

    expect(res.body.code).toBe(DELETE_ACCOUNT_MISMATCH);
    expect(db.rows("User").map((row) => row.id)).toEqual(["ana", "bia"]);
  });

  it("rejects a missing confirmation, a cross-site request and an anonymous one", async () => {
    const { app, db } = await createApp();
    const server = app.getHttpServer();

    await request(server)
      .delete("/me")
      .set("Origin", APP_ORIGIN)
      .set("Cookie", `margem_session=${SESSION_TOKEN}`)
      .send({})
      .expect(400);
    await request(server)
      .delete("/me")
      .set("Origin", "https://evil.example")
      .set("Cookie", `margem_session=${SESSION_TOKEN}`)
      .send({ confirmation: "ana@exemplo.com" })
      .expect(403);
    await request(server)
      .delete("/me")
      .set("Origin", APP_ORIGIN)
      .send({ confirmation: "ana@exemplo.com" })
      .expect(401);

    expect(db.rows("User").map((row) => row.id)).toEqual(["ana", "bia"]);
  });
});
