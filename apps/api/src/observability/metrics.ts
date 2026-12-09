import {
  metrics,
  type Counter,
  type Histogram,
  type ObservableCallback,
  type ObservableGauge,
} from "@opentelemetry/api";

const METER_NAME = "margem-api";

export const QUEUE_WAIT_BUCKETS_SECONDS = [0.1, 0.5, 1, 2, 5, 10, 30, 60, 120, 300, 600];

interface MargemInstruments {
  queueWait: Histogram;
  ingestFailures: Counter;
  reviewsSubmitted: Counter;
  notesCreated: Counter;
  aiTokens: Counter;
  aiFallbacks: Counter;
}

let instruments: MargemInstruments | undefined;

function createInstruments(): MargemInstruments {
  const meter = metrics.getMeter(METER_NAME);
  return {
    queueWait: meter.createHistogram("queue.wait.duration", {
      description: "Time a job waited in the queue before its first attempt started",
      unit: "s",
      advice: { explicitBucketBoundaries: QUEUE_WAIT_BUCKETS_SECONDS },
    }),
    ingestFailures: meter.createCounter("ingest.failures", {
      description: "Sources that exhausted their attempts and went to the dead letter queue",
    }),
    reviewsSubmitted: meter.createCounter("reviews.submitted", {
      description: "Review answers submitted, by rating",
    }),
    notesCreated: meter.createCounter("notes.created", {
      description: "Notes created",
    }),
    aiTokens: meter.createCounter("ai.tokens", {
      description: "Tokens reported by AI providers, by provider, feature and direction",
    }),
    aiFallbacks: meter.createCounter("ai.fallbacks", {
      description: "AI calls answered by a provider other than the first one",
    }),
  };
}

export function margemMetrics(): MargemInstruments {
  instruments ??= createInstruments();
  return instruments;
}

export function observeQueueJobs(callback: ObservableCallback): () => void {
  const gauge: ObservableGauge = metrics
    .getMeter(METER_NAME)
    .createObservableGauge("queue.jobs", { description: "Jobs in each queue, by state" });
  gauge.addCallback(callback);
  return () => gauge.removeCallback(callback);
}

const FAILURE_REASONS: Array<[RegExp, string]> = [
  [/no extractable text|empty source content|empty object body/i, "empty_content"],
  [/missing (storagekey|url)|unsupported source type/i, "invalid_source"],
  [/^pdf parsing/i, "pdf_error"],
  [/^request timed out/i, "timeout"],
  [/^http \d{3}$|redirect/i, "fetch_error"],
];

const LINK_NETWORK_ERROR_CODES = new Set([
  "ENOTFOUND",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "ECONNRESET",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ETIMEDOUT",
]);

const USER_CAUSED_INGEST_FAILURES = new Set([
  "empty_content",
  "link_blocked",
  "fetch_error",
  "timeout",
]);

export function isUserCausedIngestFailure(reason: string): boolean {
  return USER_CAUSED_INGEST_FAILURES.has(reason);
}

export function ingestFailureReason(error: Error): string {
  if (error.name === "SsrfBlockedError") return "link_blocked";
  const code = (error as NodeJS.ErrnoException).code;
  if (code && LINK_NETWORK_ERROR_CODES.has(code)) return "fetch_error";
  return FAILURE_REASONS.find(([pattern]) => pattern.test(error.message))?.[1] ?? "other";
}
