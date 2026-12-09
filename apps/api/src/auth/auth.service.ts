import { createHash, randomBytes } from "node:crypto";
import { Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type Redis from "ioredis";
import type { AuthUser } from "@margem/shared";
import { loadEnv } from "../config/env";
import { REDIS_CLIENT } from "../health/redis.health";
import { PolicyService } from "../policies/policy.service";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../observability/audit.service";
import { SecurityEventsService } from "../observability/security-events.service";
import { withAuditContext } from "../security/request-context";

const GOOGLE_OAUTH_TTL_SEC = 600;

export type GoogleFailureReason = "state_mismatch" | "email_not_verified" | "token_invalid";

/** Google OAuth failure with the reason recorded in AuditLog (`auth.google_failed`). */
export class GoogleAuthError extends UnauthorizedException {
  constructor(
    readonly reason: GoogleFailureReason,
    message: string,
  ) {
    super(message);
  }
}

export function hashToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: PolicyService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly audit: AuditService,
    private readonly securityEvents: SecurityEventsService,
  ) {}

  async startGoogleOAuth(): Promise<{ url: string; state: string }> {
    const env = loadEnv();
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_REDIRECT_URI) {
      throw new UnauthorizedException("Google OAuth is not configured");
    }

    const state = randomBytes(32).toString("base64url");
    const codeVerifier = randomBytes(32).toString("base64url");
    const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");

    await this.redis.set(`auth:oauth:google:${state}`, codeVerifier, "EX", GOOGLE_OAUTH_TTL_SEC);

    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
    url.searchParams.set("redirect_uri", env.GOOGLE_REDIRECT_URI);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "openid email profile");
    url.searchParams.set("state", state);
    url.searchParams.set("code_challenge", codeChallenge);
    url.searchParams.set("code_challenge_method", "S256");

    return { url: url.toString(), state };
  }

  async completeGoogleOAuth(params: {
    code: string;
    state: string;
  }): Promise<{ user: AuthUser; sessionToken: string; expiresAt: Date }> {
    const env = loadEnv();
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_REDIRECT_URI) {
      throw new UnauthorizedException("Google OAuth is not configured");
    }

    const stateKey = `auth:oauth:google:${params.state}`;
    const codeVerifier = await this.redis.getdel(stateKey);
    if (!codeVerifier) {
      throw new GoogleAuthError("state_mismatch", "Invalid or expired OAuth state");
    }

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: params.code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: env.GOOGLE_REDIRECT_URI,
        grant_type: "authorization_code",
        code_verifier: codeVerifier,
      }),
    });

    if (!tokenRes.ok) {
      throw new GoogleAuthError("token_invalid", "Failed to exchange Google OAuth code");
    }

    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      throw new GoogleAuthError("token_invalid", "Missing Google access token");
    }

    const userInfoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!userInfoRes.ok) {
      throw new GoogleAuthError("token_invalid", "Failed to fetch Google user profile");
    }

    const profile = (await userInfoRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };

    if (!profile.sub || !profile.email || profile.email_verified !== true) {
      throw new GoogleAuthError("email_not_verified", "Google account email is not verified");
    }

    const sessionToken = randomBytes(32).toString("base64url");
    const sessionHash = hashToken(sessionToken);
    const sessionExpiresAt = new Date(Date.now() + env.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
    const email = profile.email.toLowerCase();

    return this.prisma.$transaction(async (tx) => {
      const existingAccount = await tx.authAccount.findUnique({
        where: {
          provider_providerAccountId: {
            provider: "google",
            providerAccountId: profile.sub!,
          },
        },
        include: { user: true },
      });

      let user = existingAccount?.user;

      if (!user) {
        user = await tx.user.upsert({
          where: { email },
          update: {
            ...(profile.name ? { name: profile.name } : {}),
            ...(profile.picture ? { avatarUrl: profile.picture } : {}),
          },
          create: {
            email,
            name: profile.name ?? null,
            avatarUrl: profile.picture ?? null,
          },
        });

        await tx.authAccount.create({
          data: {
            userId: user.id,
            provider: "google",
            providerAccountId: profile.sub!,
          },
        });
      }

      await this.createSessionWithinLimit(tx, user.id, sessionHash, sessionExpiresAt);

      await tx.auditLog.create({
        data: withAuditContext({
          userId: user.id,
          action: "auth.login",
          metadata: { method: "google" },
        }),
      });

      return {
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          avatarUrl: user.avatarUrl,
        },
        sessionToken,
        expiresAt: sessionExpiresAt,
      };
    });
  }

  /**
   * Creates the session and, if the user now has more active sessions than
   * MAX_ACTIVE_SESSIONS_PER_USER, revokes the oldest ones in the same transaction.
   */
  private async createSessionWithinLimit(
    tx: Prisma.TransactionClient,
    userId: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<void> {
    const now = new Date();
    await tx.session.create({ data: { userId, tokenHash, expiresAt } });

    const overflow = await tx.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: now } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: loadEnv().MAX_ACTIVE_SESSIONS_PER_USER,
      select: { id: true },
    });
    if (overflow.length > 0) {
      await tx.session.updateMany({
        where: { id: { in: overflow.map((session) => session.id) } },
        data: { revokedAt: now },
      });
    }
  }

  async recordGoogleFailure(reason: GoogleFailureReason): Promise<void> {
    await this.securityEvents.count(`google_failed.${reason}`);
    await this.audit.record("auth.google_failed", { metadata: { reason } });
  }

  async findSessionUser(
    rawSessionToken: string,
  ): Promise<{ user: AuthUser; sessionId: string } | null> {
    const tokenHash = hashToken(rawSessionToken);
    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!session || session.revokedAt !== null || session.expiresAt <= new Date()) {
      return null;
    }

    return {
      sessionId: session.id,
      user: {
        id: session.user.id,
        email: session.user.email,
        name: session.user.name,
        avatarUrl: session.user.avatarUrl,
      },
    };
  }

  async logout(userId: string, sessionId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.session.updateMany({
        where: { id: sessionId, ...this.policy.ownedBy(userId), revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.auditLog.create({
        data: withAuditContext({ userId, action: "auth.logout" }),
      });
    });
  }

  async logoutAll(userId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.session.updateMany({
        where: { ...this.policy.ownedBy(userId), revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.auditLog.create({
        data: withAuditContext({ userId, action: "auth.logout_all" }),
      });
    });
  }
}
