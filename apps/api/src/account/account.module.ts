import { Module } from "@nestjs/common";
import { HealthModule } from "../health/health.module";
import { PoliciesModule } from "../policies/policies.module";
import { SearchModule } from "../search/search.module";
import { SourcesModule } from "../sources/sources.module";
import { AccountCleanupQueue } from "./account-cleanup.queue";
import { AccountController } from "./account.controller";
import { AccountExportService } from "./account-export.service";
import { AccountService } from "./account.service";
import { ExportLimitGuard } from "./export-limit.guard";

@Module({
  imports: [PoliciesModule, HealthModule, SearchModule, SourcesModule],
  controllers: [AccountController],
  providers: [AccountService, AccountCleanupQueue, AccountExportService, ExportLimitGuard],
})
export class AccountModule {}
