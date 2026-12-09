import {
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { type Job, type JobsOptions, Queue, Worker } from "bullmq";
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
const ENQUEUE_TIMEOUT_MS = 3_000;
const RETRY_OPTIONS: JobsOptions = {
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
    if (!hasWork(task)) return;
    if (await this.enqueue("cleanup", task, RETRY_OPTIONS)) {
      if (task.notebookIds.length > 0 && this.searchIndex.isConfigured()) {
        await this.enqueue(
          "search-sweep",
          { storageKeys: [], notebookIds: task.notebookIds },
          { ...RETRY_OPTIONS, delay: SEARCH_SWEEP_DELAY_MS },
        );
      }
      return;
    }

    const left = await this.run(task);
    if (hasWork(left)) {
      this.reportFailure(new Error("Account cleanup incomplete"), "queue_unavailable", left);
    }
  }

  private async enqueue(
    name: string,
    task: AccountCleanupTask,
    options: JobsOptions,
  ): Promise<boolean> {
    if (!this.queue) return false;
    const queue = this.queue;
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        queue.add(name, task, options),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("enqueue timed out")), ENQUEUE_TIMEOUT_MS);
        }),
      ]);
      return true;
    } catch (error) {
      this.logger.warn(
        { job: name, error: error instanceof Error ? error.message : String(error) },
        "account.cleanup_not_enqueued",
      );
      return false;
    } finally {
      clearTimeout(timer);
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
