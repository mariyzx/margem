import { Module } from "@nestjs/common";
import { AiModule } from "../ai/ai.module";
import { PoliciesModule } from "../policies/policies.module";
import { SearchModule } from "../search/search.module";
import { AskNotebookService } from "./ask-notebook.service";
import { PracticeService } from "./practice.service";
import { StudioController } from "./studio.controller";
import { StudioNotebooksService } from "./studio-notebooks.service";
import { StudioOverviewService } from "./studio-overview.service";
import { StudioSessionService } from "./studio-session.service";

@Module({
  imports: [PoliciesModule, AiModule, SearchModule],
  controllers: [StudioController],
  providers: [
    PracticeService,
    AskNotebookService,
    StudioNotebooksService,
    StudioOverviewService,
    StudioSessionService,
  ],
})
export class StudioModule {}
