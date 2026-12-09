import {
  Injectable,
  Logger,
  type OnApplicationShutdown,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from "@nestjs/common";
import { type Job, Queue, Worker } from "bullmq";
import { loadEnv } from "../config/env";
import { PrismaService } from "../prisma/prisma.service";
import { chunkText } from "./chunk-text";
import { extractPdfPages, type PdfPageText } from "./pdf-text-extractor";
import { extractTextFromHtml, fetchSafeUrl } from "./ssrf-guard";
import { StorageService } from "./storage.service";
import { EmbeddingsService } from "../search/embeddings.service";
import { SearchIndexService } from "../search/search-index.service";
import { BullMQOtel } from "bullmq-otel";
import type { Source } from "@prisma/client";
import {
  ingestFailureReason,
  isUserCausedIngestFailure,
  margemMetrics,
  observeQueueJobs,
} from "../observability/metrics";
import { withSpan } from "../observability/tracing";
import { captureIngestFailure } from "../observability/sentry";

export const SOURCE_INGEST_QUEUE = "source-ingest";
export const SOURCE_INGEST_DLQ = "source-ingest-dlq";
const OBSERVED_JOB_STATES = ["waiting", "active", "delayed", "failed"] as const;

export interface SourceIngestJobData {
  sourceId: string;
}

@Injectable()
export class SourceIngestQueue implements OnModuleInit, OnModuleDestroy, OnApplicationShutdown {
  private readonly logger = new Logger(SourceIngestQueue.name);
  private queue: Queue<SourceIngestJobData> | null = null;
  private dlq: Queue<SourceIngestJobData & { reason: string; failedAt: string }> | null = null;
  private worker: Worker<SourceIngestJobData> | null = null;
  private stopObservingJobs: (() => void) | null = null;

  /** Swappable in tests; production parses in a worker_thread (pdf-text-extractor.ts). */
  extractPages: (buffer: Buffer) => Promise<PdfPageText[]> = extractPdfPages;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    @Optional() private readonly embeddings?: EmbeddingsService,
    @Optional() private readonly searchIndex?: SearchIndexService,
  ) {}

  onModuleInit() {
    const env = loadEnv();
    if (env.NODE_ENV === "test") return;

    const connection = { url: env.REDIS_URL, maxRetriesPerRequest: null as null };

    const telemetry = new BullMQOtel({
      tracerName: "margem-api",
      meterName: "margem-api",
      enableMetrics: true,
    });

    this.queue = new Queue<SourceIngestJobData>(SOURCE_INGEST_QUEUE, { connection, telemetry });
    this.dlq = new Queue<SourceIngestJobData & { reason: string; failedAt: string }>(
      SOURCE_INGEST_DLQ,
      { connection, telemetry },
    );

    this.worker = new Worker<SourceIngestJobData>(
      SOURCE_INGEST_QUEUE,
      async (job) => {
        if (job.attemptsMade === 0) {
          margemMetrics().queueWait.record((Date.now() - job.timestamp) / 1000, {
            queue: SOURCE_INGEST_QUEUE,
          });
        }
        await this.processJob(job.data.sourceId);
      },
      { connection, concurrency: 2, telemetry },
    );

    this.worker.on("failed", (job, err) => {
      void this.handleJobFailure(job, err);
    });

    const observed = [this.queue, this.dlq];
    this.stopObservingJobs = observeQueueJobs(async (result) => {
      for (const queue of observed) {
        const counts = await queue.getJobCounts(...OBSERVED_JOB_STATES);
        for (const state of OBSERVED_JOB_STATES) {
          result.observe(counts[state] ?? 0, { queue: queue.name, state });
        }
      }
    });
  }

  async onModuleDestroy() {
    await this.worker?.close();
  }

  async onApplicationShutdown() {
    this.stopObservingJobs?.();
    await this.queue?.close();
    await this.dlq?.close();
  }

  async enqueue(sourceId: string): Promise<void> {
    if (!this.queue) return;
    await this.queue.add(
      "ingest",
      { sourceId },
      {
        jobId: sourceId,
        attempts: 3,
        backoff: { type: "exponential", delay: 2000 },
        removeOnComplete: 100,
        removeOnFail: false,
      },
    );
  }

  async discardJobs(sourceIds: string[]): Promise<void> {
    if (!this.queue || sourceIds.length === 0) return;
    for (const sourceId of sourceIds) {
      await this.queue.remove(sourceId);
    }
    const owned = new Set(sourceIds);
    const deadLetters = (await this.dlq?.getJobs(["waiting", "delayed", "failed"])) ?? [];
    await Promise.all(
      deadLetters.filter((job) => owned.has(job.data.sourceId)).map((job) => job.remove()),
    );
  }

  async processJob(sourceId: string): Promise<void> {
    const source = await this.prisma.source.findUnique({
      where: { id: sourceId },
    });
    if (!source || source.deletedAt) return;

    await this.prisma.source.update({
      where: { id: sourceId },
      data: { status: "processing", failureReason: null },
    });

    const { chunkEntries, resolvedTitle } = await withSpan(
      "ingest.extract",
      { "source.type": source.type },
      async (span) => {
        const result = await this.extractChunks(source);
        span.setAttribute("ingest.chunk_count", result.chunkEntries.length);
        return result;
      },
    );

    if (chunkEntries.length === 0) {
      throw new Error("Source has no extractable text");
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.sourceChunk.deleteMany({ where: { sourceId } });
      await tx.sourceChunk.createMany({
        data: chunkEntries.map((entry, ord) => ({
          sourceId,
          ord,
          text: entry.text,
          page: entry.page,
        })),
      });
      await tx.source.update({
        where: { id: sourceId },
        data: {
          status: "ready",
          failureReason: null,
          ...(resolvedTitle ? { title: resolvedTitle } : {}),
        },
      });
    });

    if (this.searchIndex?.isConfigured()) {
      try {
        const savedChunks = await this.prisma.sourceChunk.findMany({
          where: { sourceId },
          orderBy: { ord: "asc" },
          select: { id: true, ord: true, page: true, text: true },
        });
        const vectors = await withSpan(
          "ingest.embed",
          { "ingest.chunk_count": savedChunks.length },
          async (span) => {
            const result = await this.embeddings?.embed(savedChunks.map((c) => c.text));
            span.setAttribute("ingest.embedded", Boolean(result && result.length > 0));
            return result;
          },
        );
        await withSpan("ingest.index", { "ingest.chunk_count": savedChunks.length }, async () => {
          await this.searchIndex?.indexChunks(
            savedChunks.map((chunk, i) => ({
              id: chunk.id,
              sourceId,
              notebookId: source.notebookId,
              ord: chunk.ord,
              page: chunk.page,
              text: chunk.text,
              ...(vectors?.[i] ? { embedding: vectors[i] } : {}),
            })),
          );
        });
      } catch (err) {
        this.logger.warn(
          { sourceId, error: err instanceof Error ? err.message : String(err) },
          "Search indexing failed, chunks remain in Postgres",
        );
      }
    }

    this.logger.log({ sourceId, chunkCount: chunkEntries.length }, "Source ingested");
  }

  private async extractChunks(source: Source): Promise<{
    chunkEntries: Array<{ text: string; page: number | null }>;
    resolvedTitle?: string;
  }> {
    if (source.type === "text") {
      const text = source.content ?? "";
      if (!text.trim()) {
        throw new Error('Empty source content for type "text"');
      }
      return { chunkEntries: chunkText(text).map((piece) => ({ text: piece, page: null })) };
    }
    if (source.type === "file") {
      if (!source.storageKey) {
        throw new Error("Missing storageKey for file source");
      }
      return { chunkEntries: await this.extractPdfChunks(source.storageKey) };
    }
    if (source.type === "link") {
      if (!source.url) {
        throw new Error("Missing url for link source");
      }
      const fetched = await fetchSafeUrl(source.url);
      const isHtml =
        fetched.contentType === "text/html" || fetched.contentType === "application/xhtml+xml";
      const extracted = isHtml
        ? extractTextFromHtml(fetched.body)
        : { title: null, text: fetched.body.trim() };
      const resolvedTitle =
        extracted.title && source.title === new URL(source.url).hostname
          ? extracted.title.slice(0, 120)
          : undefined;
      return {
        chunkEntries: chunkText(extracted.text).map((piece) => ({ text: piece, page: null })),
        resolvedTitle,
      };
    }
    throw new Error(`Unsupported source type "${source.type}"`);
  }

  private async extractPdfChunks(
    storageKey: string,
  ): Promise<Array<{ text: string; page: number | null }>> {
    const buffer = await this.storage.getObjectBuffer(storageKey);
    const pages = await this.extractPages(buffer);

    const entries: Array<{ text: string; page: number | null }> = [];
    for (const page of pages) {
      for (const piece of chunkText(page.text)) {
        entries.push({ text: piece, page: page.num });
      }
    }
    return entries;
  }

  private async handleJobFailure(
    job: Job<SourceIngestJobData> | undefined,
    err: Error,
  ): Promise<void> {
    if (!job) return;
    const maxAttempts = job.opts.attempts ?? 1;
    if (job.attemptsMade < maxAttempts) return;

    const reason = err.message.slice(0, 300);
    const reasonKind = ingestFailureReason(err);
    margemMetrics().ingestFailures.add(1, { reason: reasonKind });
    if (!isUserCausedIngestFailure(reasonKind)) {
      captureIngestFailure(err, {
        queue: SOURCE_INGEST_QUEUE,
        sourceId: job.data.sourceId,
        reason: reasonKind,
      });
    }
    await this.prisma.source.updateMany({
      where: { id: job.data.sourceId },
      data: { status: "failed", failureReason: reason },
    });

    await this.dlq?.add("failed-ingest", {
      sourceId: job.data.sourceId,
      reason,
      failedAt: new Date().toISOString(),
    });

    this.logger.error({ sourceId: job.data.sourceId, reason }, "Source ingestion moved to DLQ");
  }
}
