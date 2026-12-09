import { type ArgumentsHost, Catch, type Provider } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import * as Sentry from "@sentry/nestjs";
import type { ErrorEvent } from "@sentry/nestjs";
import { SentryGlobalFilter } from "@sentry/nestjs/setup";
import { ServerMisconfiguredException } from "../common/server-misconfigured.exception";
import type { Env } from "../config/env";

const SENSITIVE_HEADERS = new Set([
  "authorization",
  "cookie",
  "set-cookie",
  "x-forwarded-for",
  "x-real-ip",
]);

export function scrubSentryEvent(event: ErrorEvent): ErrorEvent {
  if (event.request?.headers) {
    const cleaned: Record<string, string> = {};
    for (const [key, value] of Object.entries(event.request.headers)) {
      if (!SENSITIVE_HEADERS.has(key.toLowerCase()) && typeof value === "string") {
        cleaned[key] = value;
      }
    }
    event.request.headers = cleaned;
  }

  if (event.request) {
    delete event.request.cookies;
    delete event.request.data;
  }

  if (event.user) {
    delete event.user.email;
    delete event.user.ip_address;
  }

  return event;
}

export function initApiSentry(env: Env): void {
  if (!env.SENTRY_DSN) {
    return;
  }

  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    release: env.APP_VERSION,
    beforeSend(event) {
      return scrubSentryEvent(event);
    },
  });
}

@Catch()
export class MargemSentryFilter extends SentryGlobalFilter {
  override catch(exception: unknown, host: ArgumentsHost): void {
    if (exception instanceof ServerMisconfiguredException) {
      Sentry.captureException(exception, {
        mechanism: { handled: false, type: "auto.http.nestjs.global_filter" },
      });
    }
    return super.catch(exception, host);
  }
}

export const sentryExceptionFilter: Provider = {
  provide: APP_FILTER,
  useClass: MargemSentryFilter,
};

export function captureIngestFailure(
  error: Error,
  context: { queue: string; sourceId: string; reason: string },
): void {
  Sentry.captureException(error, {
    tags: { queue: context.queue, "ingest.reason": context.reason },
    contexts: { source: { sourceId: context.sourceId } },
  });
}

export type AccountCleanupFailureStage = "queue_unavailable" | "retry_exhausted";

export function captureAccountCleanupFailure(
  error: Error,
  context: { stage: AccountCleanupFailureStage; storageKeys: number; notebookIds: number },
): void {
  Sentry.captureException(error, {
    tags: { "account_cleanup.stage": context.stage },
    contexts: {
      account_cleanup: { storageKeys: context.storageKeys, notebookIds: context.notebookIds },
    },
  });
}
