import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  Logger,
} from "@nestjs/common";
import { ThrottlerException } from "@nestjs/throttler";
import type Redis from "ioredis";
import type { AuthenticatedRequest } from "../auth/session";
import { REDIS_CLIENT } from "../health/redis.health";
import { SecurityEventsService } from "../observability/security-events.service";
import { clientFingerprint } from "../security/client-fingerprint";
import { incrementWithTtl } from "../security/redis-counter";
import { routeLabel } from "../security/route-label";

export const EXPORT_LIMIT_PER_USER = 5;
export const EXPORT_LIMIT_WINDOW_MS = 3_600_000;
const THROTTLER_NAME = "account-export";

@Injectable()
export class ExportLimitGuard implements CanActivate {
  private readonly logger = new Logger(ExportLimitGuard.name);

  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly securityEvents: SecurityEventsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const userId = req.user?.id;
    if (!userId) return true;

    let count: number;
    try {
      ({ count } = await incrementWithTtl(
        this.redis,
        `throttle:${THROTTLER_NAME}:${userId}`,
        EXPORT_LIMIT_WINDOW_MS,
      ));
    } catch (error) {
      this.logger.warn(
        { error: error instanceof Error ? error.message : String(error) },
        "account.export_limit_unavailable",
      );
      return true;
    }
    if (count <= EXPORT_LIMIT_PER_USER) return true;

    await this.securityEvents.report(
      "rate_limited",
      {
        route: routeLabel(context),
        ipHash: clientFingerprint(req).ipHash,
        throttler: THROTTLER_NAME,
      },
      `rate_limited.${THROTTLER_NAME}`,
    );
    throw new ThrottlerException();
  }
}
