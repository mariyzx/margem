import { Module } from "@nestjs/common";
import { PoliciesModule } from "../policies/policies.module";
import { AccountController } from "./account.controller";
import { AccountExportService } from "./account-export.service";

@Module({
  imports: [PoliciesModule],
  controllers: [AccountController],
  providers: [AccountExportService],
})
export class AccountModule {}
