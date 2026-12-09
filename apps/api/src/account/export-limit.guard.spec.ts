import type { ExecutionContext } from "@nestjs/common";
import type Redis from "ioredis";
import { describe, expect, it, vi } from "vitest";
import type { SecurityEventsService } from "../observability/security-events.service";
import { ExportLimitGuard } from "./export-limit.guard";

function contextFor(user?: { id: string }): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user, headers: {}, ip: "127.0.0.1" }) }),
    getClass: () => ({ name: "AccountController" }),
    getHandler: () => ({ name: "export" }),
  } as unknown as ExecutionContext;
}

const securityEvents = { report: vi.fn() } as unknown as SecurityEventsService;

describe("ExportLimitGuard", () => {
  it("lets the export through when Redis is unavailable", async () => {
    const redis = {
      multi: () => {
        throw new Error("connection refused");
      },
    } as unknown as Redis;

    await expect(
      new ExportLimitGuard(redis, securityEvents).canActivate(contextFor({ id: "user-a" })),
    ).resolves.toBe(true);
  });

  it("leaves requests without a session to the policy guard", async () => {
    const redis = { multi: vi.fn() } as unknown as Redis;

    await expect(
      new ExportLimitGuard(redis, securityEvents).canActivate(contextFor()),
    ).resolves.toBe(true);
    expect(redis.multi).not.toHaveBeenCalled();
  });
});
