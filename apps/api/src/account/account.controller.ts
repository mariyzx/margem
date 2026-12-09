import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Response } from "express";
import { dataExportFileName, deleteAccountSchema } from "@margem/shared";
import { type AuthenticatedRequest, SESSION_COOKIE_NAME } from "../auth/session";
import { AuditService } from "../observability/audit.service";
import { RequirePolicy } from "../policies/require-policy.decorator";
import { AccountExportService } from "./account-export.service";
import { AccountService } from "./account.service";
import { ExportLimitGuard } from "./export-limit.guard";

@Controller("me")
export class AccountController {
  constructor(
    private readonly accountService: AccountService,
    private readonly exporter: AccountExportService,
    private readonly audit: AuditService,
  ) {}

  @Get("export")
  @RequirePolicy("read", "user")
  @UseGuards(ExportLimitGuard)
  @Header("Cache-Control", "no-store")
  async export(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) res: Response) {
    const userId = req.user!.id;
    const data = await this.exporter.build(userId);
    await this.audit.record("account.exported", { userId, metadata: { version: data.version } });
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${dataExportFileName(new Date(data.exportedAt))}"`,
    );
    return JSON.stringify(data, null, 2);
  }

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
