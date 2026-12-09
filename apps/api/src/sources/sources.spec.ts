import {
  BadRequestException,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { MAX_READ_CHUNKS } from "@margem/shared";
import { PolicyService } from "../policies/policy.service";
import type { PrismaService } from "../prisma/prisma.service";
import { chunkText } from "./chunk-text";
import { isPdfBuffer } from "./pdf-validation";
import { SourceIngestQueue } from "./source-ingest.queue";
import { SourcesService } from "./sources.service";
import type { StorageService } from "./storage.service";
import { captureIngestFailure } from "../observability/sentry";

vi.mock("../observability/sentry", () => ({ captureIngestFailure: vi.fn() }));

describe("chunkText", () => {
  it("returns empty array for blank text and single chunk for short text", () => {
    expect(chunkText("   \n\n  ")).toEqual([]);
    expect(chunkText("Resumo curto sobre redes.")).toEqual(["Resumo curto sobre redes."]);
  });

  it("splits long text by paragraphs without exceeding maxChars", () => {
    const p1 = "A".repeat(700);
    const p2 = "B".repeat(700);
    const chunks = chunkText(`${p1}\n\n${p2}`, 1000, 100);
    expect(chunks).toEqual([p1, p2]);
  });

  it("splits oversized single paragraph with overlap", () => {
    const longPara = "X".repeat(250);
    const chunks = chunkText(longPara, 100, 20);
    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.every((c) => c.length <= 100)).toBe(true);
  });
});

describe("isPdfBuffer", () => {
  it("accepts %PDF- header and rejects arbitrary bytes", () => {
    expect(isPdfBuffer(Buffer.from("%PDF-1.7\n..."))).toBe(true);
    expect(isPdfBuffer(Buffer.from("<html>not a pdf</html>"))).toBe(false);
    expect(isPdfBuffer(Buffer.from("PDF"))).toBe(false);
  });
});

describe("SourceIngestQueue", () => {
  it("processes a queued text source into SourceChunks and marks it ready", async () => {
    const createdChunks: Array<{ sourceId: string; ord: number; text: string }> = [];
    const updates: Array<{ status?: string }> = [];

    const prisma = {
      source: {
        findUnique: vi.fn(async () => ({
          id: "src-1",
          type: "text",
          content: "Primeiro parágrafo.\n\nSegundo parágrafo.",
          deletedAt: null,
        })),
        update: vi.fn(async ({ data }: { data: { status?: string } }) => {
          updates.push(data);
          return {};
        }),
      },
      sourceChunk: {
        deleteMany: vi.fn(async () => ({ count: 0 })),
        createMany: vi.fn(
          async ({ data }: { data: Array<{ sourceId: string; ord: number; text: string }> }) => {
            createdChunks.push(...data);
            return { count: data.length };
          },
        ),
      },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma)),
    } as unknown as PrismaService;

    const storage = {} as StorageService;
    const queue = new SourceIngestQueue(prisma, storage);
    await queue.processJob("src-1");

    expect(updates.map((u) => u.status)).toEqual(["processing", "ready"]);
    expect(createdChunks).toHaveLength(1);
    expect(createdChunks[0]?.ord).toBe(0);
  });

  it("reports a source that exhausted its attempts to Sentry before moving it to the DLQ", async () => {
    const prisma = {
      source: { updateMany: vi.fn(async () => ({ count: 1 })) },
    } as unknown as PrismaService;
    const queue = new SourceIngestQueue(prisma, {} as StorageService);
    const error = new Error("PDF parsing failed: bad xref table");
    const job = { data: { sourceId: "src-9" }, opts: { attempts: 3 }, attemptsMade: 3 };

    await (
      queue as unknown as { handleJobFailure: (job: unknown, err: Error) => Promise<void> }
    ).handleJobFailure(job, error);

    expect(captureIngestFailure).toHaveBeenCalledWith(error, {
      queue: "source-ingest",
      sourceId: "src-9",
      reason: "pdf_error",
    });
  });

  it("discards pending ingest jobs and dead letters of the given sources", async () => {
    const queue = new SourceIngestQueue({} as PrismaService, {} as StorageService);
    const removeOwnDeadLetter = vi.fn(async () => undefined);
    const removeOtherDeadLetter = vi.fn(async () => undefined);
    const main = { remove: vi.fn(async () => 1) };
    const dlq = {
      getJobs: vi.fn(async () => [
        { data: { sourceId: "src-1" }, remove: removeOwnDeadLetter },
        { data: { sourceId: "src-other" }, remove: removeOtherDeadLetter },
      ]),
    };
    Object.assign(queue, { queue: main, dlq });

    await queue.discardJobs(["src-1", "src-2"]);

    expect(main.remove.mock.calls).toEqual([["src-1"], ["src-2"]]);
    expect(removeOwnDeadLetter).toHaveBeenCalled();
    expect(removeOtherDeadLetter).not.toHaveBeenCalled();
  });

  it("does not report a failure caused by the person's own content or link", async () => {
    vi.mocked(captureIngestFailure).mockClear();
    const prisma = {
      source: { updateMany: vi.fn(async () => ({ count: 1 })) },
    } as unknown as PrismaService;
    const queue = new SourceIngestQueue(prisma, {} as StorageService);
    const job = { data: { sourceId: "src-9" }, opts: { attempts: 3 }, attemptsMade: 3 };

    await (
      queue as unknown as { handleJobFailure: (job: unknown, err: Error) => Promise<void> }
    ).handleJobFailure(job, new Error("Source has no extractable text"));

    expect(captureIngestFailure).not.toHaveBeenCalled();
  });

  it("does not report a failure that will still be retried", async () => {
    vi.mocked(captureIngestFailure).mockClear();
    const queue = new SourceIngestQueue({} as PrismaService, {} as StorageService);
    const job = { data: { sourceId: "src-9" }, opts: { attempts: 3 }, attemptsMade: 1 };

    await (
      queue as unknown as { handleJobFailure: (job: unknown, err: Error) => Promise<void> }
    ).handleJobFailure(job, new Error("timeout"));

    expect(captureIngestFailure).not.toHaveBeenCalled();
  });

  it("stops the worker early and closes the queues only after the HTTP server", async () => {
    const queue = new SourceIngestQueue({} as PrismaService, {} as StorageService);
    const closed: string[] = [];
    const closer = (name: string) => ({
      close: vi.fn(async () => {
        closed.push(name);
      }),
    });
    Object.assign(queue, {
      worker: closer("worker"),
      queue: closer("queue"),
      dlq: closer("dlq"),
    });

    await queue.onModuleDestroy();
    expect(closed).toEqual(["worker"]);
    await queue.onApplicationShutdown();
    expect(closed).toEqual(["worker", "queue", "dlq"]);
  });
});

describe("SourcesService", () => {
  it("returns 404 when another user accesses or creates a source in someone else's notebook", async () => {
    const prisma = {
      notebook: {
        findUnique: vi.fn(async () => ({ id: "nb-1", ownerId: "user-1", deletedAt: null })),
      },
      source: {
        findUnique: vi.fn(async () => ({
          id: "src-1",
          notebookId: "nb-1",
          deletedAt: null,
          notebook: { ownerId: "user-1", deletedAt: null },
        })),
      },
    } as unknown as PrismaService;

    const queue = { enqueue: vi.fn() } as unknown as SourceIngestQueue;
    const storage = {} as StorageService;
    const service = new SourcesService(prisma, new PolicyService(), queue, storage);

    await expect(
      service.createText("user-2", { notebookId: "nb-1", title: "Aula", content: "Texto" }),
    ).rejects.toThrow(NotFoundException);
    await expect(service.getById("user-2", "src-1")).rejects.toThrow(NotFoundException);
    await expect(service.getSignedFileUrl("user-2", "src-1")).rejects.toThrow(NotFoundException);
    await expect(service.remove("user-2", "src-1")).rejects.toThrow(NotFoundException);
    await expect(service.listChunks("user-2", "src-1")).rejects.toThrow(NotFoundException);
  });

  it("lists the source's chunks in order and flags when the list was cut", async () => {
    const now = new Date();
    const many = Array.from({ length: MAX_READ_CHUNKS + 1 }, (_, ord) => ({
      id: `c${ord}`,
      ord,
      page: 1,
      text: `Trecho ${ord}`,
    }));
    const findMany = vi.fn(async (args: { take: number }) => many.slice(0, args.take));
    const prisma = {
      source: {
        findUnique: vi.fn(async () => ({
          id: "src-1",
          notebookId: "nb-1",
          type: "text",
          title: "Aula",
          content: null,
          status: "ready",
          deletedAt: null,
          createdAt: now,
          updatedAt: now,
          notebook: { ownerId: "user-1", deletedAt: null },
        })),
      },
      sourceChunk: { findMany },
    } as unknown as PrismaService;
    const service = new SourcesService(
      prisma,
      new PolicyService(),
      { enqueue: vi.fn() } as unknown as SourceIngestQueue,
      {} as StorageService,
    );

    const result = await service.listChunks("user-1", "src-1");
    expect(result.truncated).toBe(true);
    expect(result.chunks).toHaveLength(MAX_READ_CHUNKS);
    expect(result.chunks[0]).toEqual({ id: "c0", ord: 0, page: 1, text: "Trecho 0" });
    expect(findMany.mock.calls[0]![0]).toMatchObject({
      where: { sourceId: "src-1" },
      orderBy: { ord: "asc" },
    });
  });

  it("uploads a valid PDF with generated storageKey, enqueues ingestion and rejects non-PDF", async () => {
    const putObject = vi.fn(async () => undefined);
    const enqueue = vi.fn(async () => undefined);
    const now = new Date();

    const prisma = {
      notebook: {
        findUnique: vi.fn(async () => ({ id: "nb-1", ownerId: "user-1", deletedAt: null })),
      },
      source: {
        count: vi.fn(async () => 0),
        aggregate: vi.fn(async () => ({ _sum: { sizeBytes: null } })),
        create: vi.fn(
          async ({
            data,
          }: {
            data: {
              notebookId: string;
              type: string;
              title: string;
              storageKey: string;
              sizeBytes: number;
              status: string;
            };
          }) => ({
            id: "src-pdf-1",
            ...data,
            content: null,
            url: null,
            failureReason: null,
            deletedAt: null,
            createdAt: now,
            updatedAt: now,
          }),
        ),
      },
      auditLog: {
        create: vi.fn(async () => ({})),
      },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma)),
    } as unknown as PrismaService;

    const service = new SourcesService(
      prisma,
      new PolicyService(),
      { enqueue } as unknown as SourceIngestQueue,
      { putObject } as unknown as StorageService,
    );

    await expect(
      service.createFile("user-1", {
        notebookId: "nb-1",
        title: "falso.pdf",
        buffer: Buffer.from("not a pdf"),
      }),
    ).rejects.toThrow(BadRequestException);

    const created = await service.createFile("user-1", {
      notebookId: "nb-1",
      title: "../../malicioso.pdf",
      buffer: Buffer.from("%PDF-1.7\ncontent"),
    });

    expect(created.status).toBe("queued");
    expect(putObject).toHaveBeenCalledTimes(1);
    const [key] = putObject.mock.calls[0] as unknown as [string];
    expect(key).toMatch(/^sources\/nb-1\/[0-9a-f-]+\.pdf$/);
    expect(enqueue).toHaveBeenCalledWith("src-pdf-1");
    expect(prisma.source.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ sizeBytes: 16 }) }),
    );
  });

  function pdfUploadFixture(options: { usedBytes: number; createFails?: boolean }) {
    const putObject = vi.fn(async () => undefined);
    const deleteObject = vi.fn(async () => undefined);
    const enqueue = vi.fn(async () => undefined);
    const prisma = {
      notebook: {
        findUnique: vi.fn(async () => ({ id: "nb-1", ownerId: "user-1", deletedAt: null })),
      },
      source: {
        count: vi.fn(async () => 0),
        aggregate: vi.fn(async () => ({ _sum: { sizeBytes: options.usedBytes } })),
      },
      $transaction: vi.fn(async () => {
        if (options.createFails) throw new Error("db down");
        return { id: "src-1" };
      }),
    } as unknown as PrismaService;
    const service = new SourcesService(
      prisma,
      new PolicyService(),
      { enqueue } as unknown as SourceIngestQueue,
      { putObject, deleteObject } as unknown as StorageService,
    );
    return { service, prisma, putObject, deleteObject };
  }

  it("refuses with 422 storage quota when the upload would pass the per-user MB cap", async () => {
    vi.stubEnv("MAX_SOURCE_STORAGE_MB_PER_USER", "1");
    try {
      const pdf = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(200 * 1024)]);
      const { service, prisma, putObject } = pdfUploadFixture({ usedBytes: 900 * 1024 });

      const failure = await service
        .createFile("user-1", { notebookId: "nb-1", title: "a.pdf", buffer: pdf })
        .catch((error: unknown) => error);

      expect(failure).toBeInstanceOf(UnprocessableEntityException);
      expect((failure as UnprocessableEntityException).getResponse()).toMatchObject({
        code: "quota_exceeded",
        resource: "storage",
        limit: 1,
      });
      expect(putObject).not.toHaveBeenCalled();
      // The sum is scoped to the uploader's notebooks, soft-deleted files included.
      expect(prisma.source.aggregate).toHaveBeenCalledWith({
        where: { type: "file", notebook: { ownerId: "user-1" } },
        _sum: { sizeBytes: true },
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("removes the uploaded object when the database insert fails", async () => {
    const { service, putObject, deleteObject } = pdfUploadFixture({
      usedBytes: 0,
      createFails: true,
    });

    await expect(
      service.createFile("user-1", {
        notebookId: "nb-1",
        title: "a.pdf",
        buffer: Buffer.from("%PDF-1.7\ncontent"),
      }),
    ).rejects.toThrow("db down");

    const [key] = putObject.mock.calls[0] as unknown as [string];
    expect(deleteObject).toHaveBeenCalledWith(key);
  });

  it("blocks private/metadata URLs and queues valid public links", async () => {
    const enqueue = vi.fn(async () => undefined);
    const now = new Date();

    const prisma = {
      notebook: {
        findUnique: vi.fn(async () => ({ id: "nb-1", ownerId: "user-1", deletedAt: null })),
      },
      source: {
        count: vi.fn(async () => 0),
        create: vi.fn(
          async ({
            data,
          }: {
            data: { notebookId: string; type: string; title: string; url: string; status: string };
          }) => ({
            id: "src-link-1",
            ...data,
            content: null,
            storageKey: null,
            failureReason: null,
            deletedAt: null,
            createdAt: now,
            updatedAt: now,
          }),
        ),
      },
      auditLog: {
        create: vi.fn(async () => ({})),
      },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma)),
    } as unknown as PrismaService;

    const service = new SourcesService(prisma, new PolicyService(), {
      enqueue,
    } as unknown as SourceIngestQueue);

    await expect(
      service.createLink("user-1", {
        notebookId: "nb-1",
        url: "http://169.254.169.254/latest/meta-data",
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createLink("user-1", {
        notebookId: "nb-1",
        url: "http://127.0.0.1:3001/health",
      }),
    ).rejects.toThrow(BadRequestException);

    const created = await service.createLink("user-1", {
      notebookId: "nb-1",
      url: "https://93.184.216.34/artigo",
    });

    expect(created.status).toBe("queued");
    expect(created.url).toBe("https://93.184.216.34/artigo");
    expect(enqueue).toHaveBeenCalledWith("src-link-1");
  });
});
