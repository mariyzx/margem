import {
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { type Job, Queue, Worker } from "bullmq";
import { BullMQOtel } from "bullmq-otel";
import { loadEnv } from "../config/env";
import { margemMetrics } from "../observability/metrics";
import {
  type AccountCleanupFailureStage,
  captureAccountCleanupFailure,
} from "../observability/sentry";
import { withSpan } from "../observability/tracing";
import { SearchIndexService } from "../search/search-index.service";
import { StorageService } from "../sources/storage.service";

export const ACCOUNT_CLEANUP_QUEUE = "account-cleanup";
const CLEANUP_ATTEMPTS = 6;
const CLEANUP_BACKOFF_MS = 60_000;
const SEARCH_SWEEP_DELAY_MS = 5 * 60_000;
const RETRY_OPTIONS = {
  attempts: CLEANUP_ATTEMPTS,
  backoff: { type: "exponential", delay: CLEANUP_BACKOFF_MS },
  removeOnComplete: true,
  removeOnFail: 100,
};

export interface AccountCleanupTask {
  storageKeys: string[];
  notebookIds: string[];
}

function hasWork(task: AccountCleanupTask): boolean {
  return task.storageKeys.length > 0 || task.notebookIds.length > 0;
}

@Injectable()
export class AccountCleanupQueue implements OnModuleInit, OnModuleDestroy, OnApplicationShutdown {
  private readonly logger = new Logger(AccountCleanupQueue.name);
  private queue: Queue<AccountCleanupTask> | null = null;
  private worker: Worker<AccountCleanupTask> | null = null;

  constructor(
    private readonly storage: StorageService,
    private readonly searchIndex: SearchIndexService,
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

    this.queue = new Queue<AccountCleanupTask>(ACCOUNT_CLEANUP_QUEUE, { connection, telemetry });
    this.worker = new Worker<AccountCleanupTask>(
      ACCOUNT_CLEANUP_QUEUE,
      async (job) => {
        if (job.attemptsMade === 0) {
          margemMetrics().queueWait.record((Date.now() - job.timestamp) / 1000, {
            queue: ACCOUNT_CLEANUP_QUEUE,
          });
        }
        await this.processJob(job);
      },
      { connection, concurrency: 1, telemetry },
    );
    this.worker.on("failed", (job, err) => {
      void this.handleJobFailure(job, err);
    });
  }

  async onModuleDestroy() {
    await this.worker?.close();
  }

  async onApplicationShutdown() {
    await this.queue?.close();
  }

  async afterDeletion(task: AccountCleanupTask): Promise<void> {
    const left = await this.run(task);
    await this.scheduleSearchSweep(task.notebookIds);
    if (!hasWork(left)) return;

    this.logger.warn(
      { storageKeys: left.storageKeys.length, notebookIds: left.notebookIds.length },
      "account.cleanup_incomplete",
    );

    if (!this.queue) {
      this.reportFailure(new Error("Account cleanup incomplete"), "queue_unavailable", left);
      return;
    }
    try {
      await this.queue.add("cleanup", left, RETRY_OPTIONS);
    } catch (error) {
      this.reportFailure(
        error instanceof Error ? error : new Error(String(error)),
        "queue_unavailable",
        left,
      );
    }
  }

  private async scheduleSearchSweep(notebookIds: string[]): Promise<void> {
    if (!this.queue || notebookIds.length === 0 || !this.searchIndex.isConfigured()) return;
    try {
      await this.queue.add(
        "search-sweep",
        { storageKeys: [], notebookIds },
        { ...RETRY_OPTIONS, delay: SEARCH_SWEEP_DELAY_MS },
      );
    } catch (error) {
      this.logger.warn(
        { error: error instanceof Error ? error.message : String(error) },
        "account.search_sweep_not_scheduled",
      );
    }
  }

  async run(task: AccountCleanupTask): Promise<AccountCleanupTask> {
    const storageKeys = await this.deleteObjects(task.storageKeys);
    const notebookIds = await this.deleteSearchDocuments(task.notebookIds);
    return { storageKeys, notebookIds };
  }

  private async deleteObjects(keys: string[]): Promise<string[]> {
    if (keys.length === 0) return [];
    return withSpan("account.cleanup_storage", { "cleanup.objects": keys.length }, async (span) => {
      const failed: string[] = [];
      for (const key of keys) {
        try {
          await this.storage.deleteObject(key);
        } catch {
          failed.push(key);
        }
      }
      span.setAttribute("cleanup.failed", failed.length);
      return failed;
    });
  }

  private async deleteSearchDocuments(notebookIds: string[]): Promise<string[]> {
    if (notebookIds.length === 0 || !this.searchIndex.isConfigured()) return [];
    return withSpan(
      "account.cleanup_search",
      { "cleanup.notebooks": notebookIds.length },
      async () => ((await this.searchIndex.deleteByNotebookIds(notebookIds)) ? [] : notebookIds),
    );
  }

  private async processJob(job: Job<AccountCleanupTask>): Promise<void> {
    const left = await this.run(job.data);
    if (!hasWork(left)) return;
    await job.updateData(left);
    throw new Error("Account cleanup incomplete");
  }

  private async handleJobFailure(
    job: Job<AccountCleanupTask> | undefined,
    err: Error,
  ): Promise<void> {
    if (!job) return;
    if (job.attemptsMade < (job.opts.attempts ?? 1)) return;
    this.reportFailure(err, "retry_exhausted", job.data);
  }

  private reportFailure(
    error: Error,
    stage: AccountCleanupFailureStage,
    left: AccountCleanupTask,
  ): void {
    const counts = { storageKeys: left.storageKeys.length, notebookIds: left.notebookIds.length };
    margemMetrics().accountCleanupFailures.add(1, { stage });
    captureAccountCleanupFailure(error, { stage, ...counts });
    this.logger.error({ stage, ...counts }, "account.cleanup_failed");
  }
}
