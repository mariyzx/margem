import { NodeSDK } from "@opentelemetry/sdk-node";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http";
import { AggregationType, PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics";
import { register as registerAsyncHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { register, supportsSyncHooks } from "import-in-the-middle/register-hooks.mjs";
import { PrismaInstrumentation } from "@prisma/instrumentation";

const JOB_DURATION_BUCKETS_MS = [
  100, 500, 1_000, 2_500, 5_000, 10_000, 30_000, 60_000, 120_000, 300_000,
];

const ESM_INSTRUMENTED_MODULES = ["express"];

function registerEsmHooks(): void {
  if (supportsSyncHooks()) {
    register({ include: ESM_INSTRUMENTED_MODULES });
    return;
  }
  registerAsyncHooks("import-in-the-middle/hook.mjs", pathToFileURL(__filename), {
    data: { include: ESM_INSTRUMENTED_MODULES },
  });
}

function startTelemetry(): void {
  if (!process.env.OTEL_EXPORTER_OTLP_ENDPOINT) {
    return;
  }

  registerEsmHooks();

  const sdk = new NodeSDK({
    serviceName: "margem-api",
    traceExporter: new OTLPTraceExporter(),
    metricReaders: [
      new PeriodicExportingMetricReader({
        exporter: new OTLPMetricExporter(),
        exportIntervalMillis: 15_000,
      }),
    ],
    views: [
      {
        instrumentName: "bullmq.job.duration",
        aggregation: {
          type: AggregationType.EXPLICIT_BUCKET_HISTOGRAM,
          options: { boundaries: JOB_DURATION_BUCKETS_MS },
        },
      },
    ],
    instrumentations: [
      getNodeAutoInstrumentations({
        "@opentelemetry/instrumentation-fs": { enabled: false },
        "@opentelemetry/instrumentation-dns": { enabled: false },
        "@opentelemetry/instrumentation-net": { enabled: false },
      }),
      new PrismaInstrumentation(),
    ],
  });

  sdk.start();
  process.once("SIGTERM", () => {
    void sdk.shutdown();
  });
}

try {
  startTelemetry();
} catch (error) {
  process.stderr.write(
    `telemetry disabled: ${error instanceof Error ? error.message : String(error)}\n`,
  );
}
