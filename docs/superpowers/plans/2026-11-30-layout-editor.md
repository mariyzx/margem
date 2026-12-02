# Layout do editor: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deixar o editor como no protótipo aprovado, com barra lateral e margem que fecham separadamente, texto centralizado e opção de texto largo.

**Architecture:** `page.tsx` controla as preferências e a estrutura fixa da página. `NoteWorkspace` usa portais para colocar os controles da nota no topo e continua responsável pelos dados. A margem usa uma função pura para calcular as posições e um hook para medir a tela. Todos os cartões ficam na mesma lista, para não perder estado.

**Tech Stack:** Next.js 15, React 19, Tailwind v4, TipTap 3, Radix FocusScope, Zod, NestJS, Prisma, Vitest, Testing Library e Playwright.

**Spec:** `docs/superpowers/specs/2026-11-30-layout-editor-design.md`

## Global Constraints

- Texto: até **680 px** por padrão e **900 px** na opção larga. Margem: **300 px**. Barra lateral no computador: **260 px**. Painel de material: **360 px**.
- Folha: **1092 px**, **792 px** sem margem, **1312 px** larga com margem e **1012 px** larga sem margem.
- Espaço nas laterais do texto: **56 px** a partir de 1024 px, **32 px** de 768 a 1023 px e **20 px** abaixo de 768 px.
- Título: 46/50 px a partir de 768 px e 32/38 px abaixo disso. Corpo: 18 px, com linha de 1,75.
- Abrir o painel de material nunca chama `onOpenMaterial`. Só o botão "Abrir o material" faz isso.
- Fechar a margem ou o painel esconde o conteúdo, mas não o desmonta.
- Entrar no modo Estudar não abre a margem.
- A preferência fica em `margem:editor-layout`, com `version: 1`, e é validada com Zod.
- Interface em pt-BR, sem emoji, caixa alta ou exclamação. Textos em `apps/web/src/messages/pt-br.ts`.
- Código e commits em inglês, sem comentários no código. Só tokens para cores, larguras, durações e curvas.
- Áreas de toque com pelo menos 44 px no celular. Foco visível e suporte a "reduzir movimento".
- Nenhum dado da nota em logs ou preferências. Nenhum serviço pago.
- A única mudança na API é `noteCount`. Não há migration.
- Não fazer commit, push, issue, PR nem mudar o design system sem autorização da Mari. Os passos de commit deste plano só são executados depois dessa autorização.
- Não rodar `next build` com o `next dev` aberto.
- Usar só agentes Claude. No Maestri, recrutar com `--preset "Claude Code"`.

## Arquivos

| Arquivo | Responsabilidade | Tarefa |
| --- | --- | --- |
| `packages/shared/src/notebooks.ts` | contrato de `noteCount` | 1 |
| `apps/api/src/notebooks/notebooks.service.ts` | contar notas ativas | 1 |
| `packages/config/styles/tokens.css` | cores, larguras, título e sombra | 2 |
| `packages/shared/src/editor-layout.ts` | schema e padrões das preferências | 2 |
| `apps/web/src/lib/use-editor-layout.ts` | ler e salvar preferências | 2 |
| `apps/web/src/lib/use-media-query.ts` | acompanhar a largura da tela | 2 |
| `apps/web/vitest.config.ts`, `apps/web/src/test/setup.ts` | testes de componentes | 2 |
| `apps/web/src/lib/margin-layout.ts` | calcular as posições | 3 |
| `apps/web/src/components/editor/quote-range.ts` | encontrar trechos dentro de listas | 4 |
| `apps/web/src/components/editor/editor-actions.ts` | ações das duas barras de formatação | 4 |
| `apps/web/src/components/editor/editor-toolbar.tsx` | barra fixa de formatação | 4 |
| `apps/web/src/components/editor/note-editor.tsx` | expor o editor e a posição das âncoras | 4 |
| `packages/ui/src/focus-scope.ts` | exportar o FocusScope do Radix | 5 |
| `apps/web/src/components/editor/material-panel.tsx` | painel de material | 5 |
| `apps/web/src/lib/note-count.ts` | atualizar o total no front | 6 |
| `apps/web/src/lib/use-header-height.ts` | medir a área fixa do topo | 6 |
| `apps/web/src/components/notebook-sidebar.tsx`, `apps/web/src/app/page.tsx` | barra lateral e estrutura da página | 6 |
| `apps/web/src/components/note-topbar.tsx` | controles da nota | 7 |
| `apps/web/src/components/editor/note-sheet.tsx` | folha, texto e margem | 7 |
| `apps/web/src/components/note-workspace.tsx` | juntar as partes | 7 e 8 |
| `apps/web/src/lib/use-question-review.ts` | aprovar e descartar perguntas | 8 |
| `apps/web/src/lib/use-margin-layout.ts` | medir a tela e atualizar as posições | 8 |
| `apps/web/src/components/editor/pending-question-card.tsx` | cartão de pergunta pendente | 8 |
| `apps/web/src/components/editor/note-margin.tsx`, `ai-review-panel.tsx` | nova margem | 8 |
| `apps/web/e2e/layout.spec.ts`, `apps/web/e2e/support/sign-in.ts` | jornada do layout | 9 |
| docs do projeto | comportamento e ADR-015 | 9 |

## Antes da Tarefa 1

- [ ] Usar `superpowers:using-git-worktrees` para criar um worktree com a branch `epic/editor-layout`, a partir de `origin/main`.
- [ ] Copiar para o worktree só `docs/superpowers/`. Não copiar `result.txt` nem `docs/decisoes/014-margem-como-servidor-mcp.md`.
- [ ] Se a Mari autorizar a criação de issues, criar uma por tarefa e usar uma branch `feat/<issue>-<slug>`, criada da branch do épico. Sem issues, trabalhar localmente na branch do épico, sem push.
- [ ] Rodar `pnpm install`, `pnpm test`, `pnpm lint` e `pnpm typecheck`. Se algo falhar antes das mudanças, registrar a saída e avisar a Mari antes de continuar.

---

### Task 1: Total de notas

**Files:**
- Modify: `packages/shared/src/notebooks.ts`
- Modify: `apps/api/src/notebooks/notebooks.service.ts`
- Test: `packages/shared/src/limits.test.ts`
- Test: `apps/api/src/common/pagination.spec.ts`
- Test: `apps/api/src/notebooks/notebooks.spec.ts`

**Interfaces:**
- Produces: `NotebookDto.noteCount?: number`

- [ ] **Step 1: Escrever os testes**

Em `packages/shared/src/limits.test.ts`, dentro de `describe("notebookSchema")`:

```ts
it("accepts an optional non-negative note count", () => {
  const base = {
    id: "nb",
    name: "Redes",
    color: "bic",
    createdAt: "2026-11-26T00:00:00.000Z",
    updatedAt: "2026-11-26T00:00:00.000Z",
  };
  expect(notebookSchema.parse(base).noteCount).toBeUndefined();
  expect(notebookSchema.parse({ ...base, noteCount: 101 }).noteCount).toBe(101);
  expect(notebookSchema.safeParse({ ...base, noteCount: -1 }).success).toBe(false);
  expect(notebookSchema.safeParse({ ...base, noteCount: 1.5 }).success).toBe(false);
});
```

Em `apps/api/src/common/pagination.spec.ts`, acrescentar ao objeto devolvido por `notebookRow`:

```ts
_count: { notes: noteCount },
```

No teste "embeds at most 100 notes per notebook and flags the rest", acrescentar:

```ts
expect(notebooks.map((notebook) => notebook.noteCount)).toEqual([101, 3]);
```

Depois desse teste, acrescentar:

```ts
it("counts only active notes from notebooks owned by the user", async () => {
  const findMany = vi.fn(async () => [notebookRow("empty")]);
  const service = new NotebooksService(
    { notebook: { findMany } } as unknown as PrismaService,
    new PolicyService(),
  );

  const { notebooks } = await service.listForUser("user-2", { limit: 50 });

  expect(notebooks[0]?.noteCount).toBe(0);
  expect(findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { ownerId: "user-2", deletedAt: null },
      include: expect.objectContaining({
        _count: { select: { notes: { where: { deletedAt: null } } } },
      }),
    }),
  );
});
```

Em `apps/api/src/notebooks/notebooks.spec.ts`, acrescentar `_count: { notes: 1 }` ao caderno do primeiro teste. No fim desse teste, acrescentar:

```ts
expect(result[0]?.noteCount).toBe(1);
```

No fim do `describe` principal do mesmo arquivo, acrescentar:

```ts
it("returns zero notes for a new notebook", async () => {
  const now = new Date("2026-11-30T12:00:00Z");
  const prisma = {
    notebook: { count: vi.fn(async () => 0) },
    $transaction: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        notebook: {
          create: vi.fn(async () => ({
            id: "nb-new",
            ownerId: "user-1",
            name: "Redes",
            color: "bic",
            deletedAt: null,
            createdAt: now,
            updatedAt: now,
          })),
        },
        auditLog: { create: vi.fn(async () => ({})) },
      }),
    ),
  } as unknown as PrismaService;
  const service = new NotebooksService(prisma, new PolicyService());

  const created = await service.create("user-1", { name: "Redes", color: "bic" });

  expect(created.noteCount).toBe(0);
});
```

- [ ] **Step 2: Confirmar que os testes falham**

Run: `pnpm --filter @margem/shared test && pnpm --filter @margem/api test`

Expected: FAIL, porque `noteCount` ainda não existe. Se o primeiro comando falhar, rodar o segundo separadamente.

- [ ] **Step 3: Implementar**

Em `notebookSchema`, depois de `hasMoreNotes`:

```ts
noteCount: z.number().int().nonnegative().optional(),
```

No `include` de `listForUser`, depois de `notes`:

```ts
_count: { select: { notes: { where: { deletedAt: null } } } },
```

No objeto passado para `this.toDto` em `listForUser`:

```ts
noteCount: nb._count.notes,
```

Trocar o retorno de `create`:

```ts
return this.toDto({ ...notebook, notes: [], noteCount: 0 });
```

No tipo recebido por `toDto`:

```ts
noteCount?: number;
```

No objeto devolvido por `toDto`:

```ts
...(notebook.noteCount !== undefined ? { noteCount: notebook.noteCount } : {}),
```

- [ ] **Step 4: Confirmar que os testes passam**

Run: `pnpm --filter @margem/shared test && pnpm --filter @margem/api test && pnpm --filter @margem/api typecheck`

Expected: PASS.

- [ ] **Step 5: Commit, só com autorização da Mari**

```bash
git add packages/shared/src/notebooks.ts packages/shared/src/limits.test.ts apps/api/src/notebooks apps/api/src/common/pagination.spec.ts
git commit -m "feat(notebooks): return active note count"
```

---

### Task 2: Tokens, preferências e testes de componentes

**Files:**
- Modify: `packages/config/styles/tokens.css`
- Modify: `packages/config/src/index.test.ts`
- Create: `packages/shared/src/editor-layout.ts`
- Create: `packages/shared/src/editor-layout.test.ts`
- Modify: `packages/shared/src/index.ts`
- Modify: `apps/web/package.json`, `pnpm-lock.yaml`, `apps/web/vitest.config.ts`
- Create: `apps/web/src/test/setup.ts`
- Create: `apps/web/src/lib/use-media-query.ts`
- Create: `apps/web/src/lib/use-editor-layout.ts`
- Test: `apps/web/src/lib/use-editor-layout.test.tsx`

**Interfaces:**
- Produces: `EditorLayout`, `DEFAULT_EDITOR_LAYOUT`, `editorLayoutSchema`
- Produces: `useEditorLayout(): { layout: EditorLayout; updateLayout: (patch: EditorLayoutPatch) => void }`
- Produces: `type EditorLayoutPatch = Partial<Omit<EditorLayout, "version">>`
- Produces: `useMediaQuery(query: string): boolean`

- [ ] **Step 1: Preparar os testes de componentes**

Run:

```bash
pnpm --filter @margem/web add -D @testing-library/jest-dom@^7.0.1 @testing-library/react@^16.3.3 @vitejs/plugin-react@^6.3.0 jsdom@^31.0.1
```

Trocar `apps/web/vitest.config.ts` por:

```ts
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "node",
          include: ["src/**/*.{test,spec}.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "components",
          environment: "jsdom",
          include: ["src/**/*.{test,spec}.tsx"],
          setupFiles: ["./src/test/setup.ts"],
        },
      },
    ],
  },
});
```

Criar `apps/web/src/test/setup.ts`:

```ts
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
```

Run: `pnpm --filter @margem/web test`

Expected: PASS. Os testes atuais continuam no projeto `unit`.

- [ ] **Step 2: Escrever os testes**

Em `packages/config/src/index.test.ts`, acrescentar os imports e o teste:

```ts
import { readFileSync } from "node:fs";

describe("editor layout tokens", () => {
  it("matches the approved dimensions and defines colors in every theme", () => {
    const css = readFileSync(new URL("../styles/tokens.css", import.meta.url), "utf8");
    const dimensions = {
      note: "680px",
      "note-wide": "900px",
      "margin-column": "300px",
      sidebar: "260px",
      material: "360px",
      sheet: "1092px",
      "sheet-wide": "1312px",
      "sheet-focus": "792px",
      "sheet-focus-wide": "1012px",
    };
    for (const [name, value] of Object.entries(dimensions)) {
      expect(css).toContain(`--container-${name}: ${value};`);
    }
    for (const name of ["sidebar", "line", "hover", "selected"]) {
      expect(css.match(new RegExp(`--color-${name}:`, "g"))).toHaveLength(3);
    }
  });
});
```

Se o typecheck de `packages/config` não reconhecer `node:fs`, rodar `pnpm --filter @margem/config add -D @types/node@^22` e incluir `packages/config/package.json` no commit.

Criar `packages/shared/src/editor-layout.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { DEFAULT_EDITOR_LAYOUT, editorLayoutSchema } from "./editor-layout";

describe("editorLayoutSchema", () => {
  it("accepts the current version", () => {
    expect(editorLayoutSchema.parse(DEFAULT_EDITOR_LAYOUT)).toEqual(DEFAULT_EDITOR_LAYOUT);
  });

  it("rejects other versions, extra fields and invalid values", () => {
    expect(editorLayoutSchema.safeParse({ ...DEFAULT_EDITOR_LAYOUT, version: 2 }).success).toBe(
      false,
    );
    expect(editorLayoutSchema.safeParse({ ...DEFAULT_EDITOR_LAYOUT, noteId: "n" }).success).toBe(
      false,
    );
    expect(editorLayoutSchema.safeParse({ ...DEFAULT_EDITOR_LAYOUT, wide: "yes" }).success).toBe(
      false,
    );
  });
});
```

Criar `apps/web/src/lib/use-editor-layout.test.tsx`:

```tsx
import { act, renderHook } from "@testing-library/react";
import { DEFAULT_EDITOR_LAYOUT } from "@margem/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EDITOR_LAYOUT_KEY, useEditorLayout } from "./use-editor-layout";

describe("useEditorLayout", () => {
  beforeEach(() => window.localStorage.clear());

  it("uses defaults when storage is empty or invalid", () => {
    expect(renderHook(() => useEditorLayout()).result.current.layout).toEqual(
      DEFAULT_EDITOR_LAYOUT,
    );
    window.localStorage.setItem(EDITOR_LAYOUT_KEY, "{invalid");
    expect(renderHook(() => useEditorLayout()).result.current.layout).toEqual(
      DEFAULT_EDITOR_LAYOUT,
    );
  });

  it("changes one preference, saves it and reads it again", () => {
    const { result, unmount } = renderHook(() => useEditorLayout());
    act(() => result.current.updateLayout({ sidebarOpen: false }));
    expect(result.current.layout).toEqual({ ...DEFAULT_EDITOR_LAYOUT, sidebarOpen: false });
    unmount();
    expect(renderHook(() => useEditorLayout()).result.current.layout.sidebarOpen).toBe(false);
  });

  it("keeps working when storage is blocked", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    const { result } = renderHook(() => useEditorLayout());
    act(() => result.current.updateLayout({ wide: true }));
    expect(result.current.layout.wide).toBe(true);
  });
});
```

- [ ] **Step 3: Confirmar que os testes falham**

Run: `pnpm --filter @margem/config test; pnpm --filter @margem/shared test; pnpm --filter @margem/web test`

Expected: FAIL, porque os tokens e os módulos ainda não existem.

- [ ] **Step 4: Implementar os tokens**

Acrescentar em `@theme`:

```css
--color-sidebar: #f6f7fa;
--color-line: #dde1ea;
--color-hover: #eef1f7;
--color-selected: #e3e7f2;

--container-note: 680px;
--container-note-wide: 900px;
--container-margin-column: 300px;
--container-sidebar: 260px;
--container-material: 360px;
--container-sheet: 1092px;
--container-sheet-wide: 1312px;
--container-sheet-focus: 792px;
--container-sheet-focus-wide: 1012px;

--text-note-title: 46px;
--text-note-title--line-height: 50px;
--text-note-title-compact: 32px;
--text-note-title-compact--line-height: 38px;

--shadow-sheet: 0 1px 2px rgb(26 29 41 / 0.06), 0 10px 30px rgb(26 29 41 / 0.06);
--shadow-pop: 0 10px 30px rgb(26 29 41 / 0.25);
```

Acrescentar nos **dois** blocos do tema escuro:

```css
--color-sidebar: #161921;
--color-line: #2c3140;
--color-hover: #232735;
--color-selected: #262b3b;
```

- [ ] **Step 5: Implementar as preferências**

Criar `packages/shared/src/editor-layout.ts`:

```ts
import { z } from "zod";

export const editorLayoutSchema = z
  .object({
    version: z.literal(1),
    sidebarOpen: z.boolean(),
    marginOpen: z.boolean(),
    wide: z.boolean(),
  })
  .strict();

export type EditorLayout = z.infer<typeof editorLayoutSchema>;

export const DEFAULT_EDITOR_LAYOUT: EditorLayout = {
  version: 1,
  sidebarOpen: true,
  marginOpen: true,
  wide: false,
};
```

Em `packages/shared/src/index.ts`:

```ts
export * from "./editor-layout";
```

Criar `apps/web/src/lib/use-editor-layout.ts`:

```ts
"use client";

import { DEFAULT_EDITOR_LAYOUT, editorLayoutSchema, type EditorLayout } from "@margem/shared";
import * as React from "react";

export const EDITOR_LAYOUT_KEY = "margem:editor-layout";
export type EditorLayoutPatch = Partial<Omit<EditorLayout, "version">>;

function readEditorLayout(): EditorLayout {
  if (typeof window === "undefined") return DEFAULT_EDITOR_LAYOUT;
  try {
    const saved = JSON.parse(window.localStorage.getItem(EDITOR_LAYOUT_KEY) ?? "null") as unknown;
    const parsed = editorLayoutSchema.safeParse(saved);
    return parsed.success ? parsed.data : DEFAULT_EDITOR_LAYOUT;
  } catch {
    return DEFAULT_EDITOR_LAYOUT;
  }
}

function saveEditorLayout(layout: EditorLayout): boolean {
  try {
    window.localStorage.setItem(EDITOR_LAYOUT_KEY, JSON.stringify(layout));
    return true;
  } catch {
    return false;
  }
}

export function useEditorLayout() {
  const [layout, setLayout] = React.useState(readEditorLayout);

  React.useEffect(() => {
    saveEditorLayout(layout);
  }, [layout]);

  const updateLayout = React.useCallback((patch: EditorLayoutPatch) => {
    setLayout((previous) => ({ ...previous, ...patch }));
  }, []);

  return { layout, updateLayout };
}
```

A leitura inicial não causa erro de hidratação porque `page.tsx` mostra o mesmo skeleton no servidor e no navegador até confirmar a sessão.

Criar `apps/web/src/lib/use-media-query.ts`:

```ts
"use client";

import * as React from "react";

export function useMediaQuery(query: string): boolean {
  const subscribe = React.useCallback(
    (notify: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", notify);
      return () => media.removeEventListener("change", notify);
    },
    [query],
  );
  const getSnapshot = React.useCallback(() => window.matchMedia(query).matches, [query]);
  return React.useSyncExternalStore(subscribe, getSnapshot, () => false);
}
```

- [ ] **Step 6: Confirmar que tudo passa**

Run: `pnpm test && pnpm typecheck && pnpm lint`

Expected: PASS.

- [ ] **Step 7: Commit, só com autorização da Mari**

```bash
git add packages/config packages/shared/src/editor-layout.ts packages/shared/src/editor-layout.test.ts packages/shared/src/index.ts apps/web/package.json apps/web/vitest.config.ts apps/web/src/test apps/web/src/lib/use-editor-layout.ts apps/web/src/lib/use-editor-layout.test.tsx apps/web/src/lib/use-media-query.ts pnpm-lock.yaml
git commit -m "feat(web): add editor layout preferences and tokens"
```

---

### Task 3: Cálculo das posições

**Files:**
- Create: `apps/web/src/lib/margin-layout.ts`
- Test: `apps/web/src/lib/margin-layout.test.ts`

**Interfaces:**
- Produces: `MarginCard = { id: string; desiredTop: number | null; height: number }`
- Produces: `MarginLayout = { positions: Array<{ id: string; top: number }>; bottom: number }`
- Produces: `layoutMarginCards(cards: MarginCard[], startTop: number, gap?: number): MarginLayout`
- Produces: `sameMarginLayout(a: MarginLayout | null, b: MarginLayout | null): boolean`

- [ ] **Step 1: Escrever os testes**

```ts
import { describe, expect, it } from "vitest";
import { layoutMarginCards, sameMarginLayout } from "./margin-layout";

describe("layoutMarginCards", () => {
  it("keeps distant cards next to their anchors", () => {
    expect(
      layoutMarginCards(
        [
          { id: "b", desiredTop: 400, height: 80 },
          { id: "a", desiredTop: 100, height: 50 },
        ],
        40,
      ),
    ).toEqual({
      positions: [
        { id: "a", top: 100 },
        { id: "b", top: 400 },
      ],
      bottom: 480,
    });
  });

  it("pushes close cards down without overlap and breaks ties by id", () => {
    expect(
      layoutMarginCards(
        [
          { id: "b", desiredTop: 100, height: 30 },
          { id: "a", desiredTop: 100, height: 90 },
        ],
        0,
      ).positions,
    ).toEqual([
      { id: "a", top: 100 },
      { id: "b", top: 202 },
    ]);
  });

  it("puts cards without position first and respects the general area", () => {
    expect(
      layoutMarginCards(
        [
          { id: "anchored", desiredTop: 10, height: 40 },
          { id: "orphan", desiredTop: null, height: 20 },
        ],
        80,
      ),
    ).toEqual({
      positions: [
        { id: "orphan", top: 80 },
        { id: "anchored", top: 112 },
      ],
      bottom: 152,
    });
  });

  it("handles an empty list", () => {
    expect(layoutMarginCards([], 60)).toEqual({ positions: [], bottom: 60 });
  });
});

describe("sameMarginLayout", () => {
  it("compares positions, order and height", () => {
    const layout = { positions: [{ id: "a", top: 10 }], bottom: 40 };
    expect(sameMarginLayout(layout, { positions: [{ id: "a", top: 10 }], bottom: 40 })).toBe(true);
    expect(sameMarginLayout(layout, { ...layout, bottom: 41 })).toBe(false);
    expect(sameMarginLayout(layout, null)).toBe(false);
    expect(sameMarginLayout(null, null)).toBe(true);
  });
});
```

- [ ] **Step 2: Confirmar que os testes falham**

Run: `pnpm --filter @margem/web exec vitest run src/lib/margin-layout.test.ts`

Expected: FAIL, porque o módulo não existe.

- [ ] **Step 3: Implementar**

```ts
export interface MarginCard {
  id: string;
  desiredTop: number | null;
  height: number;
}

export interface MarginLayout {
  positions: Array<{ id: string; top: number }>;
  bottom: number;
}

export function layoutMarginCards(
  cards: MarginCard[],
  startTop: number,
  gap = 12,
): MarginLayout {
  const sorted = [...cards].sort((a, b) => {
    if (a.desiredTop !== b.desiredTop) {
      if (a.desiredTop === null) return -1;
      if (b.desiredTop === null) return 1;
      return a.desiredTop - b.desiredTop;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  let nextTop = startTop;
  let bottom = startTop;
  const positions = sorted.map((card) => {
    const top = Math.max(card.desiredTop ?? nextTop, nextTop);
    bottom = top + card.height;
    nextTop = bottom + gap;
    return { id: card.id, top };
  });
  return { positions, bottom };
}

export function sameMarginLayout(a: MarginLayout | null, b: MarginLayout | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.bottom !== b.bottom || a.positions.length !== b.positions.length) return false;
  return a.positions.every((position, index) => {
    const other = b.positions[index];
    return position.id === other?.id && position.top === other.top;
  });
}
```

- [ ] **Step 4: Confirmar que os testes passam**

Run: `pnpm --filter @margem/web exec vitest run src/lib/margin-layout.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit, só com autorização da Mari**

```bash
git add apps/web/src/lib/margin-layout.ts apps/web/src/lib/margin-layout.test.ts
git commit -m "feat(web): calculate margin card positions"
```

---

### Task 4: Ações do editor e barra de formatação

**Files:**
- Modify: `apps/web/src/components/editor/quote-range.ts`
- Modify: `apps/web/src/components/editor/quote-range.test.ts`
- Create: `apps/web/src/components/editor/editor-actions.ts`
- Create: `apps/web/src/components/editor/editor-toolbar.tsx`
- Test: `apps/web/src/components/editor/editor-toolbar.test.tsx`
- Modify: `apps/web/src/components/editor/selection-toolbar.tsx`
- Modify: `apps/web/src/components/editor/note-editor.tsx`
- Modify: `apps/web/src/messages/pt-br.ts`

**Interfaces:**
- Produces: `hasUsableSelection(editor: Editor): boolean`
- Produces: `getQuestionDraft(editor: Editor): QuestionAnchorDraft | null`
- Produces: `toggleCloze(editor: Editor): boolean`
- Produces: `NoteEditorApi = { editor: Editor; applyCloze(blockId, quote): boolean; getAnchorTop(anchor: { blockId: string; quote: string }): number | null }`
- Produces: `<EditorToolbar editor onCreateQuestion />`

- [ ] **Step 1: Escrever o teste de trechos em listas**

Em `quote-range.test.ts`, acrescentar:

```ts
it("finds a quote by the id of a paragraph inside a list", () => {
  const nested = schema.nodeFromJSON({
    type: "doc",
    content: [
      {
        type: "bulletList",
        attrs: { blockId: "list" },
        content: [
          {
            type: "listItem",
            content: [
              {
                type: "paragraph",
                attrs: { blockId: "item" },
                content: [{ type: "text", text: "Atomicity: tudo ou nada" }],
              },
            ],
          },
        ],
      },
    ],
  });
  const range = findQuoteRange(nested, "item", "tudo ou nada");
  expect(range ? nested.textBetween(range.from, range.to) : null).toBe("tudo ou nada");
});
```

- [ ] **Step 2: Confirmar que o teste falha**

Run: `pnpm --filter @margem/web exec vitest run src/components/editor/quote-range.test.ts`

Expected: FAIL. A função devolve `null`, porque só procura nos blocos principais.

- [ ] **Step 3: Procurar em todos os níveis**

Trocar o bloco `doc.forEach(...)` de `findQuoteRange` por:

```ts
doc.descendants((block, offset) => {
  if (range) return false;
  if (block.attrs.blockId !== blockId) return true;

  let text = "";
  const positions: number[] = [];
  block.descendants((child, pos) => {
    if (!child.isText || !child.text) return;
    const start = offset + 1 + pos;
    for (let i = 0; i < child.text.length; i++) positions.push(start + i);
    text += child.text;
  });

  const index = text.indexOf(target);
  if (index >= 0) {
    range = { from: positions[index]!, to: positions[index + target.length - 1]! + 1 };
  }
  return false;
});
```

Run: `pnpm --filter @margem/web exec vitest run src/components/editor/quote-range.test.ts`

Expected: PASS, incluindo os testes que já existiam.

- [ ] **Step 4: Escrever os testes das ações e da barra**

Criar `editor-toolbar.test.tsx`:

```tsx
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BlockId } from "./block-id";
import { Cloze } from "./cloze-mark";
import { getQuestionDraft, hasUsableSelection, toggleCloze } from "./editor-actions";
import { EditorToolbar } from "./editor-toolbar";

let editor: Editor | null = null;

function createEditor() {
  editor = new Editor({
    element: document.createElement("div"),
    extensions: [StarterKit, Cloze, BlockId],
    content: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { blockId: "block" },
          content: [{ type: "text", text: "O líder coordena o grupo" }],
        },
      ],
    },
  });
  return editor;
}

afterEach(() => {
  editor?.destroy();
  editor = null;
});

describe("editor actions", () => {
  it("prepares a question and toggles a cloze from the same selection", () => {
    const current = createEditor();
    current.commands.setTextSelection({ from: 3, to: 8 });
    expect(hasUsableSelection(current)).toBe(true);
    expect(getQuestionDraft(current)).toEqual({
      blockId: "block",
      quote: "líder",
      prefix: "O ",
      suffix: " coordena o grupo",
    });
    expect(toggleCloze(current)).toBe(true);
    expect(current.isActive("cloze")).toBe(true);
  });

  it("does nothing without a selection", () => {
    const current = createEditor();
    current.commands.setTextSelection(1);
    expect(hasUsableSelection(current)).toBe(false);
    expect(getQuestionDraft(current)).toBeNull();
    expect(toggleCloze(current)).toBe(false);
  });
});

describe("EditorToolbar", () => {
  it("enables study actions only for a selection and creates a question", () => {
    const current = createEditor();
    const onCreateQuestion = vi.fn();
    render(<EditorToolbar editor={current} onCreateQuestion={onCreateQuestion} />);
    const question = screen.getByRole("button", { name: "Pergunta" });
    expect(question).toBeDisabled();
    expect(
      screen.getByText("Selecione um trecho pra usar Lacuna ou Pergunta."),
    ).toBeInTheDocument();

    act(() => {
      current.commands.setTextSelection({ from: 3, to: 8 });
    });
    expect(question).toBeEnabled();
    expect(fireEvent.mouseDown(question)).toBe(false);
    fireEvent.click(question);
    expect(onCreateQuestion).toHaveBeenCalledWith(
      expect.objectContaining({ blockId: "block", quote: "líder" }),
    );
  });

  it("shows when a format is active", () => {
    const current = createEditor();
    render(<EditorToolbar editor={current} onCreateQuestion={vi.fn()} />);
    act(() => {
      current.commands.setTextSelection({ from: 3, to: 8 });
      current.commands.toggleBold();
    });
    expect(screen.getByRole("button", { name: "Negrito" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});
```

Run: `pnpm --filter @margem/web exec vitest run src/components/editor/editor-toolbar.test.tsx`

Expected: FAIL, porque os módulos não existem.

- [ ] **Step 5: Criar as ações compartilhadas**

Criar `editor-actions.ts`:

```ts
import type { Editor } from "@tiptap/core";
import type { QuestionAnchorDraft } from "./selection-toolbar";
import "./cloze-mark";

export function hasUsableSelection(editor: Editor): boolean {
  const { from, to, empty } = editor.state.selection;
  if (empty || editor.isActive("codeBlock")) return false;
  return editor.state.doc.textBetween(from, to, " ").trim().length > 0;
}

export function getQuestionDraft(editor: Editor): QuestionAnchorDraft | null {
  if (!hasUsableSelection(editor)) return null;
  const { from, to, $from } = editor.state.selection;
  const blockId = $from.parent.attrs.blockId;
  if (typeof blockId !== "string" || !blockId) return null;

  const blockStart = $from.start();
  const blockEnd = $from.end();
  return {
    blockId,
    quote: editor.state.doc.textBetween(from, to, " ").trim(),
    prefix: editor.state.doc
      .textBetween(Math.max(blockStart, from - 40), from, " ")
      .slice(-40),
    suffix: editor.state.doc
      .textBetween(to, Math.max(to, Math.min(blockEnd, to + 40)), " ")
      .slice(0, 40),
  };
}

export function toggleCloze(editor: Editor): boolean {
  return hasUsableSelection(editor) && editor.chain().focus().toggleCloze().run();
}
```

Em `selection-toolbar.tsx`, importar:

```ts
import { getQuestionDraft, hasUsableSelection, toggleCloze } from "./editor-actions";
```

Trocar `handleQuestionClick`, `shouldShow` e o `onClick` da lacuna por:

```tsx
function handleQuestionClick() {
  const draft = getQuestionDraft(editor);
  if (draft) onCreateQuestion(draft);
}
```

```tsx
shouldShow={({ editor: current }) => hasUsableSelection(current)}
```

```tsx
onClick={() => toggleCloze(editor)}
```

- [ ] **Step 6: Criar a barra**

Em `messages.editor`:

```ts
formattingLabel: "Formatação",
clozeAction: "Lacuna",
questionAction: "Pergunta",
selectionHint: "Selecione um trecho pra usar Lacuna ou Pergunta.",
```

Criar `editor-toolbar.tsx`:

```tsx
"use client";

import { cn } from "@margem/config/cn";
import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { Bold, Code, Heading2, Highlighter, Italic, List, MessageSquarePlus } from "lucide-react";
import * as React from "react";
import { messages } from "../../messages/pt-br";
import { getQuestionDraft, hasUsableSelection, toggleCloze } from "./editor-actions";
import type { QuestionAnchorDraft } from "./selection-toolbar";

interface EditorToolbarProps {
  editor: Editor;
  onCreateQuestion: (draft: QuestionAnchorDraft) => void;
}

interface ToolProps {
  label: string;
  active?: boolean;
  disabled?: boolean;
  describedBy?: string;
  onClick: () => void;
  children: React.ReactNode;
}

function Tool({ label, active, disabled, describedBy, onClick, children }: ToolProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-describedby={describedBy}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-11 items-center gap-2 rounded-sm px-2.5 text-xs font-medium text-ink transition-colors duration-fast ease-margem-out hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-bic disabled:cursor-not-allowed disabled:text-ink-muted md:min-h-9",
        active && "bg-selected",
      )}
    >
      {children}
      <span>{label}</span>
    </button>
  );
}

export function EditorToolbar({ editor, onCreateQuestion }: EditorToolbarProps) {
  const hintId = React.useId();
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      heading: current.isActive("heading", { level: 2 }),
      list: current.isActive("bulletList"),
      code: current.isActive("codeBlock"),
      cloze: current.isActive("cloze"),
      selection: hasUsableSelection(current),
      question: getQuestionDraft(current) !== null,
    }),
  });
  const icon = "h-4 w-4";

  return (
    <div
      role="group"
      aria-label={messages.editor.formattingLabel}
      className="flex flex-wrap items-center gap-0.5 border-b border-line bg-paper px-4 py-1.5"
    >
      <Tool
        label={messages.editor.bold}
        active={state.bold}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <Bold className={icon} strokeWidth={1.5} aria-hidden="true" />
      </Tool>
      <Tool
        label={messages.editor.italic}
        active={state.italic}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <Italic className={icon} strokeWidth={1.5} aria-hidden="true" />
      </Tool>
      <Tool
        label={messages.editor.blocks.h2.label}
        active={state.heading}
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
      >
        <Heading2 className={icon} strokeWidth={1.5} aria-hidden="true" />
      </Tool>
      <Tool
        label={messages.editor.blocks.bullet.label}
        active={state.list}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <List className={icon} strokeWidth={1.5} aria-hidden="true" />
      </Tool>
      <Tool
        label={messages.editor.blocks.code.label}
        active={state.code}
        onClick={() => editor.chain().focus().toggleCodeBlock().run()}
      >
        <Code className={icon} strokeWidth={1.5} aria-hidden="true" />
      </Tool>
      <span aria-hidden="true" className="mx-2 h-5 w-px bg-line" />
      <Tool
        label={messages.editor.clozeAction}
        active={state.cloze}
        disabled={!state.selection}
        describedBy={state.selection ? undefined : hintId}
        onClick={() => toggleCloze(editor)}
      >
        <Highlighter className={icon} strokeWidth={1.5} aria-hidden="true" />
      </Tool>
      <Tool
        label={messages.editor.questionAction}
        disabled={!state.question}
        describedBy={state.question ? undefined : hintId}
        onClick={() => {
          const draft = getQuestionDraft(editor);
          if (draft) onCreateQuestion(draft);
        }}
      >
        <MessageSquarePlus className={icon} strokeWidth={1.5} aria-hidden="true" />
      </Tool>
      {!state.selection || !state.question ? (
        <span id={hintId} className="text-xs text-ink-muted md:ml-auto">
          {messages.editor.selectionHint}
        </span>
      ) : null}
    </div>
  );
}
```

- [ ] **Step 7: Expor o editor e a posição das âncoras**

Em `note-editor.tsx`, importar `Editor` como tipo de `@tiptap/core` e trocar `NoteEditorApi`:

```ts
export interface NoteEditorApi {
  editor: Editor;
  applyCloze: (blockId: string, quote: string) => boolean;
  getAnchorTop: (anchor: { blockId: string; quote: string }) => number | null;
}
```

No objeto passado para `onReady`, acrescentar:

```ts
editor,
getAnchorTop: ({ blockId, quote }) => {
  const range = findQuoteRange(editor.state.doc, blockId, quote);
  if (range) return editor.view.coordsAtPos(range.from).top;
  const block = editor.view.dom.querySelector(`[data-block-id="${CSS.escape(blockId)}"]`);
  return block?.getBoundingClientRect().top ?? null;
},
```

- [ ] **Step 8: Confirmar que tudo passa**

Run: `pnpm --filter @margem/web test && pnpm --filter @margem/web typecheck && pnpm --filter @margem/web lint`

Expected: PASS.

- [ ] **Step 9: Commit, só com autorização da Mari**

```bash
git add apps/web/src/components/editor apps/web/src/messages/pt-br.ts
git commit -m "feat(editor): add the formatting toolbar"
```

---

### Task 5: Painel de material

**Files:**
- Modify: `packages/ui/package.json`, `pnpm-lock.yaml`
- Create: `packages/ui/src/focus-scope.ts`
- Modify: `packages/ui/src/index.ts`
- Create: `apps/web/src/components/editor/material-panel.tsx`
- Test: `apps/web/src/components/editor/material-panel.test.tsx`
- Modify: `apps/web/src/messages/pt-br.ts`

**Interfaces:**
- Consumes: `useMediaQuery(query)`
- Produces: `APP_SHELL_ID = "app-shell"` e `MATERIAL_PANEL_ID = "material-panel"`
- Produces: `<MaterialPanel open onClose>{children}</MaterialPanel>`

- [ ] **Step 1: Instalar o primitivo e escrever os testes**

Run: `pnpm --filter @margem/ui add @radix-ui/react-focus-scope`

Criar `packages/ui/src/focus-scope.ts`:

```ts
export { FocusScope } from "@radix-ui/react-focus-scope";
```

Exportar em `packages/ui/src/index.ts`:

```ts
export * from "./focus-scope";
```

Criar `material-panel.test.tsx`:

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { APP_SHELL_ID, MaterialPanel } from "./material-panel";

let mobile = false;

function Draft({ onOpenMaterial }: { onOpenMaterial: () => void }) {
  const [value, setValue] = React.useState("");
  return (
    <>
      <input
        aria-label="Rascunho"
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <button type="button" onClick={onOpenMaterial}>
        Abrir o material
      </button>
    </>
  );
}

function Example({
  open,
  onClose,
  onOpenMaterial,
}: {
  open: boolean;
  onClose: () => void;
  onOpenMaterial: () => void;
}) {
  return (
    <>
      <div id={APP_SHELL_ID}>Nota</div>
      <MaterialPanel open={open} onClose={onClose}>
        <Draft onOpenMaterial={onOpenMaterial} />
      </MaterialPanel>
    </>
  );
}

beforeEach(() => {
  mobile = false;
  vi.stubGlobal("matchMedia", () => ({
    matches: mobile,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});

describe("MaterialPanel", () => {
  it("keeps its content and never opens the source when toggled", () => {
    const onOpenMaterial = vi.fn();
    const props = { onClose: vi.fn(), onOpenMaterial };
    const view = render(<Example open {...props} />);
    fireEvent.change(screen.getByLabelText("Rascunho"), { target: { value: "Minha aula" } });
    view.rerender(<Example open={false} {...props} />);
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    view.rerender(<Example open {...props} />);
    expect(screen.getByLabelText("Rascunho")).toHaveValue("Minha aula");
    expect(onOpenMaterial).not.toHaveBeenCalled();
  });

  it("is non-modal on desktop and closes with Escape", () => {
    const onClose = vi.fn();
    render(<Example open onClose={onClose} onOpenMaterial={vi.fn()} />);
    const panel = screen.getByRole("complementary", { name: "Material de apoio" });
    expect(panel).not.toHaveAttribute("aria-modal");
    expect(document.getElementById(APP_SHELL_ID)).not.toHaveAttribute("inert");
    expect(screen.getByRole("button", { name: "Fechar material" })).toHaveFocus();
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("is modal on mobile and releases the page when closed", () => {
    mobile = true;
    const props = { onClose: vi.fn(), onOpenMaterial: vi.fn() };
    const view = render(<Example open {...props} />);
    expect(screen.getByRole("dialog", { name: "Material de apoio" })).toHaveAttribute(
      "aria-modal",
      "true",
    );
    expect(document.getElementById(APP_SHELL_ID)).toHaveAttribute("inert");
    view.rerender(<Example open={false} {...props} />);
    expect(document.getElementById(APP_SHELL_ID)).not.toHaveAttribute("inert");
  });
});
```

- [ ] **Step 2: Confirmar que os testes falham**

Run: `pnpm --filter @margem/web exec vitest run src/components/editor/material-panel.test.tsx`

Expected: FAIL, porque o painel não existe.

- [ ] **Step 3: Implementar o painel**

Acrescentar a `messages` um novo grupo, depois de `editor`:

```ts
layout: {
  material: "Material",
  materialTitle: "Material de apoio",
  closeMaterial: "Fechar material",
},
```

Criar `material-panel.tsx`:

```tsx
"use client";

import { FocusScope } from "@margem/ui";
import { X } from "lucide-react";
import * as React from "react";
import { createPortal } from "react-dom";
import { useMediaQuery } from "../../lib/use-media-query";
import { messages } from "../../messages/pt-br";

export const APP_SHELL_ID = "app-shell";
export const MATERIAL_PANEL_ID = "material-panel";

interface MaterialPanelProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

export function MaterialPanel({ open, onClose, children }: MaterialPanelProps) {
  const titleId = React.useId();
  const closeRef = React.useRef<HTMLButtonElement>(null);
  const isMobile = useMediaQuery("(max-width: 767px)");
  const modal = open && isMobile;

  React.useLayoutEffect(() => {
    if (!modal) return;
    const shell = document.getElementById(APP_SHELL_ID);
    shell?.setAttribute("inert", "");
    return () => shell?.removeAttribute("inert");
  }, [modal]);

  React.useEffect(() => {
    if (open) closeRef.current?.focus();
  }, [open]);

  return createPortal(
    <FocusScope
      asChild
      loop={modal}
      trapped={modal}
      onMountAutoFocus={(event) => event.preventDefault()}
      onUnmountAutoFocus={(event) => event.preventDefault()}
    >
      <div
        id={MATERIAL_PANEL_ID}
        role={modal ? "dialog" : "complementary"}
        aria-modal={modal || undefined}
        aria-labelledby={titleId}
        hidden={!open}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.defaultPrevented) return;
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }}
        className="fixed inset-0 z-40 flex flex-col gap-4 overflow-y-auto border-line bg-margin p-5 text-ink shadow-pop md:top-(--editor-header-height) md:left-auto md:w-material md:border-l"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-xl font-semibold">
            {messages.layout.materialTitle}
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={messages.layout.closeMaterial}
            className="inline-flex h-11 w-11 items-center justify-center rounded-md transition-colors duration-fast hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic"
          >
            <X className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </FocusScope>,
    document.body,
  );
}
```

- [ ] **Step 4: Confirmar que tudo passa**

Run: `pnpm --filter @margem/ui test && pnpm --filter @margem/web test && pnpm --filter @margem/web typecheck`

Expected: PASS.

- [ ] **Step 5: Commit, só com autorização da Mari**

```bash
git add packages/ui apps/web/src/components/editor/material-panel.tsx apps/web/src/components/editor/material-panel.test.tsx apps/web/src/messages/pt-br.ts pnpm-lock.yaml
git commit -m "feat(editor): add the study material panel"
```

---

### Task 6: Barra lateral e estrutura da página

**Files:**
- Create: `apps/web/src/lib/note-count.ts`
- Test: `apps/web/src/lib/note-count.test.ts`
- Create: `apps/web/src/lib/use-header-height.ts`
- Modify: `apps/web/src/components/notebook-sidebar.tsx`
- Modify: `apps/web/src/components/theme-toggle.tsx`
- Modify: `apps/web/src/components/notebook-search.tsx`
- Test: `apps/web/src/components/notebook-sidebar.test.tsx`
- Modify: `apps/web/src/components/note-workspace.tsx`
- Modify: `apps/web/src/app/page.tsx`
- Modify: `apps/web/src/app/globals.css`
- Modify: `packages/ui/src/sidebar-item.tsx`
- Modify: `apps/web/src/messages/pt-br.ts`

**Interfaces:**
- Consumes: `useEditorLayout()`, `APP_SHELL_ID`, `NotebookDto.noteCount`
- Produces: `changeNoteCount(notebook: NotebookDto, delta: number): NotebookDto`
- Produces: `useHeaderHeight(topbar: HTMLElement | null, toolbar: HTMLElement | null): void`
- Produces: estados `topbarSlot` e `toolbarSlot`, do tipo `HTMLElement | null`, em `page.tsx`

- [ ] **Step 1: Escrever os testes**

Criar `note-count.test.ts`:

```ts
import type { NotebookDto } from "@margem/shared";
import { describe, expect, it } from "vitest";
import { changeNoteCount } from "./note-count";

const notebook: NotebookDto = {
  id: "nb",
  name: "Redes",
  color: "bic",
  createdAt: "2026-11-30T00:00:00.000Z",
  updatedAt: "2026-11-30T00:00:00.000Z",
};

describe("changeNoteCount", () => {
  it("updates a known count without going below zero", () => {
    expect(changeNoteCount({ ...notebook, noteCount: 2 }, 1).noteCount).toBe(3);
    expect(changeNoteCount({ ...notebook, noteCount: 0 }, -1).noteCount).toBe(0);
  });

  it("keeps an unknown count unknown", () => {
    expect(changeNoteCount(notebook, 1)).toBe(notebook);
  });
});
```

Criar `notebook-sidebar.test.tsx`:

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { NotebookSidebar } from "./notebook-sidebar";

type SidebarProps = React.ComponentProps<typeof NotebookSidebar>;

const props: SidebarProps = {
  user: { id: "user", email: "pessoa@margem.local" } as SidebarProps["user"],
  notebooks: [
    {
      id: "nb",
      name: "System Design",
      color: "bic",
      createdAt: "2026-11-30T00:00:00.000Z",
      updatedAt: "2026-11-30T00:00:00.000Z",
      notes: [],
      noteCount: 2,
    },
  ],
  selectedNotebookId: "nb",
  selectedNoteId: null,
  desktopOpen: true,
  collapseRef: React.createRef<HTMLButtonElement>(),
  onCollapse: vi.fn(),
  onSelectNotebook: vi.fn(),
  onSelectNote: vi.fn(),
  onStartNewNotebook: vi.fn(),
  onCreateNote: vi.fn(),
  onLoadMoreNotes: vi.fn(async () => undefined),
  onDeleteNote: vi.fn(async () => undefined),
  onLogout: vi.fn(),
  onLogoutAll: vi.fn(),
};

describe("NotebookSidebar", () => {
  it("offers collapse, search and the total note count", () => {
    const onCollapse = vi.fn();
    render(<NotebookSidebar {...props} onCollapse={onCollapse} />);
    fireEvent.click(screen.getByRole("button", { name: "Fechar barra lateral" }));
    expect(onCollapse).toHaveBeenCalledOnce();
    expect(screen.getByRole("searchbox")).toBeInTheDocument();
    expect(screen.getByText("2 notas")).toHaveClass("sr-only");
  });

  it("keeps the search text when the sidebar closes", () => {
    const view = render(<NotebookSidebar {...props} />);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ACID" } });
    view.rerender(<NotebookSidebar {...props} desktopOpen={false} />);
    expect(screen.getByRole("searchbox")).toHaveValue("ACID");
    expect(screen.getByRole("complementary")).toHaveClass("md:hidden");
  });
});
```

- [ ] **Step 2: Confirmar que os testes falham**

Run: `pnpm --filter @margem/web test`

Expected: FAIL, porque as funções e as novas props não existem.

- [ ] **Step 3: Criar as funções auxiliares**

Criar `note-count.ts`:

```ts
import type { NotebookDto } from "@margem/shared";

export function changeNoteCount(notebook: NotebookDto, delta: number): NotebookDto {
  if (notebook.noteCount === undefined) return notebook;
  return { ...notebook, noteCount: Math.max(0, notebook.noteCount + delta) };
}
```

Criar `use-header-height.ts`:

```ts
"use client";

import * as React from "react";

export function useHeaderHeight(topbar: HTMLElement | null, toolbar: HTMLElement | null): void {
  React.useLayoutEffect(() => {
    if (!topbar || !toolbar) return;
    const root = document.documentElement;
    const desktop = window.matchMedia("(min-width: 768px)");
    const update = () => {
      const topbarHeight = topbar.offsetHeight;
      const toolbarHeight = desktop.matches ? toolbar.offsetHeight : 0;
      root.style.setProperty("--editor-topbar-height", `${topbarHeight}px`);
      root.style.setProperty("--editor-header-height", `${topbarHeight + toolbarHeight}px`);
    };
    const observer = new ResizeObserver(update);
    observer.observe(topbar);
    observer.observe(toolbar);
    desktop.addEventListener("change", update);
    update();
    return () => {
      observer.disconnect();
      desktop.removeEventListener("change", update);
      root.style.removeProperty("--editor-topbar-height");
      root.style.removeProperty("--editor-header-height");
    };
  }, [topbar, toolbar]);
}
```

Em `globals.css`:

```css
.ProseMirror [data-block-id] {
  scroll-margin-top: calc(var(--editor-header-height, 0px) + 1rem);
}
```

- [ ] **Step 4: Atualizar a barra lateral**

Em `messages.notebooks`:

```ts
closeSidebar: "Fechar barra lateral",
noteCount: (count: number) => (count === 1 ? "1 nota" : `${count} notas`),
```

Em `SidebarItem`, trocar os estilos de `active`:

```ts
true: "bg-selected font-medium text-ink",
false: "text-ink-muted hover:bg-hover hover:text-ink",
```

Em `NotebookSidebarProps`, acrescentar e receber no componente:

```ts
desktopOpen: boolean;
collapseRef: React.RefObject<HTMLButtonElement | null>;
onCollapse: () => void;
```

Importar `ChevronsLeft` de `lucide-react` e `NotebookSearch` de `./notebook-search`. Trocar as classes do `<aside>`:

```tsx
className={cn(
  "fixed inset-y-0 left-0 z-30 flex w-72 flex-col border-r border-line bg-sidebar transition-transform duration-base ease-margem-out md:visible md:sticky md:top-0 md:h-dvh md:w-sidebar md:shrink-0 md:translate-x-0",
  mobileOpen ? "translate-x-0" : "invisible -translate-x-full",
  !desktopOpen && "md:hidden",
)}
```

Depois de `<ThemeToggle />`:

```tsx
<button
  ref={collapseRef}
  type="button"
  onClick={onCollapse}
  aria-label={messages.notebooks.closeSidebar}
  title={messages.notebooks.closeSidebar}
  className="hidden rounded-md p-1.5 text-ink-muted transition-colors duration-fast hover:bg-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic md:inline-flex"
>
  <ChevronsLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
</button>
```

No começo do `<div className="px-3 pt-3">`:

```tsx
{selectedNotebookId ? (
  <NotebookSearch
    notebookId={selectedNotebookId}
    onSelectNote={(noteId) => onSelectNote(selectedNotebookId, noteId)}
  />
) : null}
```

Depois do nome do caderno, dentro de `SidebarItem`:

```tsx
{notebook.noteCount !== undefined ? (
  <span className="ml-auto shrink-0 text-xs text-ink-muted">
    <span aria-hidden="true">{notebook.noteCount}</span>
    <span className="sr-only">{messages.notebooks.noteCount(notebook.noteCount)}</span>
  </span>
) : null}
```

Mover o botão "Novo caderno" do cabeçalho da seção para depois do `</ul>` que contém todos os cadernos:

```tsx
<Button
  type="button"
  variant="ghost"
  size="sm"
  className="mt-3 min-h-11 md:min-h-9"
  onClick={onStartNewNotebook}
>
  <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
  <span>{messages.notebooks.newNotebook}</span>
</Button>
```

Nesse arquivo, trocar as bordas da estrutura de `border-margin-rule` para `border-line`. Trocar também `hover:bg-paper` por `hover:bg-hover`.

Para as áreas de toque terem 44 px no celular:

- acrescentar `min-h-11 md:min-h-0` às classes base de `SidebarItem`;
- acrescentar `inline-flex min-h-11 min-w-11 items-center justify-center md:min-h-0 md:min-w-0` aos botões da barra lateral que só têm ícone, menos "«", que não aparece no celular;
- acrescentar `min-h-11 md:min-h-0` aos três links e aos botões "Mostrar mais notas", de sair e da confirmação de exclusão;
- nas notas, trocar `pr-8` por `pr-12 md:pr-8`, para o título não ficar embaixo da lixeira;
- em `ThemeToggle`, acrescentar `inline-flex min-h-11 min-w-11 items-center justify-center md:min-h-0 md:min-w-0`;
- em `NotebookSearch`, acrescentar `min-h-11 md:min-h-9` ao campo e aos resultados clicáveis. No botão de limpar, usar `inline-flex min-h-11 min-w-11 items-center justify-center md:min-h-0 md:min-w-0`.

- [ ] **Step 5: Atualizar a página**

Em `page.tsx`, acrescentar os imports:

```tsx
import { Menu, PanelLeft } from "lucide-react";
import { APP_SHELL_ID } from "../components/editor/material-panel";
import { changeNoteCount } from "../lib/note-count";
import { useEditorLayout } from "../lib/use-editor-layout";
import { useHeaderHeight } from "../lib/use-header-height";
```

Remover o import antigo de `Menu` e o de `ThemeToggle`. Depois dos refs atuais:

```tsx
const { layout, updateLayout } = useEditorLayout();
const [topbar, setTopbar] = React.useState<HTMLElement | null>(null);
const [topbarSlot, setTopbarSlot] = React.useState<HTMLElement | null>(null);
const [toolbarSlot, setToolbarSlot] = React.useState<HTMLElement | null>(null);
const sidebarCollapseRef = React.useRef<HTMLButtonElement>(null);
const sidebarOpenRef = React.useRef<HTMLButtonElement>(null);
const sidebarWasOpenRef = React.useRef(layout.sidebarOpen);
useHeaderHeight(topbar, toolbarSlot);

React.useEffect(() => {
  if (sidebarWasOpenRef.current === layout.sidebarOpen) return;
  sidebarWasOpenRef.current = layout.sidebarOpen;
  (layout.sidebarOpen ? sidebarCollapseRef : sidebarOpenRef).current?.focus();
}, [layout.sidebarOpen]);
```

Em `handleCreateNote`, trocar o objeto do caderno atualizado:

```tsx
? {
    ...changeNoteCount(nb, 1),
    notes: [
      {
        id: created.id,
        notebookId: created.notebookId,
        title: created.title,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
      },
      ...(nb.notes ?? []),
    ],
  }
```

Em `handleDeleteNote`:

```tsx
prev.map((nb) =>
  nb.id === notebookId ? { ...changeNoteCount(nb, -1), notes: remaining } : nb,
),
```

Acrescentar `id={APP_SHELL_ID}` à `<div className="flex min-h-screen bg-ground">`. Em `NotebookSidebar`, acrescentar:

```tsx
desktopOpen={layout.sidebarOpen}
collapseRef={sidebarCollapseRef}
onCollapse={() => updateLayout({ sidebarOpen: false })}
```

Trocar `<div className="flex flex-1 flex-col">` por `<div className="flex min-w-0 flex-1 flex-col">`. Trocar o `<header>` atual por:

```tsx
<header
  ref={setTopbar}
  className="sticky top-0 z-20 flex min-h-15 flex-wrap items-center gap-2 border-b border-line bg-paper px-4 py-2"
>
  <button
    type="button"
    onClick={() => setMobileMenuOpen(true)}
    aria-label={messages.notebooks.openMenu}
    className="inline-flex h-11 w-11 items-center justify-center rounded-md text-ink hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic md:hidden"
  >
    <Menu className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
  </button>
  {!layout.sidebarOpen ? (
    <button
      ref={sidebarOpenRef}
      type="button"
      onClick={() => updateLayout({ sidebarOpen: true })}
      className="hidden min-h-9 items-center gap-2 rounded-md border border-line px-3 text-sm font-medium text-ink transition-colors duration-fast hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic md:inline-flex"
    >
      <PanelLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
      <span>{messages.notebooks.sectionTitle}</span>
    </button>
  ) : null}
  {!selectedNote || creatingNotebook ? (
    <span className="text-sm font-medium text-ink">
      {creatingNotebook
        ? messages.notebooks.newNotebook
        : (selectedNotebook?.name ?? messages.appName)}
    </span>
  ) : null}
  <div ref={setTopbarSlot} className="min-w-0 flex-1" />
</header>
<div
  ref={setToolbarSlot}
  className="md:sticky md:top-(--editor-topbar-height) md:z-10"
/>
```

Em `<NoteWorkspace>`, remover `onSelectNote`. Em `note-workspace.tsx`, remover essa prop, o import de `NotebookSearch` e o trecho que mostra a busca.

- [ ] **Step 6: Confirmar que tudo passa**

Run: `pnpm --filter @margem/web test && pnpm --filter @margem/ui test && pnpm typecheck && pnpm lint`

Expected: PASS. No navegador, a barra fecha e abre com o foco no botão certo, e a nota atual continua funcionando.

- [ ] **Step 7: Commit, só com autorização da Mari**

```bash
git add apps/web/src/lib/note-count.ts apps/web/src/lib/note-count.test.ts apps/web/src/lib/use-header-height.ts apps/web/src/components/theme-toggle.tsx apps/web/src/components/notebook-search.tsx apps/web/src/components/notebook-sidebar.tsx apps/web/src/components/notebook-sidebar.test.tsx apps/web/src/components/note-workspace.tsx apps/web/src/app/page.tsx apps/web/src/app/globals.css apps/web/src/messages/pt-br.ts packages/ui/src/sidebar-item.tsx
git commit -m "feat(web): make the notebook sidebar collapsible"
```

---

### Task 7: Topo, folha e integração do material

**Files:**
- Create: `apps/web/src/components/note-topbar.tsx`
- Test: `apps/web/src/components/note-topbar.test.tsx`
- Create: `apps/web/src/components/editor/note-sheet.tsx`
- Test: `apps/web/src/components/editor/note-sheet.test.tsx`
- Modify: `apps/web/src/components/note-workspace.tsx`
- Modify: `apps/web/src/components/editor/note-margin.tsx`
- Modify: `apps/web/src/app/page.tsx`
- Modify: `apps/web/src/messages/pt-br.ts`

**Interfaces:**
- Consumes: `topbarSlot`, `toolbarSlot`, `EditorLayout`, `EditorLayoutPatch`, `NoteEditorApi`, `EditorToolbar`, `MaterialPanel`
- Produces: `NOTE_MARGIN_ID = "note-margin"`
- Produces: `<NoteSheet mode marginOpen wide banner margin>{children}</NoteSheet>`
- Produces: `<NoteTopbar ... />`, com as props definidas no Step 3
- Produces: em `NoteWorkspace`, `editorApi: NoteEditorApi | null` e `openQuestionDraft(draft)`

- [ ] **Step 1: Escrever os testes**

Criar `note-sheet.test.tsx`:

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NoteSheet } from "./note-sheet";

describe("NoteSheet", () => {
  it.each([
    [true, false, "max-w-sheet", "max-w-note"],
    [false, false, "max-w-sheet-focus", "max-w-note"],
    [true, true, "max-w-sheet-wide", "max-w-note-wide"],
    [false, true, "max-w-sheet-focus-wide", "max-w-note-wide"],
  ])("uses the right widths for margin=%s and wide=%s", (marginOpen, wide, sheet, text) => {
    render(
      <NoteSheet mode="write" marginOpen={marginOpen} wide={wide} margin={<p>Perguntas</p>}>
        <p>Texto</p>
      </NoteSheet>,
    );
    expect(screen.getByRole("article")).toHaveClass(sheet);
    expect(screen.getByText("Texto").parentElement).toHaveClass(text);
  });

  it("hides the margin without losing what was typed", () => {
    const sheet = (marginOpen: boolean) => (
      <NoteSheet
        mode="study"
        marginOpen={marginOpen}
        wide={false}
        margin={<input aria-label="Resposta" />}
      >
        Texto
      </NoteSheet>
    );
    const view = render(sheet(true));
    fireEvent.change(screen.getByLabelText("Resposta"), { target: { value: "Tudo ou nada" } });
    view.rerender(sheet(false));
    expect(screen.getByLabelText("Resposta")).not.toBeVisible();
    view.rerender(sheet(true));
    expect(screen.getByLabelText("Resposta")).toHaveValue("Tudo ou nada");
  });
});
```

Criar `note-topbar.test.tsx`:

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { NoteTopbar } from "./note-topbar";

function setup() {
  const props: React.ComponentProps<typeof NoteTopbar> = {
    notebookName: "System Design",
    noteTitle: "Banco de dados",
    saving: false,
    mode: "write",
    onModeChange: vi.fn(),
    materialOpen: false,
    materialButtonRef: React.createRef<HTMLButtonElement>(),
    onToggleMaterial: vi.fn(),
    wide: false,
    onToggleWide: vi.fn(),
    marginOpen: false,
    onToggleMargin: vi.fn(),
    questionCount: 3,
  };
  render(<NoteTopbar {...props} />);
  return props;
}

describe("NoteTopbar", () => {
  it("shows the note and changes only the requested control", () => {
    const props = setup();
    expect(screen.getByText("Banco de dados")).toHaveAttribute("title", "Banco de dados");
    fireEvent.click(screen.getByRole("button", { name: "Texto largo" }));
    expect(props.onToggleWide).toHaveBeenCalledOnce();
    expect(props.onToggleMargin).not.toHaveBeenCalled();
    expect(props.onToggleMaterial).not.toHaveBeenCalled();
  });

  it("keeps the margin closed when study mode starts", () => {
    const props = setup();
    expect(screen.getByRole("button", { name: "Abrir margem, 3 perguntas" })).toHaveTextContent(
      "3",
    );
    fireEvent.click(screen.getByRole("button", { name: "Estudar" }));
    expect(props.onModeChange).toHaveBeenCalledWith("study");
    expect(props.onToggleMargin).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Confirmar que os testes falham**

Run: `pnpm --filter @margem/web test`

Expected: FAIL, porque os componentes não existem.

- [ ] **Step 3: Criar a folha e o topo**

Criar `note-sheet.tsx`:

```tsx
import { cn } from "@margem/config/cn";
import * as React from "react";

export const NOTE_MARGIN_ID = "note-margin";

interface NoteSheetProps {
  mode: "write" | "study";
  marginOpen: boolean;
  wide: boolean;
  banner?: React.ReactNode;
  margin: React.ReactNode;
  children: React.ReactNode;
}

export function NoteSheet({
  mode,
  marginOpen,
  wide,
  banner,
  margin,
  children,
}: NoteSheetProps) {
  const sheetWidth = marginOpen
    ? wide
      ? "max-w-sheet-wide"
      : "max-w-sheet"
    : wide
      ? "max-w-sheet-focus-wide"
      : "max-w-sheet-focus";

  return (
    <article
      className={cn(
        "mx-auto w-full rounded-sm border-t-4 bg-paper shadow-sheet transition-[max-width] duration-base ease-margem-in-out motion-reduce:transition-none",
        mode === "study" ? "border-t-marker" : "border-t-bic",
        sheetWidth,
      )}
    >
      {banner}
      <div className="lg:flex">
        <div className="min-w-0 flex-1 px-5 py-8 md:px-8 lg:px-14 lg:py-11">
          <div className={cn("mx-auto w-full", wide ? "max-w-note-wide" : "max-w-note")}>
            {children}
          </div>
        </div>
        <div
          id={NOTE_MARGIN_ID}
          hidden={!marginOpen}
          className="border-t border-margin-rule bg-margin lg:w-margin-column lg:shrink-0 lg:border-t-0 lg:border-l"
        >
          {margin}
        </div>
      </div>
    </article>
  );
}
```

Trocar o grupo `messages.layout` por:

```ts
layout: {
  material: "Material",
  materialTitle: "Material de apoio",
  closeMaterial: "Fechar material",
  wideText: "Texto largo",
  marginToggle: (open: boolean, count: number) =>
    `${open ? "Fechar" : "Abrir"} margem, ${count === 1 ? "1 pergunta" : `${count} perguntas`}`,
},
```

Criar `note-topbar.tsx`:

```tsx
"use client";

import { cn } from "@margem/config/cn";
import { MoveHorizontal, PanelRight } from "lucide-react";
import * as React from "react";
import { messages } from "../messages/pt-br";
import { MATERIAL_PANEL_ID } from "./editor/material-panel";
import { NOTE_MARGIN_ID } from "./editor/note-sheet";

interface NoteTopbarProps {
  notebookName: string;
  noteTitle: string;
  saving: boolean;
  mode: "write" | "study";
  onModeChange: (mode: "write" | "study") => void;
  materialOpen: boolean;
  materialButtonRef: React.RefObject<HTMLButtonElement | null>;
  onToggleMaterial: () => void;
  wide: boolean;
  onToggleWide: () => void;
  marginOpen: boolean;
  onToggleMargin: () => void;
  questionCount: number;
}

const control =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md px-3 text-sm font-medium text-ink transition-colors duration-fast ease-margem-out hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic md:min-h-9 md:min-w-9";

export function NoteTopbar(props: NoteTopbarProps) {
  const title = props.noteTitle.trim() || messages.notebooks.untitledNote;
  const marginLabel = messages.layout.marginToggle(props.marginOpen, props.questionCount);

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <div className="flex min-w-0 flex-1 basis-56 items-center gap-2 text-sm">
        <span className="max-w-40 truncate text-ink-muted" title={props.notebookName}>
          {props.notebookName}
        </span>
        <span aria-hidden="true" className="text-ink-muted">
          /
        </span>
        <span className="min-w-0 truncate font-medium text-ink" title={title}>
          {title}
        </span>
        <span className="shrink-0 text-xs text-ink-muted">
          {props.saving ? messages.notes.saving : messages.notes.saved}
        </span>
      </div>
      <div
        role="group"
        aria-label={messages.study.studyMode}
        className="inline-flex rounded-md bg-ground p-0.5"
      >
        <button
          type="button"
          aria-pressed={props.mode === "write"}
          onClick={() => props.onModeChange("write")}
          className={cn(control, props.mode === "write" && "bg-paper shadow-xs")}
        >
          {messages.study.writeMode}
        </button>
        <button
          type="button"
          aria-pressed={props.mode === "study"}
          onClick={() => props.onModeChange("study")}
          className={cn(control, props.mode === "study" && "bg-marker-soft shadow-xs")}
        >
          {messages.study.studyMode}
        </button>
      </div>
      <button
        ref={props.materialButtonRef}
        type="button"
        aria-expanded={props.materialOpen}
        aria-controls={MATERIAL_PANEL_ID}
        onClick={props.onToggleMaterial}
        className={control}
      >
        {messages.layout.material}
      </button>
      <button
        type="button"
        aria-pressed={props.wide}
        aria-label={messages.layout.wideText}
        title={messages.layout.wideText}
        onClick={props.onToggleWide}
        className={cn(control, "hidden md:inline-flex", props.wide && "bg-selected")}
      >
        <MoveHorizontal className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-expanded={props.marginOpen}
        aria-controls={NOTE_MARGIN_ID}
        aria-label={marginLabel}
        title={marginLabel}
        onClick={props.onToggleMargin}
        className={control}
      >
        <PanelRight className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
        {!props.marginOpen ? <span aria-hidden="true">{props.questionCount}</span> : null}
      </button>
    </div>
  );
}
```

- [ ] **Step 4: Ligar as partes em `NoteWorkspace`**

Acrescentar os imports:

```tsx
import { createPortal } from "react-dom";
import type { EditorLayout } from "@margem/shared";
import type { EditorLayoutPatch } from "../lib/use-editor-layout";
import { EditorToolbar } from "./editor/editor-toolbar";
import { MaterialPanel } from "./editor/material-panel";
import { NoteSheet } from "./editor/note-sheet";
import { NoteTopbar } from "./note-topbar";
```

Acrescentar às props e recebê-las no componente:

```ts
layout: EditorLayout;
onLayoutChange: (patch: EditorLayoutPatch) => void;
topbarSlot: HTMLElement | null;
toolbarSlot: HTMLElement | null;
```

Trocar o ref e o callback do editor:

```tsx
const [editorApi, setEditorApi] = React.useState<NoteEditorApi | null>(null);
const handleEditorReady = React.useCallback((api: NoteEditorApi | null) => {
  setEditorApi(api);
}, []);
const [materialPanelOpen, setMaterialPanelOpen] = React.useState(false);
const materialButtonRef = React.useRef<HTMLButtonElement>(null);
```

Trocar `editorApiRef.current?.applyCloze` por `editorApi?.applyCloze`. Antes dos retornos condicionais:

```tsx
function closeMaterialPanel() {
  setMaterialPanelOpen(false);
  requestAnimationFrame(() => materialButtonRef.current?.focus());
}

function openQuestionDraft(draft: QuestionAnchorDraft) {
  setMaterialPanelOpen(false);
  onLayoutChange({ marginOpen: true });
  setQuestionDraft(draft);
}
```

Manter todos os retornos condicionais. No retorno final, trocar a estrutura externa, a linha com o nome do caderno e o modo, o `<article>` e a coluna da direita por:

```tsx
const questionCount =
  approvedQuestions.length + (mode === "write" ? pendingQuestions.length : 0);
const studyBanner =
  mode === "study" ? (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-marker bg-marker-soft px-5 py-3 text-xs text-ink md:px-8 lg:px-14">
      <span>
        {clozeStats.revealed} de {clozeStats.total} {messages.study.progressClozes} ·{" "}
        {answeredCount} de {approvedQuestions.length} {messages.study.progressQuestions}
      </span>
      {wrongQuestionIds.length > 0 ? (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          loading={sendingErrors}
          onClick={() => void handleSendErrorsToReview()}
        >
          {errorsSentNotice
            ? messages.study.errorsSentToast
            : messages.study.sendErrorsButton}
        </Button>
      ) : null}
    </div>
  ) : null;

return (
  <>
    {topbarSlot
      ? createPortal(
          <NoteTopbar
            notebookName={selectedNotebook?.name ?? ""}
            noteTitle={title}
            saving={saving}
            mode={mode}
            onModeChange={(nextMode) => void handleSwitchMode(nextMode)}
            materialOpen={materialPanelOpen}
            materialButtonRef={materialButtonRef}
            onToggleMaterial={() =>
              materialPanelOpen ? closeMaterialPanel() : setMaterialPanelOpen(true)
            }
            wide={layout.wide}
            onToggleWide={() => onLayoutChange({ wide: !layout.wide })}
            marginOpen={layout.marginOpen}
            onToggleMargin={() => onLayoutChange({ marginOpen: !layout.marginOpen })}
            questionCount={questionCount}
          />,
          topbarSlot,
        )
      : null}
    {toolbarSlot && editorApi && mode === "write"
      ? createPortal(
          <EditorToolbar editor={editorApi.editor} onCreateQuestion={openQuestionDraft} />,
          toolbarSlot,
        )
      : null}
    <NoteSheet
      mode={mode}
      marginOpen={layout.marginOpen}
      wide={layout.wide}
      banner={studyBanner}
      margin={
        <NoteMargin
          mode={mode}
          questions={approvedQuestions}
          draft={questionDraft}
          studyResults={studyResults}
          onMarkStudyResult={(id, result) =>
            setStudyResults((prev) => ({ ...prev, [id]: result }))
          }
          onCancelDraft={() => setQuestionDraft(null)}
          onCreateQuestion={async (input) => {
            const created = await createQuestion(selectedNote.id, input);
            setQuestions((prev) => [...prev, created]);
            setQuestionDraft(null);
          }}
          onDeleteQuestion={async (id) => {
            await deleteQuestion(id);
            setQuestions((prev) => prev.filter((question) => question.id !== id));
          }}
          onHighlightBlock={handleHighlightBlock}
          aiReview={
            <AiReviewPanel
              noteId={selectedNote.id}
              pendingQuestions={pendingQuestions}
              onPendingReplaced={(pending) =>
                setQuestions((prev) => [
                  ...prev.filter((question) => question.status !== "pending"),
                  ...pending,
                ])
              }
              onQuestionApproved={(approved) =>
                setQuestions((prev) =>
                  prev.map((question) => (question.id === approved.id ? approved : question)),
                )
              }
              onQuestionDiscarded={(id) =>
                setQuestions((prev) => prev.filter((question) => question.id !== id))
              }
              onApplyCloze={(blockId, quote) => editorApi?.applyCloze(blockId, quote) ?? false}
              onHighlightBlock={handleHighlightBlock}
              getNoteText={() => extractNoteBlocks(docRef.current).map((block) => block.text)}
            />
          }
        />
      }
    >
      <input
        type="text"
        aria-label={messages.notes.titlePlaceholder}
        placeholder={messages.notes.titlePlaceholder}
        value={title}
        readOnly={mode === "study"}
        onChange={(event) => {
          setTitle(event.target.value);
          scheduleSave(event.target.value, docRef.current);
        }}
        onBlur={() => flushTitle(title)}
        className="mb-5 w-full rounded-sm bg-transparent font-serif text-note-title-compact font-semibold text-ink placeholder:text-ink-muted/50 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-bic md:text-note-title"
      />
      <NoteEditor
        mode={mode}
        initialDoc={selectedNote.doc}
        placeholder={messages.notes.bodyPlaceholder}
        currentOrigin={materialOpened ? "material" : "memory"}
        showOriginBars={Boolean(selectedNote.sourceId || materialOpened)}
        onChangeDoc={(nextDoc) => {
          docRef.current = nextDoc;
          scheduleSave(titleRef.current, nextDoc);
        }}
        onCreateQuestion={openQuestionDraft}
        onClozeStatsChange={setClozeStats}
        onReady={handleEditorReady}
      />
    </NoteSheet>
    <MaterialPanel open={materialPanelOpen} onClose={closeMaterialPanel}>
      <SourcePanel
        notebookId={selectedNote.notebookId}
        sourceId={selectedNote.sourceId}
        source={source}
        materialOpened={materialOpened}
        onOpenMaterial={handleOpenMaterial}
        onCreateNoteWithMaterial={handleCreateNoteWithMaterial}
        onAttachPdfSource={handleAttachPdfSource}
        onAttachLinkSource={handleAttachLinkSource}
        onRemoveSource={handleRemoveSource}
        noteId={selectedNote.id}
        getNoteDoc={() => docRef.current}
        onCreateQuestionFromGap={(excerpt) =>
          openQuestionDraft({ blockId: "", quote: excerpt, prefix: "", suffix: "" })
        }
      />
    </MaterialPanel>
  </>
);
```

Em `page.tsx`, acrescentar a `<NoteWorkspace>`:

```tsx
layout={layout}
onLayoutChange={updateLayout}
topbarSlot={topbarSlot}
toolbarSlot={toolbarSlot}
```

Se o TypeScript reclamar das variáveis declaradas antes do `return` final, conferir se elas estão depois de `if (!selectedNote) return null`.

- [ ] **Step 5: Levar o foco para a pergunta nova**

Em `NoteMargin`, acrescentar:

```tsx
const draftFormRef = React.useRef<HTMLFormElement>(null);

React.useEffect(() => {
  if (!draft) return;
  const frame = requestAnimationFrame(() => {
    const field = draftFormRef.current?.querySelector<HTMLElement>("input, textarea");
    field?.focus({ preventScroll: true });
    draftFormRef.current?.scrollIntoView({ block: "nearest" });
  });
  return () => cancelAnimationFrame(frame);
}, [draft]);
```

Acrescentar `ref={draftFormRef}` ao formulário e remover `autoFocus` do campo "Pergunta".

No `<aside>` de `NoteMargin`, usar as classes `"flex flex-col gap-4 p-4"`, porque `NoteSheet` agora cuida do fundo e das bordas. Trocar as classes do `<h2>` por `"text-sm font-semibold text-ink"`.

- [ ] **Step 6: Confirmar que tudo passa**

Run: `pnpm --filter @margem/web test && pnpm --filter @margem/web typecheck && pnpm --filter @margem/web lint`

Expected: PASS. No navegador:

- cada botão muda só a opção dele;
- fechar a margem mantém uma pergunta em escrita;
- abrir o painel não envia `materialOpenedAt`, mas clicar em "Abrir o material" envia;
- o topo continua na tela ao trocar de nota.

- [ ] **Step 7: Commit, só com autorização da Mari**

```bash
git add apps/web/src/components/note-topbar.tsx apps/web/src/components/note-topbar.test.tsx apps/web/src/components/editor/note-sheet.tsx apps/web/src/components/editor/note-sheet.test.tsx apps/web/src/components/editor/note-margin.tsx apps/web/src/components/note-workspace.tsx apps/web/src/app/page.tsx apps/web/src/messages/pt-br.ts
git commit -m "feat(editor): add the centered note layout"
```

---

### Task 8: Perguntas ao lado dos trechos

**Files:**
- Create: `apps/web/src/lib/use-question-review.ts`
- Test: `apps/web/src/lib/use-question-review.test.tsx`
- Create: `apps/web/src/lib/use-margin-layout.ts`
- Test: `apps/web/src/lib/use-margin-layout.test.tsx`
- Create: `apps/web/src/components/editor/pending-question-card.tsx`
- Modify: `apps/web/src/components/editor/ai-review-panel.tsx`
- Modify: `apps/web/src/components/editor/note-margin.tsx`
- Modify: `apps/web/src/components/note-workspace.tsx`

**Interfaces:**
- Consumes: `NoteEditorApi`, `layoutMarginCards`, `sameMarginLayout`, `useMediaQuery`
- Produces: `MarginItem = { id: string; anchor: { blockId: string; quote: string } | null }`
- Produces: `useMarginLayout({ items, editorApi, enabled }): { containerRef, generalRef, registerCard, layout }`
- Produces: `useQuestionReview({ onApproved, onDiscarded }): QuestionReview`
- Produces: `QuestionReview = { busyId: string | null; notice: ReviewNotice | null; review: (question, action) => Promise<void>; clearNotice: () => void }`

- [ ] **Step 1: Escrever o teste da revisão**

Criar `use-question-review.test.tsx`:

```tsx
import { act, renderHook } from "@testing-library/react";
import type { QuestionDto } from "@margem/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { approveQuestion, discardQuestion } from "./api";
import { useQuestionReview } from "./use-question-review";

vi.mock("./api", () => ({ approveQuestion: vi.fn(), discardQuestion: vi.fn() }));

const question = { id: "q", status: "pending" } as QuestionDto;

describe("useQuestionReview", () => {
  beforeEach(() => vi.resetAllMocks());

  it("approves and discards through one shared state", async () => {
    const approved = { ...question, status: "approved" } as QuestionDto;
    vi.mocked(approveQuestion).mockResolvedValue(approved);
    const onApproved = vi.fn();
    const onDiscarded = vi.fn();
    const { result } = renderHook(() => useQuestionReview({ onApproved, onDiscarded }));

    await act(() => result.current.review(question, "approve"));
    expect(onApproved).toHaveBeenCalledWith(approved);
    expect(result.current.notice).toEqual({ tone: "info", text: "Pergunta aprovada" });

    await act(() => result.current.review(question, "discard"));
    expect(discardQuestion).toHaveBeenCalledWith("q");
    expect(onDiscarded).toHaveBeenCalledWith("q");
    expect(result.current.busyId).toBeNull();
  });

  it("keeps the question and shows an error when the action fails", async () => {
    vi.mocked(approveQuestion).mockRejectedValue(new Error("offline"));
    const onApproved = vi.fn();
    const { result } = renderHook(() =>
      useQuestionReview({ onApproved, onDiscarded: vi.fn() }),
    );
    await act(() => result.current.review(question, "approve"));
    expect(onApproved).not.toHaveBeenCalled();
    expect(result.current.notice?.tone).toBe("error");
  });
});
```

- [ ] **Step 2: Escrever o teste da medição**

Criar `use-margin-layout.test.tsx`:

```tsx
import { act, render, screen } from "@testing-library/react";
import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NoteEditorApi } from "../components/editor/note-editor";
import { useMarginLayout, type MarginItem } from "./use-margin-layout";

const disconnect = vi.fn();
let notifyResize: () => void = () => undefined;

class FakeResizeObserver {
  constructor(callback: () => void) {
    notifyResize = callback;
  }
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = disconnect;
}

const items: MarginItem[] = [
  { id: "orphan", anchor: null },
  { id: "anchored", anchor: { blockId: "block", quote: "texto" } },
];

function Card({
  id,
  register,
}: {
  id: string;
  register: (id: string, node: HTMLElement) => () => void;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(
    () => (ref.current ? register(id, ref.current) : undefined),
    [id, register],
  );
  return <div ref={ref}>{id}</div>;
}

function Harness({ api, enabled = true }: { api: NoteEditorApi; enabled?: boolean }) {
  const margin = useMarginLayout({ items, editorApi: api, enabled });
  return (
    <div ref={margin.containerRef}>
      <div ref={margin.generalRef} />
      {items.map((item) => (
        <Card key={item.id} id={item.id} register={margin.registerCard} />
      ))}
      <output>{JSON.stringify(margin.layout)}</output>
    </div>
  );
}

function createApi(getAnchorTop: NoteEditorApi["getAnchorTop"]) {
  const on = vi.fn();
  const off = vi.fn();
  const api = {
    editor: { view: { dom: document.createElement("div") }, on, off },
    applyCloze: vi.fn(),
    getAnchorTop,
  } as unknown as NoteEditorApi;
  return { api, on, off };
}

beforeEach(() => {
  disconnect.mockClear();
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(40);
  vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockReturnValue(0);
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([
    {} as DOMRect,
  ] as unknown as DOMRectList);
});

describe("useMarginLayout", () => {
  it("positions cards, groups resize work and cleans up", () => {
    let frame: FrameRequestCallback | undefined;
    const requestFrame = vi.fn((callback: FrameRequestCallback) => {
      frame = callback;
      return 1;
    });
    const cancelFrame = vi.fn();
    vi.stubGlobal("requestAnimationFrame", requestFrame);
    vi.stubGlobal("cancelAnimationFrame", cancelFrame);
    let top = 200;
    const { api, on, off } = createApi(() => top);
    const view = render(<Harness api={api} />);
    expect(screen.getByRole("status")).toHaveTextContent(
      '{"positions":[{"id":"orphan","top":52},{"id":"anchored","top":200}],"bottom":240}',
    );

    top = 300;
    notifyResize();
    notifyResize();
    expect(requestFrame).toHaveBeenCalledOnce();
    act(() => frame?.(0));
    expect(screen.getByRole("status")).toHaveTextContent('"bottom":340');

    notifyResize();
    view.unmount();
    expect(cancelFrame).toHaveBeenCalledWith(1);
    expect(disconnect).toHaveBeenCalled();
    expect(on).toHaveBeenCalledWith("update", expect.any(Function));
    expect(off).toHaveBeenCalledWith("update", expect.any(Function));
  });

  it("falls back to the normal list when disabled or when measuring fails", () => {
    const { api } = createApi(() => {
      throw new Error("not mounted");
    });
    const view = render(<Harness api={api} />);
    expect(screen.getByRole("status")).toHaveTextContent("null");
    view.rerender(<Harness api={createApi(() => 10).api} enabled={false} />);
    expect(screen.getByRole("status")).toHaveTextContent("null");
  });
});
```

Em `apps/web/src/test/setup.ts`, acrescentar dentro de `afterEach`:

```ts
vi.restoreAllMocks();
```

- [ ] **Step 3: Confirmar que os testes falham**

Run: `pnpm --filter @margem/web test`

Expected: FAIL, porque os hooks não existem.

- [ ] **Step 4: Implementar os hooks**

Criar `use-question-review.ts`:

```ts
"use client";

import type { QuestionDto } from "@margem/shared";
import * as React from "react";
import { messages } from "../messages/pt-br";
import { approveQuestion, discardQuestion } from "./api";

export interface ReviewNotice {
  tone: "info" | "error";
  text: string;
}

export interface QuestionReview {
  busyId: string | null;
  notice: ReviewNotice | null;
  review: (question: QuestionDto, action: "approve" | "discard") => Promise<void>;
  clearNotice: () => void;
}

interface QuestionReviewOptions {
  onApproved: (question: QuestionDto) => void;
  onDiscarded: (questionId: string) => void;
}

export function useQuestionReview({
  onApproved,
  onDiscarded,
}: QuestionReviewOptions): QuestionReview {
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<ReviewNotice | null>(null);

  async function review(question: QuestionDto, action: "approve" | "discard") {
    setBusyId(question.id);
    setNotice(null);
    try {
      if (action === "approve") {
        onApproved(await approveQuestion(question.id));
        setNotice({ tone: "info", text: messages.aiReview.questionApproved });
      } else {
        await discardQuestion(question.id);
        onDiscarded(question.id);
      }
    } catch {
      setNotice({ tone: "error", text: messages.aiReview.actionError });
    } finally {
      setBusyId(null);
    }
  }

  return { busyId, notice, review, clearNotice: () => setNotice(null) };
}
```

Criar `use-margin-layout.ts`:

```ts
"use client";

import * as React from "react";
import type { NoteEditorApi } from "../components/editor/note-editor";
import { layoutMarginCards, sameMarginLayout, type MarginLayout } from "./margin-layout";

const CARD_GAP = 12;

export interface MarginItem {
  id: string;
  anchor: { blockId: string; quote: string } | null;
}

interface MarginLayoutOptions {
  items: MarginItem[];
  editorApi: NoteEditorApi | null;
  enabled: boolean;
}

function readLayout(
  container: HTMLElement | null,
  general: HTMLElement | null,
  nodes: Map<string, HTMLElement>,
  items: MarginItem[],
  editorApi: NoteEditorApi,
): MarginLayout | null {
  if (!container || !general || container.getClientRects().length === 0) return null;
  try {
    const containerTop = container.getBoundingClientRect().top;
    const cards = [];
    for (const item of items) {
      const node = nodes.get(item.id);
      if (!node) return null;
      const anchorTop = item.anchor ? editorApi.getAnchorTop(item.anchor) : null;
      cards.push({
        id: item.id,
        desiredTop: anchorTop === null ? null : Math.round(anchorTop - containerTop),
        height: node.offsetHeight,
      });
    }
    return layoutMarginCards(
      cards,
      general.offsetTop + general.offsetHeight + CARD_GAP,
      CARD_GAP,
    );
  } catch {
    return null;
  }
}

export function useMarginLayout({ items, editorApi, enabled }: MarginLayoutOptions) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const generalRef = React.useRef<HTMLDivElement>(null);
  const nodesRef = React.useRef(new Map<string, HTMLElement>());
  const observerRef = React.useRef<ResizeObserver | null>(null);
  const frameRef = React.useRef<number | null>(null);
  const [layout, setLayout] = React.useState<MarginLayout | null>(null);

  const measure = React.useCallback(() => {
    const next =
      enabled && editorApi
        ? readLayout(
            containerRef.current,
            generalRef.current,
            nodesRef.current,
            items,
            editorApi,
          )
        : null;
    setLayout((previous) => (sameMarginLayout(previous, next) ? previous : next));
  }, [editorApi, enabled, items]);

  const registerCard = React.useCallback((id: string, node: HTMLElement) => {
    nodesRef.current.set(id, node);
    observerRef.current?.observe(node);
    return () => {
      nodesRef.current.delete(id);
      observerRef.current?.unobserve(node);
    };
  }, []);

  React.useLayoutEffect(() => {
    measure();
    if (!enabled || !editorApi) return;

    const schedule = () => {
      if (frameRef.current !== null) return;
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        measure();
      });
    };
    const editorElement = editorApi.editor.view.dom;
    const observer = new ResizeObserver(schedule);
    observerRef.current = observer;
    for (const node of [
      containerRef.current,
      generalRef.current,
      editorElement,
      ...nodesRef.current.values(),
    ]) {
      if (node) observer.observe(node);
    }
    editorApi.editor.on("update", schedule);
    editorElement.addEventListener("load", schedule, true);
    document.fonts?.addEventListener("loadingdone", schedule);

    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      observer.disconnect();
      observerRef.current = null;
      editorApi.editor.off("update", schedule);
      editorElement.removeEventListener("load", schedule, true);
      document.fonts?.removeEventListener("loadingdone", schedule);
    };
  }, [editorApi, enabled, measure]);

  return { containerRef, generalRef, registerCard, layout: enabled ? layout : null };
}
```

- [ ] **Step 5: Separar o cartão de pergunta pendente**

Criar `pending-question-card.tsx`:

```tsx
"use client";

import type { QuestionDto } from "@margem/shared";
import { Button } from "@margem/ui";
import type { QuestionReview } from "../../lib/use-question-review";
import { messages } from "../../messages/pt-br";

interface PendingQuestionCardProps {
  question: QuestionDto;
  review: QuestionReview;
  onHighlightBlock: (blockId: string) => void;
}

export function PendingQuestionCard({
  question,
  review,
  onHighlightBlock,
}: PendingQuestionCardProps) {
  const anchor = question.anchor;
  return (
    <div className="flex flex-col gap-2 rounded-md border border-dashed border-bic/50 bg-paper p-3">
      <span className="text-xs font-medium text-ink-muted">{messages.aiReview.questionLabel}</span>
      {anchor ? (
        <button
          type="button"
          disabled={anchor.status === "orphaned"}
          onClick={() => onHighlightBlock(anchor.blockId)}
          className="border-l-2 border-bic pl-2 text-left font-serif text-xs text-ink-muted italic hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic"
        >
          “{anchor.quote}”
        </button>
      ) : null}
      {anchor?.status === "orphaned" ? (
        <span className="text-xs text-ink-muted">{messages.margin.orphanedBadge}</span>
      ) : null}
      <p className="text-sm font-medium text-ink">{question.text}</p>
      <p className="text-xs text-ink-muted">{question.answer}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          className="min-h-11 md:min-h-9"
          loading={review.busyId === question.id}
          disabled={review.busyId !== null && review.busyId !== question.id}
          aria-label={messages.aiReview.approveQuestionAria(question.text)}
          onClick={() => void review.review(question, "approve")}
        >
          {messages.aiReview.approve}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="min-h-11 md:min-h-9"
          disabled={review.busyId !== null}
          aria-label={messages.aiReview.discardQuestionAria(question.text)}
          onClick={() => void review.review(question, "discard")}
        >
          {messages.aiReview.discard}
        </Button>
      </div>
    </div>
  );
}
```

Em `AiReviewPanel`:

1. Trocar as props `pendingQuestions`, `onQuestionApproved` e `onQuestionDiscarded` por:

```ts
hasPendingQuestions: boolean;
review: QuestionReview;
```

2. Importar `QuestionReview` como tipo de `../../lib/use-question-review`.
3. Remover `busyId`, `handleQuestion`, os imports de `approveQuestion` e `discardQuestion` e o bloco `{pendingQuestions.map(...)}`.
4. Chamar `review.clearNotice()` no começo de `handleSuggest` e de `handleApproveCloze`.
5. Trocar `hasSuggestions` e a condição da lista:

```tsx
const hasSuggestions = clozes.length > 0 || hasPendingQuestions;
```

```tsx
{clozes.length > 0 ? (
```

6. Depois da área `aria-live` atual, acrescentar:

```tsx
<div aria-live="polite" className="empty:hidden">
  {review.notice ? (
    <p
      className={
        review.notice.tone === "error" ? "text-xs text-danger" : "text-xs text-ink-muted"
      }
    >
      {review.notice.text}
    </p>
  ) : null}
</div>
```

- [ ] **Step 6: Alinhar os cartões em uma única lista**

Em `NoteMarginProps`, acrescentar e receber no componente:

```ts
pendingQuestions: QuestionDto[];
review: QuestionReview;
editorApi: NoteEditorApi | null;
open: boolean;
```

Acrescentar os imports:

```tsx
import { useMarginLayout, type MarginItem } from "../../lib/use-margin-layout";
import { useMediaQuery } from "../../lib/use-media-query";
import type { QuestionReview } from "../../lib/use-question-review";
import type { NoteEditorApi } from "./note-editor";
import { PendingQuestionCard } from "./pending-question-card";
```

Antes de `NoteMargin`:

```tsx
const DRAFT_ID = "question-draft";

interface MarginCardProps {
  id: string;
  aligned: boolean;
  top: number | undefined;
  register: (id: string, node: HTMLElement) => () => void;
  children: React.ReactNode;
}

function MarginCard({ id, aligned, top, register, children }: MarginCardProps) {
  const ref = React.useRef<HTMLLIElement>(null);
  React.useLayoutEffect(
    () => (ref.current ? register(id, ref.current) : undefined),
    [id, register],
  );
  return (
    <li
      ref={ref}
      style={aligned ? { top: top ?? 0 } : undefined}
      className={cn(
        "min-w-0",
        aligned && "absolute right-4 left-4",
        aligned && top === undefined && "opacity-0",
      )}
    >
      {children}
    </li>
  );
}
```

Depois dos estados de `NoteMargin`:

```tsx
const isDesktop = useMediaQuery("(min-width: 1024px)");
const visibleQuestions = React.useMemo(
  () => (mode === "write" ? [...questions, ...pendingQuestions] : questions),
  [mode, pendingQuestions, questions],
);
const items = React.useMemo<MarginItem[]>(
  () => [
    ...(draft
      ? [
          {
            id: DRAFT_ID,
            anchor: draft.blockId ? { blockId: draft.blockId, quote: draft.quote } : null,
          },
        ]
      : []),
    ...visibleQuestions.map((question) => ({
      id: question.id,
      anchor:
        question.anchor && question.anchor.status !== "orphaned"
          ? { blockId: question.anchor.blockId, quote: question.anchor.quote }
          : null,
    })),
  ],
  [draft, visibleQuestions],
);
const { containerRef, generalRef, registerCard, layout } = useMarginLayout({
  items,
  editorApi,
  enabled: isDesktop && open,
});
const tops = new Map(layout?.positions.map((position) => [position.id, position.top]));
const order = new Map(layout?.positions.map((position, index) => [position.id, index]));
const orderedItems = layout
  ? [...items].sort(
      (a, b) => (order.get(a.id) ?? items.length) - (order.get(b.id) ?? items.length),
    )
  : items;
const questionsById = new Map(visibleQuestions.map((question) => [question.id, question]));
```

Antes do `return`, guardar em `draftForm` o `<form>` que hoje aparece dentro de `{draft ? (...) : null}`, sem mudar os campos, os eventos nem `draftFormRef`:

```tsx
const draftForm = draft ? (
  <form
    ref={draftFormRef}
    onSubmit={handleSubmit}
    className="flex flex-col gap-3 rounded-md border border-bic/40 bg-paper p-3 shadow-xs"
    noValidate
  >
    <blockquote className="border-l-2 border-bic pl-2.5 font-serif text-xs text-ink-muted italic">
      “{draft.quote}”
    </blockquote>
    <Field
      label={messages.margin.questionLabel}
      placeholder={messages.margin.questionPlaceholder}
      value={text}
      onChange={(event) => {
        setText(event.target.value);
        if (error) setError(undefined);
      }}
    />
    <Field
      label={messages.margin.answerLabel}
      placeholder={messages.margin.answerPlaceholder}
      value={answer}
      onChange={(event) => {
        setAnswer(event.target.value);
        if (error) setError(undefined);
      }}
      error={error}
    />
    <div className="flex items-center gap-2">
      <Button type="submit" size="sm" loading={saving}>
        {saving ? messages.margin.savingButton : messages.margin.saveButton}
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={onCancelDraft}>
        {messages.margin.cancelButton}
      </Button>
    </div>
  </form>
) : null;
```

Criar `renderApprovedQuestion` dentro de `NoteMargin`:

```tsx
function renderApprovedQuestion(question: QuestionDto) {
  const anchor = question.anchor;
  const isOrphaned = anchor?.status === "orphaned";
  return (
    <div className="group rounded-md border border-line bg-paper p-3 shadow-xs">
      {anchor ? (
        <div className="mb-2 flex items-start justify-between gap-2">
          <button
            type="button"
            disabled={isOrphaned || !anchor.blockId}
            onClick={() => onHighlightBlock(anchor.blockId)}
            className={cn(
              "border-l-2 pl-2 text-left font-serif text-xs italic transition-colors duration-fast focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic",
              isOrphaned
                ? "cursor-default border-margin-rule text-ink-muted"
                : "border-bic text-ink-muted hover:text-ink",
            )}
          >
            “{anchor.quote}”
          </button>
          {isOrphaned ? (
            <span className="shrink-0 rounded-sm bg-margin px-1.5 py-0.5 text-xs text-ink-muted">
              {messages.margin.orphanedBadge}
            </span>
          ) : null}
        </div>
      ) : null}
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-ink">{question.text}</p>
        {mode === "write" ? (
          <button
            type="button"
            aria-label={messages.margin.deleteAriaLabel}
            onClick={() => void onDeleteQuestion(question.id)}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-ink-muted transition-colors duration-fast hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic md:h-8 md:w-8"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {mode === "study" ? (
        <StudyQuestion
          question={question}
          answer={answers[question.id] ?? ""}
          onAnswerChange={(value) =>
            setAnswers((previous) => ({ ...previous, [question.id]: value }))
          }
          revealed={Boolean(revealedIds[question.id])}
          onReveal={() =>
            setRevealedIds((previous) => ({ ...previous, [question.id]: true }))
          }
          graded={graded[question.id]}
          result={studyResults[question.id]}
          onMarkResult={(result) => onMarkStudyResult?.(question.id, result)}
          locked={grading}
        />
      ) : null}
    </div>
  );
}
```

Trocar o `return` de `NoteMargin` por:

```tsx
return (
  <aside aria-label={messages.margin.title} className="h-full">
    <div
      ref={containerRef}
      className="relative min-h-full p-4"
      style={layout ? { minHeight: layout.bottom + 16 } : undefined}
    >
      <div ref={generalRef} className="flex flex-col gap-4">
        <h2 className="text-sm font-semibold text-ink">{messages.margin.title}</h2>
        {mode === "write" ? aiReview : null}
        {mode === "study" && questions.length > 0 ? (
          <div className="flex flex-col gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={grading}
              disabled={toGrade.length === 0}
              onClick={() => void handleGradeAll()}
            >
              {grading ? messages.study.grading : messages.study.gradeAll(toGrade.length)}
            </Button>
            <p
              aria-live="polite"
              className={gradeError ? "text-xs text-danger" : "text-xs text-ink-muted"}
            >
              {gradeError
                ? messages.study.gradeError
                : toGrade.length === 0
                  ? messages.study.gradeHint
                  : null}
            </p>
            {gradeHandoff ? <PromptHandoff prompt={gradeHandoff} /> : null}
          </div>
        ) : null}
        {items.length === 0 ? (
          <p className="text-xs leading-relaxed text-ink-muted">{messages.margin.empty}</p>
        ) : null}
      </div>
      <ul className={cn(!layout && "mt-4 flex flex-col gap-3")}>
        {orderedItems.map((item) => {
          const question = questionsById.get(item.id);
          return (
            <MarginCard
              key={item.id}
              id={item.id}
              aligned={layout !== null}
              top={tops.get(item.id)}
              register={registerCard}
            >
              {item.id === DRAFT_ID ? (
                draftForm
              ) : question?.status === "pending" ? (
                <PendingQuestionCard
                  question={question}
                  review={review}
                  onHighlightBlock={onHighlightBlock}
                />
              ) : question ? (
                renderApprovedQuestion(question)
              ) : null}
            </MarginCard>
          );
        })}
      </ul>
    </div>
  </aside>
);
```

Não separar os cartões em duas listas. Um cartão pode ganhar ou perder a posição enquanto a pessoa escreve. Se mudasse de lista, seria desmontado e perderia o estado.

`AiReviewPanel` guarda sugestões de lacuna e pedidos em andamento. Como hoje, entrar no modo Estudar desmonta esse painel, mas fechar a margem não.

- [ ] **Step 7: Ligar tudo em `NoteWorkspace`**

Importar `useQuestionReview` de `../lib/use-question-review`. Depois do estado `questions`:

```tsx
const review = useQuestionReview({
  onApproved: (approved) =>
    setQuestions((previous) =>
      previous.map((question) => (question.id === approved.id ? approved : question)),
    ),
  onDiscarded: (id) =>
    setQuestions((previous) => previous.filter((question) => question.id !== id)),
});
```

Acrescentar a `NoteMargin`:

```tsx
pendingQuestions={pendingQuestions}
review={review}
editorApi={editorApi}
open={layout.marginOpen}
```

Em `AiReviewPanel`, trocar `pendingQuestions`, `onQuestionApproved` e `onQuestionDiscarded` por:

```tsx
hasPendingQuestions={pendingQuestions.length > 0}
review={review}
```

- [ ] **Step 8: Confirmar que tudo passa**

Run: `pnpm --filter @margem/web test && pnpm --filter @margem/web typecheck && pnpm --filter @margem/web lint`

Expected: PASS. No navegador:

- perguntas de parágrafos e de itens de lista ficam perto dos trechos;
- mostrar uma resposta empurra só os cartões seguintes;
- fechar e abrir a margem mantém a resposta escrita;
- perguntas sem trecho ficam no alto;
- abaixo de 1024 px, os cartões aparecem em uma lista normal;
- medir posições não dispara "Salvando".

- [ ] **Step 9: Commit, só com autorização da Mari**

```bash
git add apps/web/src/lib/use-question-review.ts apps/web/src/lib/use-question-review.test.tsx apps/web/src/lib/use-margin-layout.ts apps/web/src/lib/use-margin-layout.test.tsx apps/web/src/components/editor apps/web/src/components/note-workspace.tsx apps/web/src/test/setup.ts
git commit -m "feat(editor): align margin questions with note excerpts"
```

---

### Task 9: E2E, verificação e docs

**Files:**
- Create: `apps/web/e2e/support/sign-in.ts`
- Create: `apps/web/e2e/layout.spec.ts`
- Modify: `apps/web/e2e/journey.spec.ts`, `apps/web/e2e/ai-journey.spec.ts`
- Create: `docs/decisoes/015-layout-do-editor.md`
- Modify: `docs/decisoes/README.md`
- Modify: `docs/02-funcionalidades.md`, `docs/03-jornada-e-telas.md`, `docs/07-design-system.md`, `docs/08-convencoes.md`, `docs/09-roadmap.md`

**Interfaces:**
- Consumes: a interface completa das Tasks 1 a 8
- Produces: `signIn(page: Page, request: APIRequestContext, prefix: string): Promise<void>`

- [ ] **Step 1: Criar a entrada usada pelo novo E2E**

Criar `support/sign-in.ts`:

```ts
import { expect, type APIRequestContext, type Page } from "@playwright/test";

const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://localhost:8025";

export async function signIn(
  page: Page,
  request: APIRequestContext,
  prefix: string,
): Promise<void> {
  const email = `${prefix}-${Date.now()}@margem.local`;
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("button", { name: "Enviar link de entrada" }).click();
  await expect(page.getByText("Link enviado", { exact: true })).toBeVisible();

  let magicUrl = "";
  await expect
    .poll(async () => {
      const list = (await (await request.get(`${MAILPIT_URL}/api/v1/messages`)).json()) as {
        messages: Array<{ ID: string; To: Array<{ Address: string }> }>;
      };
      const message = list.messages.find((item) =>
        item.To.some((recipient) => recipient.Address.toLowerCase() === email),
      );
      if (!message) return "";
      const detail = (await (
        await request.get(`${MAILPIT_URL}/api/v1/message/${message.ID}`)
      ).json()) as { Text: string };
      magicUrl =
        detail.Text.match(/https?:\/\/[^\s]+\/entrar\/verificar\?token=[^\s]+/)?.[0] ?? "";
      return magicUrl;
    })
    .not.toBe("");

  await page.goto(magicUrl);
  await expect(page).toHaveURL(/\/$/);
}
```

- [ ] **Step 2: Escrever o E2E do layout**

Criar `layout.spec.ts`:

```ts
import { expect, test } from "@playwright/test";
import { signIn } from "./support/sign-in";

test("editor layout: focus, study, material, alignment and mobile", async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1222, height: 900 });
  await signIn(page, request, "layout");
  await page.getByLabel("Nome do caderno").fill("System Design");
  await page.getByRole("button", { name: "Criar caderno" }).click();
  await page.getByRole("button", { name: "Escrever a primeira nota" }).click();
  await page.getByLabel("Título da nota").fill("Banco de dados");

  const editor = page.locator(".ProseMirror");
  const article = page.locator("main article");
  const textWidth = () => editor.evaluate((node) => node.getBoundingClientRect().width);

  await test.step("uses the available width and centers the text", async () => {
    await editor.click();
    await page.keyboard.type("Atomicidade significa tudo ou nada.");
    await expect.poll(textWidth).toBeCloseTo(502, -1);

    const closeSidebar = page.getByRole("button", { name: "Fechar barra lateral" });
    await closeSidebar.focus();
    await page.keyboard.press("Enter");
    const openSidebar = page.getByRole("button", { name: "Cadernos", exact: true });
    await expect(openSidebar).toBeFocused();
    await expect.poll(textWidth).toBeCloseTo(680, 0);

    await page.getByRole("button", { name: /^Fechar margem/ }).click();
    const openMargin = page.getByRole("button", { name: /^Abrir margem/ });
    await expect(openMargin).toBeFocused();
    await expect.poll(textWidth).toBeCloseTo(680, 0);
    const centerOffset = await editor.evaluate((node) => {
      const text = node.getBoundingClientRect();
      const main = node.closest("main")!.getBoundingClientRect();
      return Math.abs(text.left + text.width / 2 - (main.left + main.width / 2));
    });
    expect(centerOffset).toBeLessThanOrEqual(1);

    await page.getByRole("button", { name: "Texto largo" }).click();
    await expect.poll(textWidth).toBeCloseTo(900, 0);
  });

  await test.step("restores preferences", async () => {
    await expect(page.getByText("Salvo", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: "Texto largo" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("button", { name: "Cadernos", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Abrir margem/ })).toBeVisible();
    await page.getByRole("button", { name: "Texto largo" }).click();
  });

  await test.step("opens the closed margin to create a question", async () => {
    await editor.selectText();
    await page.getByRole("button", { name: "Pergunta", exact: true }).click();
    const questionField = page.getByRole("textbox", { name: "Pergunta", exact: true });
    await expect(questionField).toBeFocused();
    await questionField.fill("O que é atomicidade?");
    await page.getByRole("textbox", { name: "Resposta", exact: true }).fill("Tudo ou nada.");
    await page.getByRole("button", { name: "Salvar pergunta" }).click();
    await expect(page.getByText("O que é atomicidade?")).toBeVisible();
  });

  await test.step("keeps close questions separate and follows the text", async () => {
    await editor.selectText();
    await page.getByRole("button", { name: "Pergunta", exact: true }).click();
    await page
      .getByRole("textbox", { name: "Pergunta", exact: true })
      .fill("Qual propriedade significa tudo ou nada?");
    await page.getByRole("textbox", { name: "Resposta", exact: true }).fill("Atomicidade.");
    await page.getByRole("button", { name: "Salvar pergunta" }).click();

    const cards = page.locator("#note-margin li");
    await expect(cards).toHaveCount(2);
    const boxes = await cards.evaluateAll((nodes) =>
      nodes.map((node) => {
        const { top, bottom } = node.getBoundingClientRect();
        return { top, bottom };
      }),
    );
    expect(boxes[1]!.top).toBeGreaterThanOrEqual(boxes[0]!.bottom + 11);

    const quoteBlock = editor.locator("p", { hasText: "Atomicidade significa" });
    const distance = async () => {
      const block = (await quoteBlock.boundingBox())!;
      const card = (await cards.first().boundingBox())!;
      return Math.abs(card.y - block.y);
    };
    await quoteBlock.click();
    await page.keyboard.press("Control+Home");
    for (let index = 0; index < 12; index++) await page.keyboard.press("Enter");
    await expect.poll(distance).toBeLessThan(40);
  });

  await test.step("studies with the margin closed and keeps the answer", async () => {
    await page.getByRole("button", { name: /^Fechar margem, 2 perguntas/ }).click();
    await page.getByRole("button", { name: "Estudar", exact: true }).click();
    const openMargin = page.getByRole("button", { name: "Abrir margem, 2 perguntas" });
    await expect(openMargin).toBeVisible();
    await openMargin.click();
    const answer = page.getByLabel("Sua resposta (opcional)").first();
    await answer.fill("Ou tudo acontece, ou nada acontece.");
    await page.getByRole("button", { name: /^Fechar margem/ }).click();
    await page.getByRole("button", { name: /^Abrir margem/ }).click();
    await expect(answer).toHaveValue("Ou tudo acontece, ou nada acontece.");
    await page.getByRole("button", { name: "Escrever", exact: true }).click();
  });

  await test.step("separates opening the panel from opening the source", async () => {
    const sourceUpdates: string[] = [];
    page.on("request", (req) => {
      const body = req.postData() ?? "";
      if (req.method() === "PATCH" && body.includes("materialOpenedAt")) sourceUpdates.push(body);
    });

    const material = page.getByRole("button", { name: "Material", exact: true });
    await material.click();
    const panel = page.getByRole("complementary", { name: "Material de apoio" });
    await panel.getByRole("button", { name: "Colar material" }).click();
    await panel.getByLabel("Título do material").fill("Aula de transações");
    await page.keyboard.press("Escape");
    await expect(material).toBeFocused();
    await material.click();
    await expect(panel.getByLabel("Título do material")).toHaveValue("Aula de transações");
    await panel
      .getByLabel("Texto do material")
      .fill("Uma transação mantém o banco consistente mesmo quando há falhas.");
    await panel.getByRole("button", { name: "Anexar material à nota" }).click();
    const openSource = panel.getByRole("button", { name: "Abrir o material" });
    await expect(openSource).toBeVisible();

    await editor.click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("Control+End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Escrevi de memória.");
    await expect(editor.locator("p", { hasText: "Escrevi de memória." })).toHaveAttribute(
      "data-origin",
      "memory",
    );
    expect(sourceUpdates).toHaveLength(0);

    await openSource.click();
    await expect.poll(() => sourceUpdates.length).toBe(1);
    await expect(openSource).toBeHidden();
    await page.keyboard.press("Escape");
    await editor.click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("Control+End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Completei com o material.");
    await expect(
      editor.locator("p", { hasText: "Completei com o material." }),
    ).toHaveAttribute("data-origin", "material");
    await expect(page.getByText("Salvo", { exact: true })).toBeVisible();
  });

  await test.step("searches from the sidebar", async () => {
    await page.getByRole("button", { name: "Cadernos", exact: true }).click();
    const sidebar = page.getByRole("complementary", { name: "Cadernos" });
    await expect(sidebar.getByRole("button", { name: "Fechar barra lateral" })).toBeFocused();
    await expect(sidebar.getByText("1 nota", { exact: true })).toBeAttached();
    await sidebar.getByRole("searchbox").fill("Banco");
    await sidebar.getByRole("button", { name: /Banco de dados Nota/ }).click();
    await expect(page.getByLabel("Título da nota")).toHaveValue("Banco de dados");
  });

  await test.step("uses a modal material panel and normal list on mobile", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("button", { name: "Texto largo" })).toBeHidden();
    await page.getByRole("button", { name: "Material", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Material de apoio" });
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    await page.keyboard.press("Shift+Tab");
    expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Material", exact: true })).toBeFocused();
    await expect(page.locator("#note-margin li").first()).toHaveCSS("position", "static");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);
    await expect(article).toBeVisible();
  });
});
```

O primeiro valor é 502 px: `1222 - 260 - 48 - 300 - 112`. O protótipo mostrava cerca de 500 px. A comparação com tolerância maior é usada só nesse ponto, porque a barra de rolagem pode mudar o espaço disponível. Os outros limites aceitam diferença menor que 0,5 px.

Se o nome acessível do resultado da busca não incluir "Nota", usar o texto atual de `messages.search.noteBadge` no seletor. Não mudar a interface só para o teste passar.

- [ ] **Step 3: Atualizar os E2E atuais**

Em `journey.spec.ts`, usar o campo pelo papel, porque o botão da margem também tem "perguntas" no nome:

```ts
await page
  .getByRole("textbox", { name: "Pergunta", exact: true })
  .fill("Quem coordena as entradas no Raft?");
await page
  .getByRole("textbox", { name: "Resposta", exact: true })
  .fill("O líder eleito para o mandato.");
```

Em `ai-journey.spec.ts`, antes de clicar em "Colar material":

```ts
await page.getByRole("button", { name: "Material", exact: true }).click();
```

- [ ] **Step 4: Rodar os E2E no build de produção**

Antes de começar, confirmar com a Mari que `pnpm dev` está fechado. Deixar Postgres, Redis e Mailpit rodando. Preparar os builds:

```bash
pnpm --filter @margem/api build
```

```bash
pnpm --filter @margem/web build
```

Em um terminal, dentro de `apps/api`:

```bash
node --env-file=../../.env dist/main.js
```

Em outro, dentro de `apps/web`:

```bash
npx next start -p 3000
```

Na raiz do projeto:

```bash
pnpm --filter @margem/web test:e2e
```

Expected: PASS. A suíte passa a usar 4 dos 5 links de entrada permitidos por hora. Se o limite for atingido, esperar ou pedir autorização à Mari antes de apagar chaves `throttle:*` do Redis de desenvolvimento. Se algum teste falhar, usar `superpowers:systematic-debugging` antes de mudar o código.

- [ ] **Step 5: Fazer a verificação visual, de acessibilidade e de desempenho**

Comparar com o protótipo aprovado e registrar o resultado de cada item no PR:

- 390, 768, 1024, 1222 e 1440 px, nos temas claro e escuro;
- as oito combinações de barra lateral, margem e texto largo nas larguras em que as três opções se aplicam;
- zoom de 200% e "reduzir movimento";
- contraste de 4,5:1 nos textos e 3:1 nos ícones, bordas necessárias e foco;
- só teclado, incluindo ordem do foco, Esc, menu "/" e as duas barras de formatação;
- nomes e estados dos controles com um leitor de tela;
- imagem carregada depois do texto e bloco de código longo;
- caderno vazio, novo caderno, nota carregando e título longo;
- armazenamento do navegador bloqueado;
- "Virar pergunta" em "O que faltou na sua memória", com uma resposta da IA simulada;
- margem fechada enquanto uma sugestão da IA está em andamento.

Criar uma nota longa com 50 perguntas em um caderno de teste. No React Profiler e no painel Performance do Chrome, gravar 10 segundos de digitação. Confirmar que:

- um único `requestAnimationFrame` agrupa as mudanças pendentes;
- não há cálculos em sequência depois que o layout para de mudar;
- digitar não cria tarefas longas, com mais de 50 ms, causadas pela medição da margem.

Se aparecerem tarefas longas, investigar a causa e medir de novo antes de concluir. Registrar navegador, computador, tamanho da nota e resultado.

- [ ] **Step 6: Atualizar os docs**

Antes de criar a ADR, rodar `git fetch origin main` e confirmar que o número 015 está livre. Se não estiver, usar o próximo número livre e atualizar as referências nas specs e neste plano.

Criar `docs/decisoes/015-layout-do-editor.md`:

```markdown
# ADR-015: Editor com laterais recolhíveis e texto largo opcional

- **Status:** Aceita
- **Data:** 2026-11-30

## Contexto

O layout do editor ficou diferente do protótipo. Na janela de 1222 px usada na comparação, o texto tinha cerca de 500 px. Só copiar o protótipo não daria mais espaço para escrever. O design system também limitava a linha a 680 px, sem outra opção.

## Decisão

1. A barra lateral e a margem fecham separadamente. Com as duas fechadas, o texto fica centralizado.
2. O texto tem até 680 px por padrão. A pessoa pode escolher até 900 px.
3. As preferências ficam só no navegador, sem dados da nota.
4. As perguntas ficam perto dos trechos, em uma única lista, sem mudar o documento.
5. O material abre em um painel separado. Abrir o painel não registra que a pessoa abriu o material.
6. Entrar no modo Estudar não abre a margem. O botão dela mostra o total de perguntas.

## Alternativas

- **Um único modo foco:** teria um estado a mais e não deixaria fechar só uma das laterais.
- **Sempre usar 900 px:** deixaria as linhas longas demais para a leitura.
- **Separar perguntas alinhadas e sem posição em duas listas:** apagaria o estado de um cartão quando ele mudasse de lista.
- **Desmontar as áreas fechadas:** apagaria rascunhos, respostas e envios em andamento.

## Consequências

- O layout precisa medir trechos e cartões quando o texto ou os tamanhos mudam.
- Se não for possível medir, ou em telas menores que 1024 px, as perguntas aparecem em uma lista normal.
- A opção de 900 px é uma exceção ao limite padrão do design system.
- As preferências não são sincronizadas entre aparelhos.
```

Incluir no índice `docs/decisoes/README.md`:

```markdown
| [015](015-layout-do-editor.md) | Editor com laterais recolhíveis e texto largo opcional | Aceita |
```

Em `docs/02-funcionalidades.md`, acrescentar à seção 2:

```markdown
- A barra lateral mostra o total de notas e pode ser fechada no computador. Com ela fechada, "Cadernos" aparece no topo. A escolha fica salva no navegador.
```

Na seção 3, acrescentar:

```markdown
- "Material" abre e fecha o painel, sem mudar a origem do texto. Só "Abrir o material", dentro dele, registra a abertura e muda a origem dos próximos blocos.
```

Na seção 4, acrescentar:

```markdown
- Uma barra fixa oferece as formatações principais, além de Lacuna e Pergunta. No celular, ela acompanha a rolagem.
- A margem pode ser fechada sem perder o que a pessoa está fazendo. A partir de 1024 px, as perguntas ficam perto dos trechos, sem cobrir umas às outras. Abaixo disso, aparecem em uma lista depois do texto.
- O texto tem até 680 px por padrão e até 900 px com "Texto largo". Com as duas laterais fechadas, fica centralizado.
```

Na seção 5, acrescentar:

```markdown
- Entrar no modo Estudar não abre a margem. Se ela estiver fechada, o botão mostra quantas perguntas há.
```

Em `docs/03-jornada-e-telas.md`, acrescentar depois da tabela de telas:

```markdown
**Editor no computador:** o topo fixo mostra o caderno, a nota, o salvamento e os controles. A barra lateral e a margem fecham separadamente. O layout aprovado está no [protótipo do editor amplo](https://claude.ai/artifact/HKQha1p7zhmaMhnD7VdouY). O protótipo original continua sendo a referência do que não mudou.
```

Em `docs/07-design-system.md`, trocar a regra do corpo da nota por:

```markdown
- **Literata** (serif): conteúdo da pessoa (título e corpo da nota, pergunta da revisão). Corpo da nota 18px/1.75. A linha tem até 680px por padrão e até 900px quando a pessoa escolhe "Texto largo" (ADR-015).
```

No mesmo arquivo, acrescentar à tabela de tokens:

```markdown
| `sidebar` | #F6F7FA | barra lateral |
| `line` | #DDE1EA | bordas e divisórias |
| `hover` / `selected` | #EEF1F7 / #E3E7F2 | item sob o cursor / item ativo |
```

Depois da tabela:

```markdown
Larguras do editor: texto `note` (680px) e `note-wide` (900px), margem `margin-column` (300px), barra lateral `sidebar` (260px) e painel `material` (360px). Os limites da folha usam os tokens `sheet*`.
```

Em `docs/08-convencoes.md`, trocar "cada rodada da suíte usa 3" por "cada rodada da suíte usa 4".

Em `docs/09-roadmap.md`, acrescentar à Fase 1:

```markdown
- Editor com barra lateral e margem recolhíveis, texto largo opcional e perguntas ao lado dos trechos (ADR-015).
```

- [ ] **Step 7: Rodar a verificação final**

Run: `pnpm test && pnpm lint && pnpm typecheck && pnpm format:check`

Expected: PASS.

Run: `git diff --check origin/main`

Expected: nenhuma saída.

Usar `superpowers:verification-before-completion` antes de dizer que o trabalho está pronto. Conferir cada critério de aceite da spec com um teste ou resultado registrado.

- [ ] **Step 8: Fazer a revisão final**

Usar `ai-forge-core-code-review`, seguindo os padrões do Margem. Se a execução for no Maestri, pedir a revisão a um Arbiter recrutado com `--preset "Claude Code"`. Antes do primeiro `ask`, usar `maestri check` para confirmar que ele está pronto. Enviar só o diff, a issue, a spec e os docs, sem conclusões prévias, e dispensar o agente ao final.

Corrigir os problemas confirmados e repetir o Step 7. Se a correção mudar o fluxo, repetir também os E2E e a verificação visual relacionada. Preencher o checklist de `docs/10-seguranca.md`. `noteCount` não muda regras de permissão. Se a implementação mudar autenticação, permissão, criptografia ou infraestrutura, parar e pedir revisão humana.

- [ ] **Step 9: Commit, só com autorização da Mari**

```bash
git add apps/web/e2e docs/02-funcionalidades.md docs/03-jornada-e-telas.md docs/07-design-system.md docs/08-convencoes.md docs/09-roadmap.md docs/decisoes/015-layout-do-editor.md docs/decisoes/README.md docs/superpowers/specs/2026-11-30-layout-editor-design.md docs/superpowers/specs/2026-11-30-subnotas-design.md docs/superpowers/plans/2026-11-30-layout-editor.md
git commit -m "docs(editor): document and verify the new layout"
```

- [ ] **Step 10: Pedir as autorizações finais**

Mostrar os resultados à Mari e pedir autorização, separadamente, para:

1. fazer push e abrir o PR;
2. registrar a opção de 900 px e os tokens de largura no design system Margem no Claude.

Não fazer merge automático. O plano de subnotas só começa depois que este épico entrar na `main`.

## Cobertura da spec

| Parte da spec | Tarefas |
| --- | --- |
| Folha e largura | 2, 7 e 9 |
| Barra lateral e total de notas | 1, 2, 6 e 9 |
| Topo da nota | 6, 7 e 9 |
| Barra de formatação | 4, 7 e 9 |
| Margem e alinhamento | 3, 4, 7, 8 e 9 |
| Material de apoio | 5, 7 e 9 |
| Preferências | 2, 6, 7 e 9 |
| Acessibilidade e movimento | 2, 4 a 9 |
| Segurança e observabilidade | 1, 2, 8 e 9 |
| Docs, entrega e critérios de aceite | 9 |
