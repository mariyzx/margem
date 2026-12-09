import {
  Controller,
  Get,
  type INestApplication,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import * as Sentry from "@sentry/nestjs";
import type { ErrorEvent } from "@sentry/nestjs";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ServerMisconfiguredException } from "../common/server-misconfigured.exception";
import { captureIngestFailure, sentryExceptionFilter } from "./sentry";

@Controller("boom")
class BoomController {
  @Get("crash")
  crash(): never {
    throw new Error("database exploded");
  }

  @Get("misconfigured")
  misconfigured(): never {
    throw new ServerMisconfiguredException("Object storage is not configured");
  }

  @Get("provider-down")
  providerDown(): never {
    throw new ServiceUnavailableException("provider_unreachable");
  }

  @Get("missing")
  missing(): never {
    throw new NotFoundException("Nota não encontrada");
  }
}

describe("Sentry capture", () => {
  const events: ErrorEvent[] = [];
  let app: INestApplication;

  beforeAll(async () => {
    Sentry.init({
      dsn: "https://public@sentry.example/1",
      defaultIntegrations: false,
      beforeSend(event) {
        events.push(event);
        return null;
      },
    });

    const moduleRef = await Test.createTestingModule({
      controllers: [BoomController],
      providers: [sentryExceptionFilter],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await Sentry.close();
  });

  beforeEach(() => {
    events.length = 0;
  });

  it("reports an unhandled controller error and still answers 500", async () => {
    const res = await request(app.getHttpServer()).get("/boom/crash");
    await Sentry.flush();

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ statusCode: 500, message: "Internal server error" });
    expect(events).toHaveLength(1);
    expect(events[0]?.exception?.values?.[0]?.value).toBe("database exploded");
  });

  it("does not report an HttpException", async () => {
    const res = await request(app.getHttpServer()).get("/boom/missing");
    await Sentry.flush();

    expect(res.status).toBe(404);
    expect(events).toHaveLength(0);
  });

  it("reports a server misconfiguration and keeps the 503 response", async () => {
    const res = await request(app.getHttpServer()).get("/boom/misconfigured");
    await Sentry.flush();

    expect(res.status).toBe(503);
    expect(res.body.message).toBe("Object storage is not configured");
    expect(events).toHaveLength(1);
    expect(events[0]?.exception?.values?.[0]?.value).toBe("Object storage is not configured");
  });

  it("does not report a 503 from an external provider", async () => {
    const res = await request(app.getHttpServer()).get("/boom/provider-down");
    await Sentry.flush();

    expect(res.status).toBe(503);
    expect(events).toHaveLength(0);
  });

  it("reports an ingestion failure with the classified reason as a tag", async () => {
    captureIngestFailure(new Error("PDF sem texto"), {
      queue: "source-ingest",
      sourceId: "src-1",
      reason: "no_text",
    });
    await Sentry.flush();

    expect(events).toHaveLength(1);
    expect(events[0]?.tags).toMatchObject({ queue: "source-ingest", "ingest.reason": "no_text" });
    expect(events[0]?.contexts?.source).toEqual({ sourceId: "src-1" });
  });
});
