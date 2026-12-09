import { Module } from "@nestjs/common";
import { HealthModule } from "../health/health.module";
import { PoliciesModule } from "../policies/policies.module";
import { AccountController } from "./account.controller";
import { AccountExportService } from "./account-export.service";
import { ExportLimitGuard } from "./export-limit.guard";

@Module({
  imports: [PoliciesModule, HealthModule],
  controllers: [AccountController],
  providers: [AccountExportService, ExportLimitGuard],
})
export class AccountModule {}
