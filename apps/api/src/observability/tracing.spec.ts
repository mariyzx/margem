import { SpanStatusCode, trace } from "@opentelemetry/api";
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from "@opentelemetry/sdk-trace";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { withSpan } from "./tracing";

describe("withSpan", () => {
  const exporter = new InMemorySpanExporter();
  const provider = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] });

  beforeAll(() => {
    trace.setGlobalTracerProvider(provider);
  });

  afterAll(async () => {
    trace.disable();
    await provider.shutdown();
  });

  beforeEach(() => {
    exporter.reset();
  });

  it("returns the result and ends the span with its attributes", async () => {
    const result = await withSpan("ingest.embed", { "ingest.chunk_count": 3 }, async (span) => {
      span.setAttribute("ingest.vectors", 3);
      return "ok";
    });

    expect(result).toBe("ok");
    const span = exporter.getFinishedSpans()[0]!;
    expect(span.name).toBe("ingest.embed");
    expect(span.attributes).toMatchObject({ "ingest.chunk_count": 3, "ingest.vectors": 3 });
    expect(span.status.code).not.toBe(SpanStatusCode.ERROR);
  });

  it("marks the span as an error, records the exception and rethrows", async () => {
    await expect(
      withSpan("ingest.extract", {}, async () => {
        throw new Error("pdf broken");
      }),
    ).rejects.toThrow("pdf broken");

    const span = exporter.getFinishedSpans()[0]!;
    expect(span.status.code).toBe(SpanStatusCode.ERROR);
    expect(span.events.map((event) => event.name)).toContain("exception");
  });

  it("runs the callback without a registered provider", async () => {
    trace.disable();
    await expect(withSpan("search.hybrid", {}, async () => 42)).resolves.toBe(42);
    trace.setGlobalTracerProvider(provider);
  });
});
