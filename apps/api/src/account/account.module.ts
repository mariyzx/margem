import { Module } from "@nestjs/common";
import { SearchModule } from "../search/search.module";
import { SourcesModule } from "../sources/sources.module";
import { AccountCleanupQueue } from "./account-cleanup.queue";
import { AccountController } from "./account.controller";
import { AccountService } from "./account.service";

@Module({
  imports: [SearchModule, SourcesModule],
  controllers: [AccountController],
  providers: [AccountService, AccountCleanupQueue],
})
export class AccountModule {}
