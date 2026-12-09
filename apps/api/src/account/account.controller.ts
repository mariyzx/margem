import { BadRequestException, Body, Controller, Delete, HttpCode, Req, Res } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Response } from "express";
import { deleteAccountSchema } from "@margem/shared";
import { type AuthenticatedRequest, SESSION_COOKIE_NAME } from "../auth/session";
import { RequirePolicy } from "../policies/require-policy.decorator";
import { AccountService } from "./account.service";

@Controller("me")
export class AccountController {
  constructor(private readonly accountService: AccountService) {}

  @Delete()
  @HttpCode(200)
  @RequirePolicy("delete", "user")
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  async deleteAccount(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = deleteAccountSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    await this.accountService.deleteAccount(req.user!.id, parsed.data.confirmation);
    res.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
    return { ok: true };
  }
}
