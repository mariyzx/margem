import type { IncomingMessage } from "node:http";
import { describe, expect, it } from "vitest";
import { loadEnv } from "./env";
import { createLoggerParams } from "./logger.config";

const env = loadEnv({
  DATABASE_URL: "postgresql://user:pass@localhost:5432/margem",
  REDIS_URL: "redis://localhost:6379",
  NODE_ENV: "test",
});

function serializeReq(url: string) {
  const pinoHttp = createLoggerParams(env).pinoHttp as {
    serializers: { req: (req: IncomingMessage & { id?: unknown }) => { url?: string } };
  };
  return pinoHttp.serializers.req({ id: "r1", method: "GET", url } as IncomingMessage & {
    id: string;
  });
}

describe("request log serializer", () => {
  it("drops the query string so OAuth codes and tokens never reach the logs", () => {
    expect(serializeReq("/auth/google/callback?code=secret&state=abc").url).toBe(
      "/auth/google/callback",
    );
  });

  it("keeps the path when there is no query string", () => {
    expect(serializeReq("/notes/123").url).toBe("/notes/123");
  });
});
