import { Controller, Get, Header, Req, Res, UseGuards } from "@nestjs/common";
import { dataExportFileName } from "@margem/shared";
import type { Response } from "express";
import type { AuthenticatedRequest } from "../auth/session";
import { AuditService } from "../observability/audit.service";
import { RequirePolicy } from "../policies/require-policy.decorator";
import { AccountExportService } from "./account-export.service";
import { ExportLimitGuard } from "./export-limit.guard";

@Controller("me")
export class AccountController {
  constructor(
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
}
