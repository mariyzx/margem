import { randomBytes } from "node:crypto";
import { Logger, type MiddlewareConsumer, Module, type NestModule } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REDIS_CLIENT } from "../health/redis.health";
import { PoliciesModule } from "../policies/policies.module";
import { PrismaService } from "../prisma/prisma.service";
import { AuthController } from "./auth.controller";
import { AuthService, hashToken } from "./auth.service";
import { SessionGuard } from "./session.guard";
import { PolicyGuard } from "../policies/policy.guard";
import { FakeRedis } from "../testing/fake-redis";
import { RequestContextMiddleware } from "../security/request-context";
import { AuditService } from "../observability/audit.service";
import { SecurityEventsService } from "../observability/security-events.service";
import { ThrottlerModule } from "@nestjs/throttler";
import { ALLOWED_ORIGIN } from "../security/csrf-origin.guard";
import { GLOBAL_GUARDS } from "../security/security.module";
import { createThrottlers } from "../security/throttlers";

const APP_ORIGIN = "http://localhost:3000";

describe("Authentication", () => {
  const users = new Map<
    string,
    { id: string; email: string; name: string | null; avatarUrl: string | null }
  >();
  const sessions = new Map<
    string,
    {
      id: string;
      userId: string;
      tokenHash: string;
      expiresAt: Date;
      revokedAt: Date | null;
      seq: number;
    }
  >();
  type AuditRow = {
    userId?: string | null;
    action: string;
    metadata?: Record<string, unknown>;
    ipHash?: string;
    userAgent?: string | null;
  };
  const auditLogs: AuditRow[] = [];
  let failAuditWrites = false;
  const authAccounts = new Map<
    string,
    { id: string; userId: string; provider: string; providerAccountId: string }
  >();
  const redis = new FakeRedis();

  beforeEach(() => {
    users.clear();
    sessions.clear();
    auditLogs.length = 0;
    failAuditWrites = false;
    process.env.DATABASE_URL = "postgresql://margem:margem@localhost:5432/margem";
    process.env.REDIS_URL = "redis://localhost:6379";
    authAccounts.clear();
    redis.clear();
    process.env.APP_URL = "http://localhost:3000";
    process.env.GOOGLE_CLIENT_ID = "google-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "google-client-secret";
    process.env.GOOGLE_REDIRECT_URI = "http://localhost:3001/auth/google/callback";
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /**
   * `productionGuards: true` wires the exact GLOBAL_GUARDS used in production (CSRF,
   * throttler, session, policy) instead of only session + policy.
   */
  async function createApp({ productionGuards = false } = {}) {
    const fakePrisma = {
      user: {
        upsert: vi.fn(
          async ({ where, create }: { where: { email: string }; create: { email: string } }) => {
            let user = [...users.values()].find((u) => u.email === where.email);
            if (!user) {
              user = {
                id: `user-${users.size + 1}`,
                email: create.email,
                name: null,
                avatarUrl: null,
              };
              users.set(user.id, user);
            }
            return user;
          },
        ),
      },
      session: {
        create: vi.fn(
          async ({ data }: { data: { userId: string; tokenHash: string; expiresAt: Date } }) => {
            const seq = sessions.size + 1;
            const s = { id: `sess-${seq}`, ...data, revokedAt: null, seq };
            sessions.set(data.tokenHash, s);
            return s;
          },
        ),
        findUnique: vi.fn(async ({ where }: { where: { tokenHash: string } }) => {
          const s = sessions.get(where.tokenHash);
          if (!s) return null;
          const user = users.get(s.userId);
          return user ? { ...s, user } : null;
        }),
        findMany: vi.fn(
          async ({
            where,
            skip = 0,
          }: {
            where: { userId: string; revokedAt: null; expiresAt: { gt: Date } };
            skip?: number;
          }) =>
            [...sessions.values()]
              .filter(
                (s) =>
                  s.userId === where.userId &&
                  s.revokedAt === null &&
                  s.expiresAt > where.expiresAt.gt,
              )
              .sort((a, b) => b.seq - a.seq)
              .slice(skip)
              .map((s) => ({ id: s.id })),
        ),
        updateMany: vi.fn(
          async ({
            where,
            data,
          }: {
            where: { id?: string | { in: string[] }; userId?: string; revokedAt?: null };
            data: { revokedAt: Date };
          }) => {
            const matchesId = (id: string) =>
              where.id === undefined ||
              (typeof where.id === "string" ? id === where.id : where.id.in.includes(id));
            let count = 0;
            for (const s of sessions.values()) {
              if (
                (where.userId === undefined || s.userId === where.userId) &&
                s.revokedAt === null &&
                matchesId(s.id)
              ) {
                s.revokedAt = data.revokedAt;
                count++;
              }
            }
            return { count };
          },
        ),
      },
      auditLog: {
        create: vi.fn(async ({ data }: { data: AuditRow }) => {
          if (failAuditWrites) throw new Error("audit table unavailable");
          auditLogs.push(data);
          return data;
        }),
      },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(fakePrisma)),
      authAccount: {
        findUnique: vi.fn(
          async ({
            where,
          }: {
            where: { provider_providerAccountId: { provider: string; providerAccountId: string } };
          }) => {
            const key = `${where.provider_providerAccountId.provider}:${where.provider_providerAccountId.providerAccountId}`;
            const acc = authAccounts.get(key);
            if (!acc) return null;
            const user = users.get(acc.userId);
            return user ? { ...acc, user } : null;
          },
        ),
        create: vi.fn(
          async ({
            data,
          }: {
            data: { userId: string; provider: string; providerAccountId: string };
          }) => {
            const acc = { id: `acc-${authAccounts.size + 1}`, ...data };
            authAccounts.set(`${data.provider}:${data.providerAccountId}`, acc);
            return acc;
          },
        ),
      },
    };

    const guards = productionGuards
      ? [{ provide: ALLOWED_ORIGIN, useValue: APP_ORIGIN }, ...GLOBAL_GUARDS]
      : [
          // Same order as GLOBAL_GUARDS in SecurityModule (minus CSRF and throttling).
          { provide: APP_GUARD, useClass: SessionGuard },
          { provide: APP_GUARD, useClass: PolicyGuard },
        ];

    @Module({
      imports: [
        PoliciesModule,
        ...(productionGuards ? [ThrottlerModule.forRoot({ throttlers: createThrottlers() })] : []),
      ],
      controllers: [AuthController],
      providers: [
        AuthService,
        SecurityEventsService,
        AuditService,
        ...guards,
        { provide: PrismaService, useValue: fakePrisma },
        { provide: REDIS_CLIENT, useValue: redis },
      ],
    })
    class TestAuthModule implements NestModule {
      configure(consumer: MiddlewareConsumer) {
        consumer.apply(RequestContextMiddleware).forRoutes("*");
      }
    }

    const moduleRef = await Test.createTestingModule({
      imports: [TestAuthModule],
    }).compile();

    const app = moduleRef.createNestApplication();
    app.use(cookieParser());
    await app.init();
    return app;
  }

  type App = Awaited<ReturnType<typeof createApp>>;

  function seedSession(email: string): string[] {
    let user = [...users.values()].find((u) => u.email === email);
    if (!user) {
      user = { id: `user-${users.size + 1}`, email, name: null, avatarUrl: null };
      users.set(user.id, user);
    }
    const rawToken = randomBytes(32).toString("base64url");
    const seq = sessions.size + 1;
    sessions.set(hashToken(rawToken), {
      id: `sess-${seq}`,
      userId: user.id,
      tokenHash: hashToken(rawToken),
      expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      revokedAt: null,
      seq,
    });
    return [`margem_session=${rawToken}`];
  }

  function mockGoogleProfile(sub: string, email: string) {
    return vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: "google-access-token" }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ sub, email, email_verified: true }), { status: 200 }),
      );
  }

  async function googleLogin(app: App, sub: string, email: string): Promise<string[]> {
    const start = await request(app.getHttpServer()).get("/auth/google").expect(302);
    const state = new URL(start.headers.location as string).searchParams.get("state")!;
    const fetchSpy = mockGoogleProfile(sub, email);
    try {
      const callback = await request(app.getHttpServer())
        .get(`/auth/google/callback?code=auth-code&state=${encodeURIComponent(state)}`)
        .set("Cookie", start.headers["set-cookie"] as unknown as string[])
        .expect(302);
      expect(callback.headers.location).toBe("http://localhost:3000/");
      return callback.headers["set-cookie"] as unknown as string[];
    } finally {
      fetchSpy.mockRestore();
    }
  }

  it("revokes the oldest session when a login would exceed the active session cap", async () => {
    process.env.MAX_ACTIVE_SESSIONS_PER_USER = "2";
    const app = await createApp();
    const cookies: string[][] = [];

    for (let i = 0; i < 3; i++) {
      cookies.push(await googleLogin(app, "google-sub-devices", "devices@margem.local"));
    }

    const me = (cookie: string[]) =>
      request(app.getHttpServer()).get("/auth/me").set("Cookie", cookie);
    await me(cookies[0]!).expect(401);
    await me(cookies[1]!).expect(200);
    await me(cookies[2]!).expect(200);
    expect([...sessions.values()].filter((s) => s.revokedAt === null)).toHaveLength(2);

    delete process.env.MAX_ACTIVE_SESSIONS_PER_USER;
    await app.close();
  });

  it("end to end with production guards: /auth/me, logout and logout-all", async () => {
    const app = await createApp({ productionGuards: true });
    const server = app.getHttpServer();

    await request(server).get("/auth/me").expect(401);

    const first = seedSession("flow@margem.local");
    const me = await request(server).get("/auth/me").set("Cookie", first).expect(200);
    expect(me.body.user).toMatchObject({ email: "flow@margem.local" });

    await request(server).post("/auth/logout").set("Cookie", first).expect(403);
    const logout = await request(server)
      .post("/auth/logout")
      .set("Cookie", first)
      .set("Origin", APP_ORIGIN)
      .expect(200);
    expect((logout.headers["set-cookie"] as unknown as string[])[0]).toMatch(/^margem_session=;/);
    await request(server).get("/auth/me").set("Cookie", first).expect(401);
    expect(auditLogs.map((l) => l.action)).toContain("auth.logout");

    const second = seedSession("flow@margem.local");
    const third = seedSession("flow@margem.local");
    await request(server)
      .post("/auth/logout-all")
      .set("Cookie", second)
      .set("Origin", APP_ORIGIN)
      .expect(200);
    await request(server).get("/auth/me").set("Cookie", second).expect(401);
    await request(server).get("/auth/me").set("Cookie", third).expect(401);
    expect(auditLogs.map((l) => l.action)).toContain("auth.logout_all");

    await app.close();
  });

  it("no longer exposes the magic link routes", async () => {
    const app = await createApp({ productionGuards: true });
    const server = app.getHttpServer();

    await request(server)
      .post("/auth/magic-link")
      .set("Origin", APP_ORIGIN)
      .send({ email: "gone@margem.local" })
      .expect(404);
    await request(server)
      .post("/auth/verify")
      .set("Origin", APP_ORIGIN)
      .send({ token: "n".repeat(43) })
      .expect(404);
    await request(server).get("/auth/providers").expect(404);

    expect(sessions.size).toBe(0);
    await app.close();
  });

  it("records the Google login with the client context inside the transaction", async () => {
    const app = await createApp();

    await request(app.getHttpServer())
      .get("/auth/google")
      .set("User-Agent", "AuditTest/1.0")
      .expect(302);
    await googleLogin(app, "google-sub-audit", "audit@margem.local");

    const login = auditLogs.find((l) => l.action === "auth.login");
    expect(login?.metadata).toEqual({ method: "google" });
    expect(login?.ipHash).toMatch(/^[0-9a-f]{16}$/);
    expect(JSON.stringify(login)).not.toMatch(/@margem\.local|127\.0\.0\.1|::1/);

    await app.close();
  });

  it("completes Google OAuth with PKCE, sets session cookie and links AuthAccount", async () => {
    const app = await createApp();

    const startRes = await request(app.getHttpServer()).get("/auth/google").expect(302);
    const redirectUrl = new URL(startRes.headers.location as string);
    expect(redirectUrl.origin).toBe("https://accounts.google.com");
    expect(redirectUrl.searchParams.get("code_challenge_method")).toBe("S256");
    const state = redirectUrl.searchParams.get("state")!;
    const stateCookies = startRes.headers["set-cookie"] as unknown as string[];

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: "google-access-token" }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            sub: "google-sub-123",
            email: "Mari@Margem.local",
            email_verified: true,
            name: "Mari",
            picture: "https://example.com/avatar.png",
          }),
          { status: 200 },
        ),
      );

    try {
      const cbRes = await request(app.getHttpServer())
        .get(`/auth/google/callback?code=auth-code-1&state=${encodeURIComponent(state)}`)
        .set("Cookie", stateCookies)
        .expect(302);

      expect(cbRes.headers.location).toBe("http://localhost:3000/");
      const cbCookies = cbRes.headers["set-cookie"] as unknown as string[];
      expect(cbCookies.some((c) => c.includes("margem_session="))).toBe(true);
      expect(authAccounts.has("google:google-sub-123")).toBe(true);

      const meRes = await request(app.getHttpServer())
        .get("/auth/me")
        .set("Cookie", cbCookies)
        .expect(200);
      expect(meRes.body.user.email).toBe("mari@margem.local");

      expect(redis.standaloneCalls.map((call) => call.name)).toContain("getdel");
      const replay = await request(app.getHttpServer())
        .get(`/auth/google/callback?code=auth-code-1&state=${encodeURIComponent(state)}`)
        .set("Cookie", stateCookies)
        .expect(302);
      expect(replay.headers.location).toBe("http://localhost:3000/entrar?error=google");
      expect(auditLogs.at(-1)).toMatchObject({
        action: "auth.google_failed",
        metadata: { reason: "state_mismatch" },
      });
    } finally {
      fetchSpy.mockRestore();
      await app.close();
    }
  });

  it("rejects Google OAuth callback with mismatched state or unverified email", async () => {
    const app = await createApp();

    const startRes = await request(app.getHttpServer()).get("/auth/google").expect(302);
    const state = new URL(startRes.headers.location as string).searchParams.get("state")!;
    const stateCookies = startRes.headers["set-cookie"] as unknown as string[];

    const badStateRes = await request(app.getHttpServer())
      .get("/auth/google/callback?code=auth-code-1&state=wrong-state")
      .set("Cookie", stateCookies)
      .expect(302);
    expect(badStateRes.headers.location).toBe("http://localhost:3000/entrar?error=google");
    expect(auditLogs.at(-1)).toMatchObject({
      action: "auth.google_failed",
      metadata: { reason: "state_mismatch" },
    });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: "google-access-token" }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            sub: "google-sub-999",
            email: "unverified@margem.local",
            email_verified: false,
          }),
          { status: 200 },
        ),
      );

    try {
      const unverifiedRes = await request(app.getHttpServer())
        .get(`/auth/google/callback?code=auth-code-2&state=${encodeURIComponent(state)}`)
        .set("Cookie", stateCookies)
        .expect(302);
      expect(unverifiedRes.headers.location).toBe("http://localhost:3000/entrar?error=google");
      expect(authAccounts.has("google:google-sub-999")).toBe(false);
      expect(auditLogs.at(-1)).toMatchObject({
        action: "auth.google_failed",
        metadata: { reason: "email_not_verified" },
      });

      // A rejected code exchange is a token_invalid.
      const retry = await request(app.getHttpServer()).get("/auth/google").expect(302);
      const retryState = new URL(retry.headers.location as string).searchParams.get("state")!;
      fetchSpy.mockResolvedValueOnce(new Response("{}", { status: 400 }));
      await request(app.getHttpServer())
        .get(`/auth/google/callback?code=bad-code&state=${encodeURIComponent(retryState)}`)
        .set("Cookie", retry.headers["set-cookie"] as unknown as string[])
        .expect(302);
      expect(auditLogs.at(-1)).toMatchObject({
        action: "auth.google_failed",
        metadata: { reason: "token_invalid" },
      });
    } finally {
      fetchSpy.mockRestore();
      await app.close();
    }
  });

  it("keeps the Google failure redirect working when the audit write fails", async () => {
    const error = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const app = await createApp();
    failAuditWrites = true;

    const res = await request(app.getHttpServer())
      .get("/auth/google/callback?code=auth-code&state=wrong-state")
      .expect(302);

    expect(res.headers.location).toBe("http://localhost:3000/entrar?error=google");
    expect(error.mock.calls.some((call) => call[1] === "audit.write_failed")).toBe(true);
    await app.close();
  });
});
