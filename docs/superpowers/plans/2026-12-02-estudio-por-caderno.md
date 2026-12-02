# Estúdio com a lista de cadernos: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o item "Estúdio" da barra abre `/estudio`, uma lista com um cartão por caderno (domínio e contagens), e cada cartão leva ao Estúdio do caderno, que continua igual.

**Architecture:** a API ganha `GET /studio`, que devolve números por caderno calculados com a mesma regra do Estúdio de um caderno. A parte que junta práticas, perguntas e últimas avaliações por fonte sai de `StudioOverviewService` e vira uma função usada pelas duas rotas. A web monta os cartões a partir da lista de cadernos que a barra já carrega, completa com o resumo e troca o link da barra para `/estudio`.

**Tech Stack:** NestJS + Prisma (API), Zod em `packages/shared`, Next.js App Router + React + Tailwind v4 (web), Vitest + Testing Library, Supertest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-02-estudio-por-caderno-design.md`. Leia a spec inteira antes de começar qualquer tarefa.

## Global Constraints

- Rode todos os comandos a partir do worktree `/home/mari/projects/margem/.claude/worktrees/studio-notebooks`. Nunca use `git stash`.
- Não deixe comentários no código: nada de `//`, JSDoc ou `TODO`. Explicações vão para a conversa ou para `docs/`.
- Interface em português do Brasil, com os textos em `apps/web/src/messages/pt-br.ts`. Código, identificadores e mensagens de commit em inglês.
- TDD: escreva o teste, rode e veja falhar pelo motivo certo, implemente e rode de novo.
- Todo acesso a dado confere o dono no back (regra 8 do AGENTS). Toda rota que recebe `@Req()` declara `@RequirePolicy`. O `PolicyGuard` deixa passar rotas sem esse decorator, e `route-session-coverage.spec.ts` confere isso.
- O domínio do caderno é a soma dos dominados ÷ a soma dos itens, calculada só por `masteryOf` (`apps/api/src/studio/mastery.ts`).
- Acessibilidade: foco visível, nome acessível nos links e `prefers-reduced-motion` respeitado. Use as classes `motion-reduce:` do `SourceCard`.
- Use só tokens do design system (`bg-paper`, `bg-margin`, `text-ink`, `text-ink-muted`, `border-margin-rule` e assim por diante). Nada de cor solta.
- Adicione ao commit só os caminhos da tarefa, sem `git add -A`, porque há um `.maestri/` não versionado. Se aparecer `index.lock`, espere alguns segundos e tente de novo.
- Este worktree tem o próprio `apps/web/.next`, então um `next build` aqui não quebra o `pnpm dev` da Mari no checkout principal. A porta 3000, porém, é compartilhada: antes de subir qualquer servidor, confira com `ss -ltnp | grep :3000`. Se estiver ocupada, pare e avise o controlador.

---

## Mapa de arquivos

| Arquivo | Tarefa | Responsabilidade |
| --- | --- | --- |
| `packages/shared/src/studio.ts` | 1 | schemas `studioNotebookSummarySchema` e `studioNotebooksSchema` |
| `apps/api/src/studio/source-ratings.ts` (novo) | 1 | práticas aprovadas e últimas avaliações por fonte, para vários cadernos |
| `apps/api/src/studio/studio-overview.service.ts` | 1 | passa a usar `sourceRatings` |
| `apps/api/src/studio/studio-notebooks.service.ts` (novo) | 1 | resumo por caderno |
| `apps/api/src/studio/studio.controller.ts`, `studio.module.ts` | 1 | rota `GET /studio` |
| `docs/decisoes/019-estudio-lista-de-cadernos.md` (novo), ADR-018, README, docs 02 e 03 | 2 | documentação |
| `apps/web/src/components/notebook-colors.ts` (novo) | 3 | mapa de cor da bolinha, hoje duplicado |
| `apps/web/src/components/studio/notebook-list-rules.ts` (novo) | 3 | regras puras dos cartões |
| `apps/web/src/components/studio/notebook-card.tsx` (novo) | 3 | cartão de caderno |
| `apps/web/src/app/(app)/estudio/page.tsx` (novo) | 3 | tela `/estudio` |
| `apps/web/src/lib/api.ts`, `messages/pt-br.ts` | 3 | `fetchStudioNotebooks` e textos |
| `shell-context.tsx`, `notebook-sidebar.tsx`, `app-shell.tsx`, `estudio/[notebookId]/page.tsx` | 4 | navegação |
| `apps/web/e2e/*.spec.ts` | 5 | E2E |

Ordem: as tarefas 1 e 2 podem rodar em paralelo. A 3 depende da 1, a 4 depende da 3 e a 5 depende da 4.

---

### Task 1: API `GET /studio` com o resumo por caderno

**Files:**
- Modify: `packages/shared/src/studio.ts` (no fim do arquivo)
- Create: `apps/api/src/studio/source-ratings.ts`
- Modify: `apps/api/src/studio/studio-overview.service.ts`
- Modify: `apps/api/src/studio/studio-overview.spec.ts` (só a expectativa do filtro `notebookId`)
- Create: `apps/api/src/studio/studio-notebooks.service.ts`
- Create: `apps/api/src/studio/studio-notebooks.spec.ts`
- Create: `apps/api/src/studio/studio-notebooks.controller.spec.ts`
- Modify: `apps/api/src/studio/studio.controller.ts`, `apps/api/src/studio/studio.module.ts`

**Interfaces:**
- Produces (shared): `studioNotebookSummarySchema`, `StudioNotebookSummaryDto = { id: string; sources: number; practices: number; reviewItems: number; mastered: number; mastery: number | null }`, `studioNotebooksSchema`, `StudioNotebooksDto = { notebooks: StudioNotebookSummaryDto[] }`. Exportados pelo índice de `@margem/shared`, como os outros schemas de `studio.ts`. Confira se `packages/shared/src/index.ts` reexporta `./studio` com `export *`. Se a exportação for nomeada, inclua os novos nomes.
- Produces (API): `GET /studio` → `StudioNotebooksDto`. Sem sessão, devolve 401.

- [ ] **Step 1: Schemas em `packages/shared/src/studio.ts`**

Adicione no fim do arquivo:

```ts
export const studioNotebookSummarySchema = z.object({
  id: z.string(),
  sources: z.number().int().nonnegative(),
  practices: z.number().int().nonnegative(),
  reviewItems: z.number().int().nonnegative(),
  mastered: z.number().int().nonnegative(),
  mastery: z.number().int().min(0).max(100).nullable(),
});
export type StudioNotebookSummaryDto = z.infer<typeof studioNotebookSummarySchema>;

export const studioNotebooksSchema = z.object({
  notebooks: z.array(studioNotebookSummarySchema),
});
export type StudioNotebooksDto = z.infer<typeof studioNotebooksSchema>;
```

Rode `pnpm --filter @margem/shared build` (ou o script de build que existir em `packages/shared/package.json`). Depois rode `pnpm --filter @margem/shared typecheck`. Esperado: sem erro.

- [ ] **Step 2: Teste do serviço, que precisa falhar**

Crie `apps/api/src/studio/studio-notebooks.spec.ts`. O dublê de Prisma segue o padrão de `studio-overview.spec.ts`: um `vi.fn` por tabela, filtrando pelo `where` recebido, para que o teste de dono seja real.

```ts
import { describe, expect, it, vi } from "vitest";
import type { PrismaService } from "../prisma/prisma.service";
import { StudioNotebooksService } from "./studio-notebooks.service";
import { StudioOverviewService } from "./studio-overview.service";

const NOW = new Date("2026-12-02T12:00:00Z");

const NOTEBOOKS = [
  { id: "nb1", name: "Sistemas", ownerId: "user-a", deletedAt: null },
  { id: "nb2", name: "Vazio", ownerId: "user-a", deletedAt: null },
  { id: "nb3", name: "Apagado", ownerId: "user-a", deletedAt: NOW },
  { id: "nb4", name: "De outra pessoa", ownerId: "user-b", deletedAt: null },
];
const SOURCES = [
  { id: "s1", notebookId: "nb1", title: "Grande", type: "file", status: "ready", createdAt: NOW, deletedAt: null },
  { id: "s2", notebookId: "nb1", title: "Pequena", type: "text", status: "ready", createdAt: NOW, deletedAt: null },
  { id: "s3", notebookId: "nb1", title: "Sem itens", type: "link", status: "processing", createdAt: NOW, deletedAt: null },
  { id: "s4", notebookId: "nb1", title: "Apagada", type: "text", status: "ready", createdAt: NOW, deletedAt: NOW },
  { id: "s5", notebookId: "nb4", title: "Alheia", type: "text", status: "ready", createdAt: NOW, deletedAt: null },
];
const PRACTICES = [
  { id: "p1", notebookId: "nb1", sourceId: "s1", kind: "quiz" },
  { id: "p2", notebookId: "nb1", sourceId: "s1", kind: "quiz" },
  { id: "p3", notebookId: "nb1", sourceId: "s1", kind: "cloze" },
  { id: "p4", notebookId: "nb1", sourceId: "s1", kind: "why" },
  { id: "p5", notebookId: "nb1", sourceId: "s2", kind: "quiz" },
  { id: "p9", notebookId: "nb4", sourceId: "s5", kind: "quiz" },
];
const REVIEW_ITEMS = [
  { id: "r1", kind: "practice", refId: "p1" },
  { id: "r2", kind: "practice", refId: "p2" },
  { id: "r3", kind: "practice", refId: "p3" },
  { id: "r4", kind: "practice", refId: "p4" },
  { id: "r5", kind: "practice", refId: "p5" },
];
const RATINGS = [
  { reviewItemId: "r1", rating: "easy" },
  { reviewItemId: "r2", rating: "hard" },
  { reviewItemId: "r3", rating: "easy" },
  { reviewItemId: "r5", rating: "again" },
];

type Where = Record<string, unknown>;
const matchesIn = (value: unknown, filter: unknown) =>
  typeof filter === "object" && filter !== null && "in" in filter
    ? (filter as { in: unknown[] }).in.includes(value)
    : value === filter;

function setup() {
  const prisma = {
    notebook: {
      findMany: vi.fn(async ({ where }: { where: Where }) =>
        NOTEBOOKS.filter((nb) => nb.ownerId === where.ownerId && nb.deletedAt === null).map(
          ({ id }) => ({ id }),
        ),
      ),
      findFirst: vi.fn(async ({ where }: { where: Where }) => {
        const nb = NOTEBOOKS.find(
          (item) => item.id === where.id && item.ownerId === where.ownerId && item.deletedAt === null,
        );
        return nb ? { id: nb.id, name: nb.name } : null;
      }),
    },
    source: {
      findMany: vi.fn(async ({ where }: { where: Where }) =>
        SOURCES.filter(
          (source) => matchesIn(source.notebookId, where.notebookId) && source.deletedAt === null,
        ),
      ),
    },
    practiceItem: {
      findMany: vi.fn(async ({ where }: { where: Where }) =>
        PRACTICES.filter(
          (p) => matchesIn(p.notebookId, where.notebookId) && matchesIn(p.sourceId, where.sourceId),
        ),
      ),
    },
    note: { findMany: vi.fn(async (_args: unknown) => []) },
    question: { findMany: vi.fn(async (_args: unknown) => []) },
    reviewItem: { findMany: vi.fn(async (_args: unknown) => REVIEW_ITEMS) },
    $queryRaw: vi.fn(async (..._args: unknown[]) => RATINGS),
  };
  const asPrisma = prisma as unknown as PrismaService;
  return {
    prisma,
    service: new StudioNotebooksService(asPrisma),
    overview: new StudioOverviewService(asPrisma),
  };
}

describe("StudioNotebooksService", () => {
  it("sums mastered and review items across sources instead of averaging percentages", async () => {
    const { service } = setup();
    const { notebooks } = await service.summary("user-a");
    expect(notebooks.find((nb) => nb.id === "nb1")).toEqual({
      id: "nb1",
      sources: 3,
      practices: 5,
      reviewItems: 5,
      mastered: 3,
      mastery: 60,
    });
  });

  it("returns a notebook without sources with zeros and no mastery", async () => {
    const { service } = setup();
    const { notebooks } = await service.summary("user-a");
    expect(notebooks.find((nb) => nb.id === "nb2")).toEqual({
      id: "nb2",
      sources: 0,
      practices: 0,
      reviewItems: 0,
      mastered: 0,
      mastery: null,
    });
  });

  it("never returns deleted notebooks or another person's notebooks", async () => {
    const { service, prisma } = setup();
    const { notebooks } = await service.summary("user-a");
    expect(notebooks.map((nb) => nb.id).sort()).toEqual(["nb1", "nb2"]);
    expect(prisma.notebook.findMany.mock.calls[0]![0]).toMatchObject({
      where: { ownerId: "user-a", deletedAt: null },
    });
    const other = await service.summary("user-b");
    expect(other.notebooks.map((nb) => nb.id)).toEqual(["nb4"]);
  });

  it("matches the sum of the sources in the notebook overview", async () => {
    const { service, overview } = setup();
    const { notebooks } = await service.summary("user-a");
    const { sources } = await overview.overview("user-a", "nb1");
    const summary = notebooks.find((nb) => nb.id === "nb1")!;
    expect(summary.sources).toBe(sources.length);
    expect(summary.reviewItems).toBe(sources.reduce((sum, s) => sum + s.reviewItems, 0));
    expect(summary.mastered).toBe(sources.reduce((sum, s) => sum + s.mastered, 0));
    expect(summary.practices).toBe(
      sources.reduce((sum, s) => sum + s.decks.reduce((n, d) => n + d.count, 0), 0),
    );
  });

  it("reads everything in batches, not one query per notebook", async () => {
    const { service, prisma } = setup();
    await service.summary("user-a");
    expect(prisma.source.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.practiceItem.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.reviewItem.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });
});
```

Conta esperada em nb1: s1 tem 4 itens, 3 dominados (r1 easy, r2 hard, r3 easy, r4 sem avaliação), ou 75%. s2 tem 1 item e 0 dominados (r5 again), ou 0%. A média das porcentagens daria 38%. A soma dá 3/5 = 60%.

Run: `pnpm --filter @margem/api exec vitest run src/studio/studio-notebooks.spec.ts`
Expected: FAIL, porque `./studio-notebooks.service` não existe.

- [ ] **Step 3: Extrair `sourceRatings`**

Crie `apps/api/src/studio/source-ratings.ts` com a lógica que hoje está em `StudioOverviewService.overview` (práticas, notas, perguntas e `lastRatingsBySource`). A diferença é que ela recebe uma lista de cadernos:

```ts
import type { PracticeKind } from "@margem/shared";
import type { ReviewKind, ReviewRating } from "@prisma/client";
import type { PrismaService } from "../prisma/prisma.service";
import { lastRatings } from "./last-ratings";

export interface SourcePractice {
  id: string;
  sourceId: string;
  kind: PracticeKind;
}

export interface SourceRatings {
  practices: SourcePractice[];
  ratingsBySource: Map<string, Array<ReviewRating | undefined>>;
}

export async function sourceRatings(
  prisma: PrismaService,
  userId: string,
  notebookIds: string[],
  sourceIds: string[],
): Promise<SourceRatings> {
  if (notebookIds.length === 0 || sourceIds.length === 0) {
    return { practices: [], ratingsBySource: new Map() };
  }
  const [practices, notes] = await Promise.all([
    prisma.practiceItem.findMany({
      where: {
        notebookId: { in: notebookIds },
        sourceId: { in: sourceIds },
        status: "approved",
        deletedAt: null,
      },
      select: { id: true, sourceId: true, kind: true },
    }),
    prisma.note.findMany({
      where: {
        notebookId: { in: notebookIds },
        authorId: userId,
        deletedAt: null,
        sourceId: { in: sourceIds },
      },
      select: { id: true, sourceId: true },
    }),
  ]);
  const questions =
    notes.length === 0
      ? []
      : await prisma.question.findMany({
          where: { noteId: { in: notes.map((note) => note.id) }, status: "approved", deletedAt: null },
          select: { id: true, noteId: true },
        });

  const sourceByNote = new Map(notes.map((note) => [note.id, note.sourceId!]));
  const sourceByRef = new Map<string, string>();
  for (const practice of practices) sourceByRef.set(refKey("practice", practice.id), practice.sourceId);
  for (const question of questions) {
    const sourceId = sourceByNote.get(question.noteId);
    if (sourceId) sourceByRef.set(refKey("question", question.id), sourceId);
  }

  const byKind: Array<{ kind: ReviewKind; refId: { in: string[] } }> = [];
  if (practices.length > 0) byKind.push({ kind: "practice", refId: { in: practices.map((p) => p.id) } });
  if (questions.length > 0) byKind.push({ kind: "question", refId: { in: questions.map((q) => q.id) } });
  if (byKind.length === 0) return { practices, ratingsBySource: new Map() };

  const items = await prisma.reviewItem.findMany({
    where: { userId, deletedAt: null, archivedAt: null, OR: byKind },
    select: { id: true, kind: true, refId: true },
  });
  const lastRatingByItem = await lastRatings(prisma, items.map((item) => item.id));

  const ratingsBySource = new Map<string, Array<ReviewRating | undefined>>();
  for (const item of items) {
    const sourceId = sourceByRef.get(refKey(item.kind, item.refId));
    if (!sourceId) continue;
    const ratings = ratingsBySource.get(sourceId) ?? [];
    ratings.push(lastRatingByItem.get(item.id));
    ratingsBySource.set(sourceId, ratings);
  }
  return { practices, ratingsBySource };
}

function refKey(kind: ReviewKind, refId: string): string {
  return `${kind}:${refId}`;
}
```

Os tipos de `kind` vindos do Prisma podem não bater com `PracticeKind`. Se o typecheck reclamar, use o tipo do Prisma (`PracticeKind` de `@prisma/client`, se existir) em `SourcePractice` ou faça o mesmo cast que o serviço atual faz implicitamente. Não use `any`.

- [ ] **Step 4: `StudioOverviewService` passa a usar `sourceRatings`**

Em `studio-overview.service.ts`, troque o bloco que vai de `const [practices, notes] = ...` até `lastRatingsBySource` por:

```ts
const { practices, ratingsBySource } = await sourceRatings(
  this.prisma,
  userId,
  [notebookId],
  sources.map((source) => source.id),
);
```

Use `ratingsBySource.get(source.id) ?? []` no `masteryOf`. Apague o método privado `lastRatingsBySource` e a função `refKey` do arquivo, que agora ficam em `source-ratings.ts`. Remova também os imports que sobrarem.

Em `studio-overview.spec.ts`, a única mudança permitida é o filtro do caderno, que vira lista. Nas expectativas de `practiceItem.findMany` e `note.findMany`, troque `notebookId: "nb1"` por `notebookId: { in: ["nb1"] }`. O resto do arquivo não muda.

Run: `pnpm --filter @margem/api exec vitest run src/studio/studio-overview.spec.ts`
Expected: PASS (3 testes).

- [ ] **Step 5: `StudioNotebooksService`**

Crie `apps/api/src/studio/studio-notebooks.service.ts`:

```ts
import { Injectable } from "@nestjs/common";
import type { StudioNotebooksDto } from "@margem/shared";
import { PrismaService } from "../prisma/prisma.service";
import { masteryOf } from "./mastery";
import { sourceRatings } from "./source-ratings";

@Injectable()
export class StudioNotebooksService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(userId: string): Promise<StudioNotebooksDto> {
    const notebooks = await this.prisma.notebook.findMany({
      where: { ownerId: userId, deletedAt: null },
      select: { id: true },
    });
    if (notebooks.length === 0) return { notebooks: [] };
    const notebookIds = notebooks.map((notebook) => notebook.id);

    const sources = await this.prisma.source.findMany({
      where: { notebookId: { in: notebookIds }, deletedAt: null },
      select: { id: true, notebookId: true },
    });
    const { practices, ratingsBySource } = await sourceRatings(
      this.prisma,
      userId,
      notebookIds,
      sources.map((source) => source.id),
    );

    return {
      notebooks: notebooks.map(({ id }) => {
        const sourceIds = new Set(
          sources.filter((source) => source.notebookId === id).map((source) => source.id),
        );
        const ratings = [...sourceIds].flatMap((sourceId) => ratingsBySource.get(sourceId) ?? []);
        return {
          id,
          sources: sourceIds.size,
          practices: practices.filter((practice) => sourceIds.has(practice.sourceId)).length,
          ...masteryOf(ratings),
        };
      }),
    };
  }
}
```

Run: `pnpm --filter @margem/api exec vitest run src/studio/studio-notebooks.spec.ts`
Expected: PASS (5 testes).

- [ ] **Step 6: Teste da rota, que precisa falhar**

Crie `apps/api/src/studio/studio-notebooks.controller.spec.ts`. O padrão vem de `apps/api/src/policies/policy.spec.ts`: `PolicyGuard` como `APP_GUARD` e um middleware que põe `req.user` a partir do cabeçalho `x-test-user`.

```ts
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
    notebooks: [{ id: `nb-${userId}`, sources: 0, practices: 0, reviewItems: 0, mastered: 0, mastery: null }],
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
    const res = await request(app.getHttpServer()).get("/studio").set("x-test-user", "user-a").expect(200);
    expect(summary).toHaveBeenCalledWith("user-a");
    expect(res.body.notebooks.map((nb: { id: string }) => nb.id)).toEqual(["nb-user-a"]);
    await app.close();
  });
});
```

Run: `pnpm --filter @margem/api exec vitest run src/studio/studio-notebooks.controller.spec.ts`
Expected: FAIL, porque o `StudioController` não recebe `StudioNotebooksService` e não tem `/studio` (404).

- [ ] **Step 7: Rota e módulo**

Em `studio.controller.ts`, injete `private readonly studioNotebooks: StudioNotebooksService` no construtor e adicione a rota:

```ts
@Get("studio")
@RequirePolicy("read", "notebook")
notebooks(@Req() req: AuthenticatedRequest) {
  return this.studioNotebooks.summary(req.user!.id);
}
```

Em `studio.module.ts`, adicione `StudioNotebooksService` aos `providers`.

Run: `pnpm --filter @margem/api exec vitest run src/studio src/security`
Expected: PASS, incluindo `route-session-coverage.spec.ts`.

- [ ] **Step 8: Checks e commit**

Run: `pnpm --filter @margem/api test && pnpm --filter @margem/api typecheck && pnpm --filter @margem/api lint && pnpm --filter @margem/shared typecheck`
Expected: tudo verde.

```bash
git add packages/shared/src/studio.ts apps/api/src/studio/source-ratings.ts apps/api/src/studio/studio-overview.service.ts apps/api/src/studio/studio-overview.spec.ts apps/api/src/studio/studio-notebooks.service.ts apps/api/src/studio/studio-notebooks.spec.ts apps/api/src/studio/studio-notebooks.controller.spec.ts apps/api/src/studio/studio.controller.ts apps/api/src/studio/studio.module.ts
git commit -m "feat(api): add the studio notebook summary"
```

Se o build do shared gerar arquivos versionados (por exemplo, `dist/` não ignorado), confira o `git status` e inclua só o que já era versionado antes.

---

### Task 2: Documentação (ADR-019 e docs)

**Files:**
- Create: `docs/decisoes/019-estudio-lista-de-cadernos.md`
- Modify: `docs/decisoes/018-barra-em-todas-as-telas.md`, `docs/decisoes/README.md`, `docs/02-funcionalidades.md`, `docs/03-jornada-e-telas.md`

**Interfaces:** nenhuma de código. Os textos têm que bater com a spec.

- [ ] **Step 1: ADR-019**

Crie `docs/decisoes/019-estudio-lista-de-cadernos.md` no formato das outras ADRs (veja a 006 e a 018), com:
- **Status:** Aceita. **Data:** 2026-12-02.
- **Contexto:** o item "Estúdio do caderno" abria o caderno atual, que a pessoa não via nem escolhia. Com vários cadernos, ela não sabia de qual caderno era o material. Mari propôs separar por caderno dentro do Estúdio.
- **Decisão:** as cinco decisões da seção "Decisões" da spec, mais o `GET /studio` e a regra de domínio do caderno (soma ÷ soma).
- **Alternativas:** um seletor de caderno no topo da tela atual (a escolha fica visível, mas a tela ainda abre num caderno implícito); tudo junto, agrupado por caderno, com a sessão guiada misturando cadernos (maior, muda a API, "Ler e praticar" e "Pergunte ao caderno"; fica para depois); voltar ao último caderno do Estúdio ao clicar na barra (economiza um clique, mas traz de volta um estado escondido); o Estúdio dentro de cada caderno (já descartado na ADR-018).
- **Consequências:** um clique a mais para entrar no Estúdio de um caderno; o caderno atual continua valendo para a busca e o "+"; o estado do Estúdio de um caderno se perde ao voltar para a lista, como antes; o resumo considera só os cadernos de que a pessoa é dona.

- [ ] **Step 2: ADR-018 e índice**

Na ADR-018, logo abaixo de `- **Data:** 2026-12-01`, adicione a linha `- **Decisão 8 substituída pela [ADR-019](019-estudio-lista-de-cadernos.md).**`. Não mude o resto do texto da ADR-018: o README das decisões proíbe editar uma decisão antiga para mudá-la.

Em `docs/decisoes/README.md`, mude o status da linha 018 para `Aceita; decisão 8 substituída por 019` e adicione:

```
| [019](019-estudio-lista-de-cadernos.md) | Estúdio abre a lista de cadernos | Aceita |
```

- [ ] **Step 3: docs 02 e 03**

Em `docs/02-funcionalidades.md`:
- Na linha 21, onde está "A mesma barra aparece na nota, no Estúdio...", acrescente: `O item "Estúdio" da barra abre /estudio, a lista de cadernos (ADR-019).`
- No começo da §7, antes de "Três modos na mesma tela", adicione um parágrafo "**Lista de cadernos (`/estudio`)**" com: um cartão por caderno na ordem da barra; "Você domina X%", com a regra da soma ÷ soma; "N fontes · M práticas"; o caderno sem material apagado, com "Ainda sem material"; e o clique no cartão abrindo os três modos daquele caderno, com "Estúdio / <caderno>" no topo.

Em `docs/03-jornada-e-telas.md`:
- Na linha 23, acrescente que o Estúdio abre em `/estudio` (lista) e `/estudio/<id>` (um caderno).
- Na tabela de telas, perto da linha 31, adicione a linha `| Estúdio: lista de cadernos | `EstudioCadernos` | spec 2026-12-02 |`, seguindo as colunas da tabela.

- [ ] **Step 4: Commit**

```bash
git add docs/decisoes/019-estudio-lista-de-cadernos.md docs/decisoes/018-barra-em-todas-as-telas.md docs/decisoes/README.md docs/02-funcionalidades.md docs/03-jornada-e-telas.md
git commit -m "docs: ADR-019, the studio opens the notebook list"
```

---

### Task 3: Web, tela `/estudio` com os cartões

**Files:**
- Create: `apps/web/src/components/notebook-colors.ts`
- Modify: `apps/web/src/components/notebook-sidebar.tsx:39-45`, `apps/web/src/components/notebook-form.tsx:9-15` (passam a importar o mapa)
- Modify: `apps/web/src/lib/api.ts` (depois de `fetchStudioOverview`)
- Modify: `apps/web/src/messages/pt-br.ts` (bloco `studio`)
- Create: `apps/web/src/components/studio/notebook-list-rules.ts` e `notebook-list-rules.test.ts`
- Create: `apps/web/src/components/studio/notebook-card.tsx` e `notebook-card.test.tsx`
- Create: `apps/web/src/app/(app)/estudio/page.tsx`
- Modify: `apps/web/src/app/(app)/screens.test.tsx` (casos da tela nova)

**Interfaces:**
- Consumes: `StudioNotebooksDto` e `StudioNotebookSummaryDto` de `@margem/shared` (Task 1); `useWorkspace()` → `{ status: "loading" | "ready" | "error", notebooks: NotebookDto[] }`; `NotebookDto` → `{ id, name, color: NotebookColor, ... }`.
- Produces:
  - `fetchStudioNotebooks(): Promise<StudioNotebooksDto>` em `lib/api.ts`.
  - `COLOR_DOT_CLASSES: Record<NotebookColor, string>` em `components/notebook-colors.ts`.
  - `notebookCards(notebooks: NotebookDto[], summary: SummaryState): NotebookCardModel[]` em `notebook-list-rules.ts`, com:
    - `type SummaryState = { status: "loading" } | { status: "error" } | { status: "ready"; notebooks: StudioNotebookSummaryDto[] }`
    - `type CardState = { kind: "loading" } | { kind: "unavailable" } | { kind: "empty" } | { kind: "ready"; mastery: number | null; sources: number; practices: number }`
    - `interface NotebookCardModel { id: string; name: string; color: NotebookColor; href: string; state: CardState }`
  - `<NotebookCard card={NotebookCardModel} />`.
  - Textos novos em `messages.studio`: `navLink: "Estúdio"`, `notebookCounts(sources, practices)`, `noMaterial`, `listLoadError` e `backToStudio`.
  - A rota `/estudio` com `h1` "Estúdio" e título da janela "Estúdio".

- [ ] **Step 1: Extrair o mapa de cores (refatoração, sem mudar comportamento)**

Crie `apps/web/src/components/notebook-colors.ts`:

```ts
import type { NotebookColor } from "@margem/shared";

export const COLOR_DOT_CLASSES: Record<NotebookColor, string> = {
  bic: "bg-bic",
  correct: "bg-correct",
  turma: "bg-turma",
  marker: "bg-marker",
  ink: "bg-ink",
};
```

Apague as cópias locais em `notebook-sidebar.tsx` e `notebook-form.tsx` e importe de `./notebook-colors`. Se o `NotebookColor` importado ficar sem uso num desses arquivos, remova o import.

Run: `pnpm --filter @margem/web exec vitest run src/components/notebook-sidebar.test.tsx src/components/notebook-form.test.tsx`
Expected: PASS. Se `notebook-form.test.tsx` não existir, rode só o da barra.

- [ ] **Step 2: Textos**

No bloco `studio` de `apps/web/src/messages/pt-br.ts`:
- `navLink: "Estúdio do caderno"` vira `navLink: "Estúdio"`.
- Adicione:

```ts
notebookCounts: (sources: number, practices: number) =>
  `${sources === 1 ? "1 fonte" : `${sources} fontes`} · ${practices === 1 ? "1 prática" : `${practices} práticas`}`,
noMaterial: "Ainda sem material",
listLoadError: "Não foi possível carregar o resumo dos cadernos. Confira a conexão e tente de novo.",
backToStudio: "Voltar ao Estúdio",
```

- [ ] **Step 3: Regras dos cartões, teste que precisa falhar**

Crie `apps/web/src/components/studio/notebook-list-rules.test.ts`:

```ts
import type { NotebookDto, StudioNotebookSummaryDto } from "@margem/shared";
import { describe, expect, it } from "vitest";
import { messages } from "../../messages/pt-br";
import { notebookCards } from "./notebook-list-rules";

const notebook = (id: string, name: string): NotebookDto =>
  ({ id, name, color: "bic" }) as NotebookDto;
const summary = (id: string, overrides: Partial<StudioNotebookSummaryDto> = {}): StudioNotebookSummaryDto => ({
  id,
  sources: 2,
  practices: 5,
  reviewItems: 4,
  mastered: 2,
  mastery: 50,
  ...overrides,
});

const sidebar = [notebook("nb2", "Redes"), notebook("nb1", "Sistemas"), notebook("nb 3", "Vazio")];

describe("notebookCards", () => {
  it("keeps the sidebar order and names, whatever order the summary comes in", () => {
    const cards = notebookCards(sidebar, {
      status: "ready",
      notebooks: [summary("nb1"), summary("nb 3", { sources: 0 }), summary("nb2")],
    });
    expect(cards.map((card) => card.name)).toEqual(["Redes", "Sistemas", "Vazio"]);
    expect(cards.map((card) => card.href)).toEqual(["/estudio/nb2", "/estudio/nb1", "/estudio/nb%203"]);
  });

  it("marks a notebook without sources as empty, even when it is missing from the summary", () => {
    const cards = notebookCards(sidebar, {
      status: "ready",
      notebooks: [summary("nb1", { sources: 0, practices: 0, reviewItems: 0, mastered: 0, mastery: null })],
    });
    expect(cards.find((card) => card.id === "nb1")!.state).toEqual({ kind: "empty" });
    expect(cards.find((card) => card.id === "nb2")!.state).toEqual({ kind: "empty" });
  });

  it("keeps a null mastery for a notebook with sources and no review items", () => {
    const [card] = notebookCards([sidebar[0]!], {
      status: "ready",
      notebooks: [summary("nb2", { reviewItems: 0, mastered: 0, mastery: null })],
    });
    expect(card!.state).toEqual({ kind: "ready", mastery: null, sources: 2, practices: 5 });
  });

  it("shows loading and unavailable states while the summary is not there", () => {
    expect(notebookCards(sidebar, { status: "loading" })[0]!.state).toEqual({ kind: "loading" });
    expect(notebookCards(sidebar, { status: "error" })[0]!.state).toEqual({ kind: "unavailable" });
  });

  it("writes the counts in singular and plural", () => {
    expect(messages.studio.notebookCounts(1, 1)).toBe("1 fonte · 1 prática");
    expect(messages.studio.notebookCounts(4, 0)).toBe("4 fontes · 0 práticas");
  });
});
```

Run: `pnpm --filter @margem/web exec vitest run src/components/studio/notebook-list-rules.test.ts`
Expected: FAIL, porque `./notebook-list-rules` não existe.

- [ ] **Step 4: Implementar as regras**

Crie `apps/web/src/components/studio/notebook-list-rules.ts`:

```ts
import type { NotebookColor, NotebookDto, StudioNotebookSummaryDto } from "@margem/shared";

export type SummaryState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; notebooks: StudioNotebookSummaryDto[] };

export type CardState =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "empty" }
  | { kind: "ready"; mastery: number | null; sources: number; practices: number };

export interface NotebookCardModel {
  id: string;
  name: string;
  color: NotebookColor;
  href: string;
  state: CardState;
}

export function notebookCards(notebooks: NotebookDto[], summary: SummaryState): NotebookCardModel[] {
  const byId =
    summary.status === "ready" ? new Map(summary.notebooks.map((item) => [item.id, item])) : null;
  return notebooks.map((notebook) => ({
    id: notebook.id,
    name: notebook.name,
    color: notebook.color,
    href: `/estudio/${encodeURIComponent(notebook.id)}`,
    state: cardState(summary.status, byId?.get(notebook.id)),
  }));
}

function cardState(
  status: SummaryState["status"],
  item: StudioNotebookSummaryDto | undefined,
): CardState {
  if (status === "loading") return { kind: "loading" };
  if (status === "error") return { kind: "unavailable" };
  if (!item || item.sources === 0) return { kind: "empty" };
  return { kind: "ready", mastery: item.mastery, sources: item.sources, practices: item.practices };
}
```

Run o mesmo teste. Expected: PASS.

- [ ] **Step 5: Cartão, teste que precisa falhar**

Crie `apps/web/src/components/studio/notebook-card.test.tsx`. Use os mesmos mocks de `next/link` que os outros testes de componente usam. Se `next/link` funcionar sem mock no ambiente de teste, não crie mock.

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NotebookCard } from "./notebook-card";
import type { NotebookCardModel } from "./notebook-list-rules";

const base: Omit<NotebookCardModel, "state"> = {
  id: "nb1",
  name: "System Design",
  color: "bic",
  href: "/estudio/nb1",
};

describe("NotebookCard", () => {
  it("is one link named after the notebook, with mastery and counts", () => {
    render(<NotebookCard card={{ ...base, state: { kind: "ready", mastery: 65, sources: 4, practices: 37 } }} />);
    const link = screen.getByRole("link", { name: /System Design/ });
    expect(link).toHaveAttribute("href", "/estudio/nb1");
    expect(link).toHaveTextContent("Você domina");
    expect(link).toHaveTextContent("65%");
    expect(link).toHaveTextContent("4 fontes · 37 práticas");
    expect(screen.getByRole("heading", { level: 2, name: "System Design" })).toBeInTheDocument();
  });

  it("hides the percentage when nothing was reviewed yet", () => {
    render(<NotebookCard card={{ ...base, state: { kind: "ready", mastery: null, sources: 1, practices: 0 } }} />);
    expect(screen.getByRole("link")).not.toHaveTextContent("%");
    expect(screen.getByRole("link")).toHaveTextContent("1 fonte · 0 práticas");
  });

  it("shows a muted card without material that still opens the notebook", () => {
    render(<NotebookCard card={{ ...base, state: { kind: "empty" } }} />);
    const link = screen.getByRole("link", { name: /System Design/ });
    expect(link).toHaveTextContent("Ainda sem material");
    expect(link).toHaveAttribute("data-empty", "true");
  });

  it("shows a placeholder for the numbers while loading", () => {
    render(<NotebookCard card={{ ...base, state: { kind: "loading" } }} />);
    expect(screen.getByRole("link")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("link")).not.toHaveTextContent("Você domina");
  });

  it("shows only the name when the summary failed", () => {
    render(<NotebookCard card={{ ...base, state: { kind: "unavailable" } }} />);
    expect(screen.getByRole("link")).toHaveTextContent("System Design");
    expect(screen.getByRole("link")).not.toHaveTextContent("Você domina");
    expect(screen.getByRole("link")).not.toHaveAttribute("aria-busy");
  });
});
```

Run: `pnpm --filter @margem/web exec vitest run src/components/studio/notebook-card.test.tsx`
Expected: FAIL, porque `./notebook-card` não existe.

- [ ] **Step 6: Implementar o cartão**

Crie `apps/web/src/components/studio/notebook-card.tsx`. Ele reaproveita `masteryLevel` de `./studio-rules` e as cores de valor do `SourceCard` (`none: text-ink-muted`, `weak: text-ink`, `growing: text-bic`, `strong: text-correct`). Para não copiar o mapa, exporte `VALUE_COLOR` de `source-card.tsx` e importe aqui.

```tsx
import { cn } from "@margem/config/cn";
import { Skeleton } from "@margem/ui";
import Link from "next/link";
import { messages } from "../../messages/pt-br";
import { COLOR_DOT_CLASSES } from "../notebook-colors";
import type { NotebookCardModel } from "./notebook-list-rules";
import { VALUE_COLOR } from "./source-card";
import { masteryLevel } from "./studio-rules";

const text = messages.studio;

export function NotebookCard({ card }: { card: NotebookCardModel }) {
  const { state } = card;
  const titleId = `studio-notebook-${card.id}`;
  return (
    <Link
      href={card.href}
      scroll={false}
      aria-labelledby={titleId}
      aria-busy={state.kind === "loading" ? true : undefined}
      data-empty={state.kind === "empty" ? "true" : undefined}
      className={cn(
        "flex min-h-32 flex-col gap-3 rounded-lg bg-paper px-5 py-4 shadow-xs transition-[transform,box-shadow] duration-base ease-margem-out hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic motion-reduce:transition-none motion-reduce:hover:translate-y-0",
        state.kind === "empty" && "bg-margin shadow-none",
      )}
    >
      <span className="flex items-center gap-2">
        <span aria-hidden="true" className={cn("h-2.5 w-2.5 shrink-0 rounded-full", COLOR_DOT_CLASSES[card.color])} />
        <h2 id={titleId} className="truncate font-serif text-xl leading-snug font-semibold text-ink">
          {card.name}
        </h2>
      </span>
      <CardBody card={card} />
    </Link>
  );
}

function CardBody({ card }: { card: NotebookCardModel }) {
  const { state } = card;
  if (state.kind === "loading") {
    return (
      <span className="flex flex-col gap-2">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-4 w-40" />
      </span>
    );
  }
  if (state.kind === "unavailable") return null;
  if (state.kind === "empty") return <span className="text-sm text-ink-muted">{text.noMaterial}</span>;
  const level = masteryLevel(state.mastery);
  return (
    <span className="flex flex-col gap-1">
      {state.mastery === null ? null : (
        <span className="text-sm text-ink-muted">
          {text.mastery}{" "}
          <span className={cn("font-serif text-2xl font-semibold", VALUE_COLOR[level])}>{state.mastery}%</span>
        </span>
      )}
      <span className="text-sm text-ink-muted">{text.notebookCounts(state.sources, state.practices)}</span>
    </span>
  );
}
```

Um `h2` dentro de um link é válido em HTML5. O nome acessível vem do `aria-labelledby`, e o texto dos números continua acessível como conteúdo do link. Se o teste do nome falhar com `aria-labelledby`, remova o atributo e deixe o nome vir do conteúdo. A regex `/System Design/` cobre os dois casos.

Run o teste do cartão. Expected: PASS.

- [ ] **Step 7: `fetchStudioNotebooks`**

Em `apps/web/src/lib/api.ts`, logo depois de `fetchStudioOverview`, adicione (e inclua `studioNotebooksSchema` e `type StudioNotebooksDto` no import de `@margem/shared`):

```ts
export async function fetchStudioNotebooks(): Promise<StudioNotebooksDto> {
  const res = await apiFetch("/studio");
  if (!res.ok) await failed(res, "Studio notebooks");
  return studioNotebooksSchema.parse(await res.json());
}
```

- [ ] **Step 8: Testes da tela, que precisam falhar**

Em `apps/web/src/app/(app)/screens.test.tsx`:
- Importe `StudioNotebooksPage from "./estudio/page"` e adicione `fetchStudioNotebooks: vi.fn()` ao mock de `../../lib/api`, seguindo o padrão de `fetchStudioOverview`. No `beforeEach`, faça `vi.mocked(fetchStudioNotebooks).mockResolvedValue({ notebooks: [] })`.
- Adicione um `describe("studio notebook list")` com:

```tsx
it("lists the notebooks in sidebar order with their numbers", async () => {
  vi.mocked(fetchStudioNotebooks).mockResolvedValue({
    notebooks: [
      { id: "nb2", sources: 2, practices: 7, reviewItems: 4, mastered: 3, mastery: 75 },
      { id: "nb1", sources: 0, practices: 0, reviewItems: 0, mastered: 0, mastery: null },
    ],
  });
  await open("/estudio", <StudioNotebooksPage />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Estúdio");
  expect(document.title).toBe("Estúdio — Margem");
  const main = within(screen.getByRole("main"));
  await main.findByText("75%");
  const cards = main.getAllByRole("link");
  expect(cards.map((card) => card.getAttribute("href"))).toEqual(["/estudio/nb1", "/estudio/nb2"]);
  expect(cards[0]).toHaveAccessibleName(/System Design/);
  expect(cards[0]).toHaveTextContent("Ainda sem material");
  expect(cards[1]).toHaveAccessibleName(/Biologia Molecular/);
  expect(cards[1]).toHaveTextContent("75%");
  expect(cards[1]).toHaveTextContent("2 fontes · 7 práticas");
});
```

Os cadernos de teste deste arquivo são nb1 "System Design" e nb2 "Biologia Molecular", nessa ordem (linha 84). O resumo chega em outra ordem (nb2 antes de nb1) de propósito, para provar que a ordem vem da barra.

Adicione também:

```tsx
it("shows the error with a retry and keeps the notebook names", async () => {
  vi.mocked(fetchStudioNotebooks).mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ notebooks: [] });
  await open("/estudio", <StudioNotebooksPage />);
  expect(await screen.findByText(messages.studio.listLoadError)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: messages.studio.retry }));
  await waitFor(() => expect(fetchStudioNotebooks).toHaveBeenCalledTimes(2));
});

it("asks for a new sign-in when the summary returns 401", async () => {
  vi.mocked(fetchStudioNotebooks).mockRejectedValue(new ApiError("expired", 401));
  show("/estudio", <StudioNotebooksPage />);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/entrar"));
});

it("invites to create a notebook when there is none", async () => {
  vi.mocked(fetchNotebooks).mockResolvedValue([]);
  await open("/estudio", <StudioNotebooksPage />);
  expect(await screen.findByText(messages.notebooks.emptyTitle)).toBeInTheDocument();
});
```

No teste de erro, garanta também que os nomes dos cadernos continuam visíveis. Use os helpers `open`, `show`, `router`, `fireEvent` e `waitFor` que o arquivo já tem. Se algum não existir com esse nome, use o equivalente que o arquivo usa.

Inclua `/estudio` nos `it.each` de "shows one main, one heading and the current link" e de "names %s in the top bar and the window", com h1 "Estúdio", topo "Estúdio" e janela "Estúdio". O link atual esperado é `/^Estúdio$/`. Esse caso só passa depois da Task 4, que destaca a barra em `/estudio`. Então, na Task 3, adicione `/estudio` só ao teste do título e da janela. A Task 4 adiciona o outro.

Run: `pnpm --filter @margem/web exec vitest run "src/app/(app)/screens.test.tsx"`
Expected: FAIL nos casos novos, porque `./estudio/page` não existe.

- [ ] **Step 9: Implementar a tela**

Crie `apps/web/src/app/(app)/estudio/page.tsx`:

```tsx
"use client";

import { Button } from "@margem/ui";
import { useRouter } from "next/navigation";
import * as React from "react";
import { NotebookCard } from "../../../components/studio/notebook-card";
import { notebookCards, type SummaryState } from "../../../components/studio/notebook-list-rules";
import { ScreenHeading, ScreenMain, ScreenTitle } from "../../../components/screen-title";
import { ApiError, fetchStudioNotebooks } from "../../../lib/api";
import { useWorkspace } from "../../../lib/use-workspace";
import { messages } from "../../../messages/pt-br";

const text = messages.studio;

export default function StudioNotebooksPage() {
  const router = useRouter();
  const { status, notebooks } = useWorkspace();
  const [summary, setSummary] = React.useState<SummaryState>({ status: "loading" });
  const requestIdRef = React.useRef(0);

  const loadSummary = React.useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setSummary({ status: "loading" });
    try {
      const result = await fetchStudioNotebooks();
      if (requestIdRef.current === requestId) setSummary({ status: "ready", notebooks: result.notebooks });
    } catch (error) {
      if (requestIdRef.current !== requestId) return;
      if (error instanceof ApiError && error.status === 401) {
        router.replace("/entrar");
        return;
      }
      setSummary({ status: "error" });
    }
  }, [router]);

  React.useEffect(() => {
    void loadSummary();
    return () => {
      requestIdRef.current++;
    };
  }, [loadSummary]);

  const cards = notebookCards(notebooks, summary);

  return (
    <ScreenMain className="flex flex-col">
      <ScreenTitle windowName={text.title}>{text.title}</ScreenTitle>
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <ScreenHeading className="text-3xl leading-tight md:text-4xl">{text.title}</ScreenHeading>
        {summary.status === "error" ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg bg-paper p-4 shadow-xs">
            <p className="text-sm text-ink-muted">{text.listLoadError}</p>
            <Button type="button" variant="secondary" onClick={() => void loadSummary()}>
              {text.retry}
            </Button>
          </div>
        ) : null}
        {status === "ready" && notebooks.length === 0 ? (
          <div className="rounded-lg bg-paper p-8 shadow-xs">
            <h2 className="font-serif text-xl font-semibold text-ink">{messages.notebooks.emptyTitle}</h2>
            <p className="mt-2 max-w-prose text-sm text-ink-muted">{messages.notebooks.emptyDescription}</p>
          </div>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(17.5rem,1fr))] gap-5" aria-busy={status !== "ready" || undefined}>
            {cards.map((card) => (
              <li key={card.id}>
                <NotebookCard card={card} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </ScreenMain>
  );
}
```

Enquanto o workspace carrega (`status !== "ready"`), `notebooks` está vazio. A grade fica vazia, com `aria-busy`, e o convite para criar um caderno não aparece antes da hora. A verificação de sessão (`fetchCurrentUser`) já acontece no layout (ADR-018). Esta tela só trata o 401 do próprio resumo.

Run: `pnpm --filter @margem/web exec vitest run "src/app/(app)/screens.test.tsx" src/components/studio`
Expected: PASS.

- [ ] **Step 10: Checks e commit**

Run: `pnpm --filter @margem/web test && pnpm --filter @margem/web typecheck && pnpm --filter @margem/web lint`

Esperado: tudo verde, **menos** os testes que procuram o texto "Estúdio do caderno" (`notebook-sidebar.test.tsx`, `screens.test.tsx:237`). Esses mudam na Task 4. Para a Task 3 fechar verde, atualize nesses testes só o **texto** "Estúdio do caderno" para "Estúdio". O comportamento do link continua como hoje até a Task 4.

```bash
git add apps/web/src/components/notebook-colors.ts apps/web/src/components/notebook-sidebar.tsx apps/web/src/components/notebook-form.tsx apps/web/src/lib/api.ts apps/web/src/messages/pt-br.ts apps/web/src/components/studio/notebook-list-rules.ts apps/web/src/components/studio/notebook-list-rules.test.ts apps/web/src/components/studio/notebook-card.tsx apps/web/src/components/studio/notebook-card.test.tsx apps/web/src/components/studio/source-card.tsx "apps/web/src/app/(app)/estudio/page.tsx" "apps/web/src/app/(app)/screens.test.tsx" apps/web/src/components/notebook-sidebar.test.tsx
git commit -m "feat(web): add the studio notebook list"
```

---

### Task 4: Web, navegação para `/estudio`

**Files:**
- Modify: `apps/web/src/components/shell-context.tsx:31-36` (`screenFromPath`)
- Modify: `apps/web/src/components/notebook-sidebar.tsx:147` e `:274-284`
- Modify: `apps/web/src/components/app-shell.tsx:47-54` (`screenPath`)
- Modify: `apps/web/src/app/(app)/estudio/[notebookId]/page.tsx` (título e caderno inexistente)
- Modify: `apps/web/src/messages/pt-br.ts` (remover `backToNotebooks` do bloco `studio` se ficar sem uso e ajustar `notFoundDescription`)
- Test: `apps/web/src/components/screen-title.test.tsx`, `notebook-sidebar.test.tsx`, `app-shell.test.tsx`, `src/app/(app)/screens.test.tsx`, `src/lib/use-workspace.test.tsx`

**Interfaces:**
- Consumes: a rota `/estudio` e `messages.studio.backToStudio` (Task 3).
- Produces: `screenFromPath("/estudio") === "studio"`; o item da barra sempre com `href="/estudio"`.

- [ ] **Step 1: Testes que precisam falhar**

1. `screen-title.test.tsx`, perto da linha 127: adicione `["/estudio", "studio"]` ao `it.each` de `screenFromPath`. Confira também que `"/estudiox"` não vira `"studio"`.
2. `notebook-sidebar.test.tsx`:
   - O teste da linha 252 passa a esperar `href="/estudio"`.
   - Os testes das linhas 286-306, com o caderno inexistente e o id com caracteres especiais, passam a esperar `href="/estudio"`.
   - Um teste novo: com `notebooks=[]` e sem `selectedNotebookId`, o link "Estúdio" existe e aponta para `/estudio`.
   - Um teste novo: com `currentPath.value = "/estudio"` e `screen="studio"`, o link tem `aria-current="page"`. Com `currentPath.value = "/estudio/nb"`, também tem.
   - O link não mostra mais o nome do caderno embaixo: `expect(link).not.toHaveTextContent(<nome do caderno>)`.
3. `app-shell.test.tsx`, linhas 541-557: o link "Estúdio" aponta para `/estudio`. Leia o teste inteiro e ajuste a navegação esperada (`navigation.go("/estudio")`). Mantenha o que o teste confere sobre foco: o h1 da tela de destino recebe o foco. O mapa `titles` na linha 127 precisa de uma entrada para `/estudio`.
4. `screens.test.tsx`:
   - A linha 237 vira `[ "/estudio/nb2", <StudioPage/>, "Material do caderno", /^Estúdio$/ ]`.
   - Adicione `["/estudio", <StudioNotebooksPage key="list" />, "Estúdio", /^Estúdio$/]` ao mesmo `it.each`.
   - Um teste novo no Estúdio de um caderno: o topo (`getByRole("banner")`) tem um link "Estúdio" com `href="/estudio"`.
   - Um teste novo para o caderno inexistente (`ApiError(…, 404)`): mostra o botão-link "Voltar ao Estúdio" com `href="/estudio"`.
5. `use-workspace.test.tsx`, linhas 595, 683, 718 e 728: esses testes usam `/estudio/nb1` como "outra tela". Eles continuam válidos. Só mude se quebrarem por causa do `screenFromPath`.

Run: `pnpm --filter @margem/web exec vitest run src/components "src/app/(app)/screens.test.tsx"`
Expected: FAIL nos casos novos ou alterados.

- [ ] **Step 2: Implementar**

`shell-context.tsx`:

```ts
export function screenFromPath(pathname: string): ScreenName {
  if (pathname === "/estudio" || pathname.startsWith("/estudio/")) return "studio";
  if (pathname === "/revisar") return "review";
  if (pathname === "/configuracoes/ia") return "assistant";
  return "notes";
}
```

`app-shell.tsx`, em `screenPath`: a última linha vira `return "/estudio";`. O parâmetro `currentNotebookId` deixa de ser usado. Remova-o da assinatura e da chamada em `handleNavigate` (`moveTo(screenPath(target))`).

`notebook-sidebar.tsx`:
- Apague `const studioHref = ...` (linha 147). Se `currentNotebook` e `pathname` ficarem sem uso, apague-os também e confira que não são usados em outro lugar do componente.
- Troque o bloco condicional do Estúdio por:

```tsx
<ScreenLink
  href="/estudio"
  current={screen === "studio"}
  icon={LibraryBig}
  onNavigate={() => onNavigate("studio")}
>
  {messages.studio.navLink}
</ScreenLink>
```

`estudio/[notebookId]/page.tsx`:
- O `ScreenTitle` vira:

```tsx
<ScreenTitle windowName={text.title}>
  <Link href="/estudio" scroll={false} onNavigate={cancelOpening} className="rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic">
    {text.title}
  </Link>
  {notebookName ? (
    <span className="max-sm:sr-only">
      {" "}<span aria-hidden="true">/</span> {notebookName}
    </span>
  ) : null}
</ScreenTitle>
```

- No caso `notFound`, o `Link` do botão vai para `/estudio`, com o texto `text.backToStudio`.
- Em `messages.studio`, `notFoundDescription` vira `"Ele pode ter sido apagado. Volte ao Estúdio e escolha outro."`. Remova `backToNotebooks` do bloco `studio` se `rg "studio.backToNotebooks|text.backToNotebooks" apps/web/src` não achar mais nenhum uso no Estúdio. O `backToNotebooks` da Revisão é outro e fica.

A ordem do título muda de `Caderno / Estúdio` para `Estúdio / Caderno`. Isso segue a spec (decisão 4) e o padrão de "migalhas" (do geral para o específico). Atualize a expectativa da linha 252 de `screens.test.tsx` para `"Estúdio / Biologia Molecular"`.

Run: `pnpm --filter @margem/web test`
Expected: PASS.

- [ ] **Step 3: Checks e commit**

Run: `pnpm --filter @margem/web typecheck && pnpm --filter @margem/web lint`

```bash
git add apps/web/src/components/shell-context.tsx apps/web/src/components/notebook-sidebar.tsx apps/web/src/components/app-shell.tsx "apps/web/src/app/(app)/estudio/[notebookId]/page.tsx" apps/web/src/messages/pt-br.ts apps/web/src/components/screen-title.test.tsx apps/web/src/components/notebook-sidebar.test.tsx apps/web/src/components/app-shell.test.tsx "apps/web/src/app/(app)/screens.test.tsx" apps/web/src/lib/use-workspace.test.tsx
git commit -m "feat(web): open the studio notebook list from the sidebar"
```

---

### Task 5: E2E

**Files:**
- Modify: `apps/web/e2e/layout.spec.ts:583` e `apps/web/e2e/ai-journey.spec.ts:127`
- Create: `apps/web/e2e/studio-notebooks.spec.ts`

**Interfaces:**
- Consumes: tudo das tarefas 1, 3 e 4. Use `e2e/support/sign-in.ts` para entrar, como `layout.spec.ts` faz.

- [ ] **Step 1: Ajustar os E2E existentes**

- `layout.spec.ts:583`: `["Estúdio do caderno", "Material do caderno"]` vira `["Estúdio", "Estúdio"]`. Agora o link leva para a lista, e o h1 da lista é "Estúdio". Use `{ name: "Estúdio", exact: true }` se `getByRole("link", { name: link })` ficar ambíguo.
- `ai-journey.spec.ts:127`: troque o clique em "Estúdio do caderno" por dois passos: clicar no link "Estúdio" da barra e, depois, no cartão do caderno da jornada (`getByRole("link", { name: /<nome do caderno criado no teste>/ })`). Leia o começo do arquivo para achar o nome do caderno. A espera por "Material do caderno" continua.

- [ ] **Step 2: E2E novo**

Crie `apps/web/e2e/studio-notebooks.spec.ts`, seguindo a estrutura de `layout.spec.ts`: o mesmo login, a mesma forma de criar caderno e nota e as mesmas esperas. Ele precisa:
1. Criar dois cadernos ("Redes" e "Sistemas"), com uma nota em "Sistemas" para que a barra tenha um caderno atual.
2. Marcar a barra com `data-same-sidebar`, como `layout.spec.ts` faz.
3. Clicar em "Estúdio" na barra. Esperar o h1 "Estúdio", focado, e conferir que os cartões aparecem na ordem da barra (compare os textos dos `h2` dos cartões com a ordem dos cadernos na barra).
4. Conferir que os dois cartões mostram "Ainda sem material", porque nenhum caderno tem fonte.
5. Clicar no cartão "Redes". Esperar o h1 "Material do caderno" e o topo com "Estúdio / Redes". A URL termina com `/estudio/<id>`.
6. Clicar no link "Estúdio" do topo. Voltar para a lista, com o h1 "Estúdio".
7. Conferir que a barra continua com `data-same-sidebar="true"`, ou seja, não foi recriada.
8. Teclado: com `page.keyboard.press("Tab")` até o primeiro cartão (use `locator.focus()` se a ordem de Tab for longa) e Enter, abre o Estúdio do caderno.
9. Num projeto ou viewport de celular (`page.setViewportSize({ width: 390, height: 844 })`): abrir o menu, clicar em "Estúdio" e conferir que o menu fechou e a lista apareceu.

- [ ] **Step 3: Rodar contra o build de produção**

Os E2E rodam contra o build de produção (API `node --env-file=../../.env dist/main.js`, web `next start -p 3000`). Antes, confira que não há outro `next dev` ou `next start` na porta 3000. Se houver, **pare e avise o controlador**. Não derrube o servidor da Mari.

Run, a partir de `apps/web`: `pnpm test:e2e -- e2e/studio-notebooks.spec.ts e2e/layout.spec.ts e2e/ai-journey.spec.ts`
Expected: PASS. Se o throttle de magic-link (5 por hora por IP) bloquear, avise o controlador em vez de mexer no Redis.

- [ ] **Step 4: Commit**

```bash
git add apps/web/e2e/layout.spec.ts apps/web/e2e/ai-journey.spec.ts apps/web/e2e/studio-notebooks.spec.ts
git commit -m "test(web): e2e for the studio notebook list"
```

---

## Fechamento (controlador, depois das tarefas)

- [ ] `pnpm lint && pnpm typecheck && pnpm test` na raiz do worktree.
- [ ] Revisão final com a skill `ai-forge-core-code-review` sobre `git diff main...HEAD`. Os padrões do Margem (Zod em shared, HttpException, JSON em camelCase) valem mais que as regras L2 de NestJS do ai-forge.
- [ ] Conferir os critérios de aceite da spec, um por um.
- [ ] Pedir o ok da Mari para push e PR.
