import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import type { NextFunction, Request, Response } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { PolicyGuard } from "../policies/policy.guard";
import { PolicyService } from "../policies/policy.service";
import type { AuthenticatedUser } from "../policies/policy.types";
import { AskNotebookService } from "./ask-notebook.service";
import { PracticeService } from "./practice.service";
import { StudioController } from "./studio.controller";
import { StudioNotebooksService } from "./studio-notebooks.service";
import { StudioOverviewService } from "./studio-overview.service";
import { StudioSessionService } from "./studio-session.service";

type RequestWithUser = Request & { user?: AuthenticatedUser };

async function createApp() {
  const summary = vi.fn(async (userId: string) => ({
    notebooks: [
      { id: `nb-${userId}`, sources: 0, practices: 0, reviewItems: 0, mastered: 0, mastery: null },
    ],
  }));
  const moduleRef = await Test.createTestingModule({
    controllers: [StudioController],
    providers: [
      PolicyService,
      { provide: APP_GUARD, useClass: PolicyGuard },
      { provide: StudioNotebooksService, useValue: { summary } },
      { provide: StudioOverviewService, useValue: {} },
      { provide: StudioSessionService, useValue: {} },
      { provide: PracticeService, useValue: {} },
      { provide: AskNotebookService, useValue: {} },
    ],
  }).compile();
  const app = moduleRef.createNestApplication();
  app.use((req: RequestWithUser, _res: Response, next: NextFunction) => {
    const userId = req.headers["x-test-user"];
    if (typeof userId === "string" && userId.length > 0) {
      req.user = { id: userId, email: `${userId}@margem.local` };
    }
    next();
  });
  await app.init();
  return { app, summary };
}

describe("GET /studio", () => {
  it("rejects a request without a session", async () => {
    const { app, summary } = await createApp();
    await request(app.getHttpServer()).get("/studio").expect(401);
    expect(summary).not.toHaveBeenCalled();
    await app.close();
  });

  it("returns only the signed-in person's summary", async () => {
    const { app, summary } = await createApp();
    const res = await request(app.getHttpServer())
      .get("/studio")
      .set("x-test-user", "user-a")
      .expect(200);
    expect(summary).toHaveBeenCalledWith("user-a");
    expect(res.body.notebooks.map((nb: { id: string }) => nb.id)).toEqual(["nb-user-a"]);
    await app.close();
  });
});
