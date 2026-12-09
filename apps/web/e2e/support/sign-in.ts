import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { type BrowserContext, expect, type Page } from "@playwright/test";
import { Client } from "pg";

const API_URL = process.env.API_URL ?? "http://localhost:3001";
const SESSION_COOKIE_NAME = "margem_session";
const DAY_MS = 24 * 60 * 60 * 1000;

function envFromFile(): Record<string, string | undefined> {
  const file = process.env.E2E_ENV_FILE
    ? resolve(process.env.E2E_ENV_FILE)
    : resolve(process.cwd(), "../../.env");
  return existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
}

function setting(name: string): string | undefined {
  return process.env[name] ?? envFromFile()[name];
}

export async function seedSession(email: string): Promise<{ token: string; expiresAt: Date }> {
  const databaseUrl = setting("DATABASE_URL");
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required to seed an E2E session");
  }
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const ttlDays = Number(setting("SESSION_TTL_DAYS") ?? 14);
  const expiresAt = new Date(Date.now() + ttlDays * DAY_MS);

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const user = await client.query<{ id: string }>(
      `INSERT INTO "User" ("id", "email", "createdAt", "updatedAt")
       VALUES ($1, $2, now(), now())
       ON CONFLICT ("email") DO UPDATE SET "updatedAt" = now()
       RETURNING "id"`,
      [randomUUID(), email.toLowerCase()],
    );
    await client.query(
      `INSERT INTO "Session" ("id", "userId", "tokenHash", "expiresAt", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, now(), now())`,
      [randomUUID(), user.rows[0]!.id, tokenHash, expiresAt],
    );
  } finally {
    await client.end();
  }
  return { token, expiresAt };
}

export async function addSessionCookie(context: BrowserContext, email: string): Promise<void> {
  const { token, expiresAt } = await seedSession(email);
  await context.addCookies([
    {
      name: SESSION_COOKIE_NAME,
      value: token,
      domain: new URL(API_URL).hostname,
      path: "/",
      expires: Math.floor(expiresAt.getTime() / 1000),
      httpOnly: true,
      secure: false,
      sameSite: "Lax",
    },
  ]);
}

export async function signIn(page: Page, prefix: string): Promise<string> {
  const email = `${prefix}-${Date.now()}@margem.local`;
  await addSessionCookie(page.context(), email);
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText(email)).toBeVisible({ timeout: 30_000 });
  return email;
}
