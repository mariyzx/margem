# Barra de cadernos em todas as telas: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** manter a mesma barra na nota, no Estúdio, na Revisão do dia e no Assistente de IA, com volta segura para a mesma nota e o mesmo ponto do texto.

**Architecture:** um layout do grupo de rotas `app/(app)` mantém montados o `WorkspaceProvider` (dados, abertura e salvamento) e o `AppShell` (barra, topo, menu e avisos). Na tela `/`, o endereço decide qual nota abrir. Ao sair dela, o documento sai da memória. Ao voltar, o app espera os salvamentos e busca a nota de novo na API.

**Tech Stack:** Next.js 15.5.29 (App Router), React 19, Tailwind v4, Motion 14, Radix FocusScope, Vitest 5, Testing Library e Playwright.

**Spec:** [`docs/superpowers/specs/2026-12-01-barra-em-todas-as-telas-design.md`](../specs/2026-12-01-barra-em-todas-as-telas-design.md). Leia a spec inteira antes de cada tarefa.

## Global Constraints

- Trabalhe só em `/home/mari/projects/margem/.claude/worktrees/editor-layout`, na branch `epic/editor-layout`. A base é a versão **sem commit** `e049cb2`, mais a spec e este plano. Nunca apague o worktree nem desfaça mudanças que já estavam nele.
- **Sem commit, push, issue, PR ou mudança no design system do Claude sem autorização da Mari.** No lugar do commit, cada tarefa termina com uma versão salva por `bash .superpowers/sdd/2026-11-30-layout-editor/snapshot.sh take`. Anote o id no `progress.md` da mesma pasta. Não use `git add`, `git mv` nem `git stash`. Para mover arquivos, use `mv`.
- Não abra, mostre nem copie arquivos `.env`. Não mexa no Docker nem no Redis. No fim, encerre só os processos iniciados por esta execução.
- "Nenhuma troca de tela pode perder texto nem abrir uma versão mais antiga do que um salvamento já iniciado nesta aba." Se um teste de salvamento falhar, a tarefa seguinte não começa.
- Não mude a API, o banco, os cookies, as permissões, as regras de estudo nem os recursos de IA. Não adicione bibliotecas.
- Código em inglês e textos em pt-BR, em `apps/web/src/messages/pt-br.ts`. Não crie comentários novos no código. Use só tokens de cor, largura e movimento.
- Links e botões têm pelo menos 44 px de altura abaixo de 768 px. Com movimento reduzido, tudo muda na hora.
- As navegações dentro do app usam `scroll={false}` ou `{ scroll: false }`. Sem isso, o Next rola a página para o topo antes de o app guardar a posição.
- A preferência continua em `margem:editor-layout`, no mesmo formato. Títulos, textos, ids e rolagens não vão para logs nem para o armazenamento do navegador.
- Não rode `next build` com `next dev` aberto neste worktree. Use o build de produção para os testes no navegador. Cada rodada do E2E completo gasta 4 dos 5 links por hora. Avise a Mari antes de rodar.
- Use comandos simples e separados. Se um hook bloquear algo, siga a instrução dele e não tente contornar o bloqueio.

## Estrutura de arquivos

| Arquivo em `apps/web/src` | Mudança e responsabilidade |
| --- | --- |
| `lib/note-address.ts` e teste | criar: ler e montar endereços |
| `lib/note-scroll.ts` e teste | criar: guardar e restaurar a rolagem |
| `lib/use-workspace.tsx` e teste | criar: dados, abertura, salvamento e ações |
| `lib/api.ts` | mudar: informar o status quando `fetchNote` falha |
| `components/shell-context.tsx` | criar: áreas do topo, preferências e foco |
| `components/screen-title.tsx` | criar: `ScreenMain`, `ScreenTitle` e `ScreenHeading` |
| `components/app-shell.tsx` e teste | criar: barra, topo, menu e avisos |
| `components/notebook-sidebar.tsx` e teste | mudar: tela atual, última nota, logo e menu |
| `components/note-workspace.tsx` e teste | mudar: `h1` e rolagem |
| `app/(app)/layout.tsx` | criar: layout compartilhado |
| `app/(app)/page.tsx` e teste | mover de `app/`: tela da nota |
| `app/(app)/estudio/[notebookId]/page.tsx` | mover de `app/estudio/` |
| `app/(app)/revisar/page.tsx` | mover de `app/revisar/` |
| `app/(app)/configuracoes/ia/page.tsx` | mover de `app/configuracoes/ia/` |
| `app/configuracoes/ia/openrouter/page.tsx` | não mover nem mudar |
| `components/studio/{studio-overview,read-mode,session-mode,session-setup}.tsx` | mudar: níveis dos títulos |
| `components/back-home.tsx` e teste | remover |
| `test/navigation.tsx` | criar: simular a navegação do Next nos testes |

---

### Task 1: Endereço, resposta 404 e rolagem

**Files:**
- Create: `apps/web/src/lib/note-address.ts`, `apps/web/src/lib/note-address.test.ts`
- Create: `apps/web/src/lib/note-scroll.ts`, `apps/web/src/lib/note-scroll.test.tsx`
- Modify: `apps/web/src/lib/api.ts` (`fetchNote`)
- Test: `apps/web/src/lib/fetch-note.test.ts`

**Interfaces:**
- Produces: `type NoteAddress = { kind: "note"; noteId: string } | { kind: "notebook"; notebookId: string } | { kind: "last" }`
- Produces: `readNoteAddress(params: Pick<URLSearchParams, "get">): NoteAddress`, `addressHref(address: NoteAddress): string`, `noteHref(noteId: string): string`, `notebookHref(notebookId: string): string`
- Produces: `interface NoteScroll { save(noteId: string, top: number): void; read(noteId: string): number; forget(noteId: string): void }`, `createNoteScroll(): NoteScroll`, `useNoteScroll(noteId: string | undefined, ready: boolean, memory: NoteScroll): void`
- Produces: `fetchNote` rejeita com `ApiError`, que tem `status`.

- [ ] **Step 1: Escrever os testes**

`note-address.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { addressHref, noteHref, notebookHref, readNoteAddress } from "./note-address";

describe("note address", () => {
  it.each([
    ["", { kind: "last" }],
    ["note=n1", { kind: "note", noteId: "n1" }],
    ["notebook=nb1", { kind: "notebook", notebookId: "nb1" }],
    ["note=n1&notebook=nb1", { kind: "note", noteId: "n1" }],
    ["note=&notebook=nb1", { kind: "notebook", notebookId: "nb1" }],
  ])("reads %j", (search, expected) => {
    expect(readNoteAddress(new URLSearchParams(search))).toEqual(expected);
  });

  it("round-trips special characters", () => {
    for (const href of [noteHref("a/b&c"), notebookHref("á ?"), "/"]) {
      const address = readNoteAddress(new URL(href, "http://localhost").searchParams);
      expect(addressHref(address)).toBe(href);
    }
  });
});
```

`fetch-note.test.ts`:

```ts
import { afterEach, expect, it, vi } from "vitest";
import { fetchNote } from "./api";

afterEach(() => vi.unstubAllGlobals());

it.each([404, 500])("reports status %i when a note cannot be opened", async (status) => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status })),
  );
  await expect(fetchNote("n1")).rejects.toMatchObject({ name: "ApiError", status });
});
```

`note-scroll.test.tsx`:

```tsx
import { act, fireEvent, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createNoteScroll, useNoteScroll, type NoteScroll } from "./note-scroll";

let top = 0;
let frames: FrameRequestCallback[] = [];

function Probe({ id, ready, memory }: { id: string; ready: boolean; memory: NoteScroll }) {
  useNoteScroll(id, ready, memory);
  return null;
}

async function settle() {
  await act(async () => undefined);
  act(() => frames.splice(0).forEach((frame) => frame(0)));
}

beforeEach(() => {
  top = 0;
  frames = [];
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => frames.push(frame));
  vi.spyOn(window, "scrollY", "get").mockImplementation(() => top);
  vi.spyOn(window, "scrollTo").mockImplementation(((_x: number, y: number) => {
    top = y;
  }) as typeof window.scrollTo);
});

describe("useNoteScroll", () => {
  it("restores each note after its editor is ready", async () => {
    const memory = createNoteScroll();
    memory.save("n1", 320);
    const view = render(<Probe id="n1" ready={false} memory={memory} />);
    await settle();
    expect(top).toBe(0);
    view.rerender(<Probe id="n1" ready memory={memory} />);
    await settle();
    expect(top).toBe(320);
    top = 450;
    view.unmount();
    expect(memory.read("n1")).toBe(450);
  });

  it("does not move the page after the person scrolls or types", async () => {
    for (const start of [() => fireEvent.wheel(window), () => fireEvent.keyDown(window)]) {
      const memory = createNoteScroll();
      memory.save("n1", 320);
      const view = render(<Probe id="n1" ready={false} memory={memory} />);
      start();
      top = 80;
      view.rerender(<Probe id="n1" ready memory={memory} />);
      await settle();
      expect(top).toBe(80);
      view.unmount();
    }
  });

  it("keeps the saved position when the note closes before it is restored", () => {
    const memory = createNoteScroll();
    memory.save("n1", 320);
    render(<Probe id="n1" ready={false} memory={memory} />).unmount();
    expect(memory.read("n1")).toBe(320);
    memory.forget("n1");
    expect(memory.read("n1")).toBe(0);
  });
});
```

- [ ] **Step 2: Confirmar a falha**

Run: `rtk bypass pnpm --filter @margem/web exec vitest run --reporter=dot src/lib/note-address.test.ts src/lib/note-scroll.test.tsx src/lib/fetch-note.test.ts`

Expected: FAIL. Os dois módulos ainda não existem, e `fetchNote` rejeita com `Error`, sem `status`.

- [ ] **Step 3: Implementar**

`note-address.ts`:

```ts
export type NoteAddress =
  | { kind: "note"; noteId: string }
  | { kind: "notebook"; notebookId: string }
  | { kind: "last" };

export function noteHref(noteId: string): string {
  return `/?note=${encodeURIComponent(noteId)}`;
}

export function notebookHref(notebookId: string): string {
  return `/?notebook=${encodeURIComponent(notebookId)}`;
}

export function readNoteAddress(params: Pick<URLSearchParams, "get">): NoteAddress {
  const noteId = params.get("note");
  if (noteId) return { kind: "note", noteId };
  const notebookId = params.get("notebook");
  return notebookId ? { kind: "notebook", notebookId } : { kind: "last" };
}

export function addressHref(address: NoteAddress): string {
  if (address.kind === "note") return noteHref(address.noteId);
  if (address.kind === "notebook") return notebookHref(address.notebookId);
  return "/";
}
```

`note-scroll.ts`:

```ts
"use client";

import * as React from "react";

export interface NoteScroll {
  save(noteId: string, top: number): void;
  read(noteId: string): number;
  forget(noteId: string): void;
}

const TOUCH_EVENTS = ["wheel", "touchmove", "pointerdown", "keydown"] as const;

export function createNoteScroll(): NoteScroll {
  const tops = new Map<string, number>();
  return {
    save: (noteId, top) => void tops.set(noteId, top),
    read: (noteId) => tops.get(noteId) ?? 0,
    forget: (noteId) => void tops.delete(noteId),
  };
}

export function useNoteScroll(
  noteId: string | undefined,
  ready: boolean,
  memory: NoteScroll,
): void {
  const settledRef = React.useRef(false);

  React.useLayoutEffect(() => {
    if (!noteId) return;
    settledRef.current = false;
    window.scrollTo(0, 0);
    const settle = () => {
      settledRef.current = true;
    };
    for (const event of TOUCH_EVENTS) window.addEventListener(event, settle, { passive: true });
    return () => {
      for (const event of TOUCH_EVENTS) window.removeEventListener(event, settle);
      if (settledRef.current) memory.save(noteId, window.scrollY);
    };
  }, [memory, noteId]);

  React.useEffect(() => {
    if (!noteId || !ready) return;
    let active = true;
    void Promise.resolve(document.fonts?.ready).then(() => {
      if (!active) return;
      requestAnimationFrame(() => {
        if (!active || settledRef.current) return;
        settledRef.current = true;
        window.scrollTo(0, memory.read(noteId));
      });
    });
    return () => {
      active = false;
    };
  }, [memory, noteId, ready]);
}
```

O navegador limita `scrollTo` ao fim da página. Isso resolve o caso da nota que ficou menor.

Em `fetchNote`, troque o bloco `if (!res.ok) { throw … }` por:

```ts
  if (!res.ok) await failed(res, "Fetch note");
```

- [ ] **Step 4: Confirmar que passa**

Rode de novo o comando do Step 2. Expected: PASS. Depois, rode `pnpm --filter @margem/web typecheck`. Expected: PASS.

- [ ] **Step 5: Salvar a versão**

Run: `bash .superpowers/sdd/2026-11-30-layout-editor/snapshot.sh take`. Anote o id e os resultados no `progress.md`.

---

### Task 2: Estado compartilhado na tela `/`

**Files:**
- Create: `apps/web/src/test/navigation.tsx`
- Create: `apps/web/src/lib/use-workspace.tsx`, `apps/web/src/lib/use-workspace.test.tsx`
- Modify: `apps/web/src/app/page.tsx`, `apps/web/src/app/page.test.tsx`, `apps/web/src/messages/pt-br.ts`

**Interfaces:**
- Consumes: tudo o que a Task 1 produz.
- Produces: `WorkspaceProvider({ children })`, `useWorkspace(): Workspace` e `useNotesScreen(): void`.
- Produces: `Workspace`, com estes campos:
  - `status: "loading" | "ready" | "error"`, `user: AuthUser | null`, `notebooks: NotebookDto[]`
  - `currentNotebookId: string | null`, `selectedNote: NoteDto | null`, `lastNoteId: string | null`
  - `loadingNote: boolean`, `noteFailed: boolean`, `creatingNotebook: boolean`, `error: string | null`, `noteScroll: NoteScroll`
  - `reload(): void`, `setError(message: string | null): void`
  - `openAddress(address: NoteAddress): void`, `retryNote(): void`, `leaveNotes(): void`
  - `goToNote(noteId: string): void`, `goToNotebook(notebookId: string): void`, `visitNotebook(notebookId: string): void`
  - `startNewNotebook(): void`, `cancelNewNotebook(): void`
  - `createNotebook(values: { name: string; color: NotebookColor }): Promise<void>`
  - `createNote(notebookId: string, sourceId?: string): Promise<void>`
  - `loadMoreNotes(notebookId: string): Promise<void>`
  - `saveNote(noteId: string, values: NoteChanges): Promise<boolean>`
  - `deleteNote(notebookId: string, noteId: string): Promise<void>`
- Produces, para os testes: `navigation.reset(href?: string)`, `navigation.go(href: string)`, `navigation.href()`, `router`, `usePathname`, `useSearchParams`, `useRouter`, `useParams` e `LinkStub`.

- [ ] **Step 1: Criar a navegação simulada**

`src/test/navigation.tsx`:

```tsx
import * as React from "react";
import { vi } from "vitest";

let url = new URL("http://localhost/");
const listeners = new Set<() => void>();

function go(href: string) {
  url = new URL(href, url);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const navigation = {
  go,
  href: () => `${url.pathname}${url.search}`,
  reset(href = "/") {
    url = new URL(href, "http://localhost");
  },
};

export const router = {
  push: vi.fn((href: string) => go(href)),
  replace: vi.fn((href: string) => go(href)),
};

export const useRouter = () => router;
export const usePathname = () => React.useSyncExternalStore(subscribe, () => url.pathname);
export function useSearchParams() {
  const search = React.useSyncExternalStore(subscribe, () => url.search);
  return React.useMemo(() => new URLSearchParams(search), [search]);
}
export function useParams() {
  const pathname = usePathname();
  return { notebookId: decodeURIComponent(pathname.split("/")[2] ?? "") };
}

interface LinkStubProps extends React.ComponentProps<"a"> {
  href: string;
  scroll?: boolean;
  onNavigate?: () => void;
}

export function LinkStub({ href, scroll, onNavigate, ...props }: LinkStubProps) {
  return (
    <a
      {...props}
      href={href}
      data-scroll={String(scroll)}
      onClick={(event) => {
        event.preventDefault();
        onNavigate?.();
        go(href);
      }}
    />
  );
}
```

- [ ] **Step 2: Escrever os testes do estado**

`src/lib/use-workspace.test.tsx`:

```tsx
import type { NotebookDto, NoteDto } from "@margem/shared";
import { act, render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { navigation, router, usePathname } from "../test/navigation";

vi.mock("next/navigation", () => import("../test/navigation"));
vi.mock("./api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./api")>()),
  createNote: vi.fn(),
  createNotebook: vi.fn(),
  deleteNote: vi.fn(),
  fetchCurrentUser: vi.fn(),
  fetchNote: vi.fn(),
  fetchNotebooks: vi.fn(),
  updateNote: vi.fn(),
}));

import {
  ApiError,
  createNote,
  createNotebook,
  deleteNote,
  fetchCurrentUser,
  fetchNote,
  fetchNotebooks,
  updateNote,
} from "./api";
import { messages } from "../messages/pt-br";
import { useNotesScreen, useWorkspace, WorkspaceProvider } from "./use-workspace";

type Workspace = ReturnType<typeof useWorkspace>;

const now = "2026-12-01T12:00:00.000Z";
let current: Workspace;
let server: Record<string, NoteDto>;
let mountedDocs: unknown[];

function makeNote(id: string, notebookId: string, text = id): NoteDto {
  return {
    id,
    notebookId,
    authorId: "u1",
    title: id,
    doc: { text },
    materialOpenedAt: null,
    sourceId: null,
    createdAt: now,
    updatedAt: now,
  };
}

function makeNotebook(id: string, notes: NoteDto[]): NotebookDto {
  return {
    id,
    name: id,
    color: "bic",
    createdAt: now,
    updatedAt: now,
    noteCount: notes.length,
    notes: notes.map(({ doc: _doc, ...summary }) => summary),
  };
}

function Notes() {
  useNotesScreen();
  const { selectedNote } = useWorkspace();
  if (selectedNote) mountedDocs.push(selectedNote.doc);
  return null;
}

function Screens() {
  current = useWorkspace();
  const pathname = usePathname();
  if (current.status !== "ready") return null;
  return pathname === "/" ? <Notes /> : null;
}

async function open(href = "/") {
  navigation.reset(href);
  const view = render(
    <WorkspaceProvider>
      <Screens />
    </WorkspaceProvider>,
  );
  await waitFor(() => expect(current.status).not.toBe("loading"));
  await act(async () => undefined);
  return view;
}

const go = (href: string) => act(async () => navigation.go(href));
const isOpen = (id: string) => waitFor(() => expect(current.selectedNote?.id).toBe(id));

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function holdSave() {
  const gate = deferred();
  vi.mocked(updateNote).mockImplementationOnce(async (id, values) => {
    await gate.promise;
    server[id] = { ...server[id]!, ...values } as NoteDto;
    return server[id];
  });
  return gate;
}

beforeEach(() => {
  vi.clearAllMocks();
  mountedDocs = [];
  server = {
    n1: makeNote("n1", "nb1"),
    n2: makeNote("n2", "nb1"),
    b1: makeNote("b1", "nb2"),
    old: makeNote("old", "nb2"),
  };
  vi.mocked(fetchCurrentUser).mockResolvedValue({
    id: "u1",
    email: "teste@margem.local",
    name: null,
    avatarUrl: null,
  });
  vi.mocked(fetchNotebooks).mockResolvedValue([
    makeNotebook("nb1", [server.n1!, server.n2!]),
    makeNotebook("nb2", [server.b1!]),
    makeNotebook("empty", []),
  ]);
  vi.mocked(fetchNote).mockImplementation(async (id) => {
    if (!server[id]) throw new ApiError("missing", 404);
    return server[id];
  });
});

describe("opening from the address", () => {
  it.each([
    ["/", "n1", "nb1"],
    ["/?notebook=nb2", "b1", "nb2"],
    ["/?notebook=missing", "n1", "nb1"],
    ["/?note=old", "old", "nb2"],
    ["/?note=n2&notebook=nb2", "n2", "nb1"],
  ])("opens %s", async (href, noteId, notebookId) => {
    await open(href);
    await isOpen(noteId);
    expect(current.currentNotebookId).toBe(notebookId);
    expect(navigation.href()).toBe(`/?note=${noteId}`);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("follows address changes while it stays mounted", async () => {
    await open();
    await go("/revisar");
    expect(current.selectedNote).toBeNull();
    await go("/?note=old");
    await isOpen("old");
    await go("/?note=n2");
    await isOpen("n2");
  });

  it("opens an empty notebook but still remembers the last note", async () => {
    await open();
    await go("/?notebook=empty");
    expect(current.selectedNote).toBeNull();
    expect(current.loadingNote).toBe(false);
    expect(current.currentNotebookId).toBe("empty");
    expect(current.lastNoteId).toBe("n1");
    await go("/");
    await isOpen("n1");
  });

  it("falls back once when the note does not exist", async () => {
    await open("/?note=missing");
    await isOpen("n1");
    expect(current.error).toBe(messages.notes.notFound);
    expect(fetchNote).toHaveBeenCalledTimes(2);
    expect(navigation.href()).toBe("/?note=n1");
    expect(current.loadingNote).toBe(false);
  });

  it("stops on an empty screen when every listed note is missing", async () => {
    server = {};
    await open();
    await waitFor(() => expect(current.notebooks[0]?.notes).toEqual([]));
    expect(current.loadingNote).toBe(false);
    expect(current.selectedNote).toBeNull();
    expect(fetchNote).toHaveBeenCalledTimes(2);
  });

  it("keeps the open note and its address when another one fails to load", async () => {
    await open();
    await isOpen("n1");
    vi.mocked(fetchNote).mockRejectedValueOnce(new Error("offline"));
    await go("/?note=n2");
    await waitFor(() => expect(current.error).toBe(messages.notes.openError));
    expect(current.selectedNote?.id).toBe("n1");
    expect(navigation.href()).toBe("/?note=n1");
    await go("/?note=n2");
    await isOpen("n2");
  });

  it("offers another try when nothing is open", async () => {
    vi.mocked(fetchNote).mockRejectedValueOnce(new Error("offline"));
    await open("/?note=n2");
    await waitFor(() => expect(current.noteFailed).toBe(true));
    expect(current.loadingNote).toBe(false);
    act(() => current.retryNote());
    await isOpen("n2");
    expect(current.noteFailed).toBe(false);
  });

  it("ignores old responses after another note or screen is chosen", async () => {
    await open();
    await isOpen("n1");
    const slow = deferred<NoteDto>();
    vi.mocked(fetchNote).mockImplementationOnce(() => slow.promise);
    await go("/?note=n2");
    await go("/?note=b1");
    await isOpen("b1");
    const second = deferred<NoteDto>();
    vi.mocked(fetchNote).mockImplementationOnce(() => second.promise);
    await go("/?note=n2");
    await go("/revisar");
    await act(async () => {
      slow.resolve(server.n2!);
      second.resolve(server.n2!);
    });
    expect(navigation.href()).toBe("/revisar");
    expect(current.selectedNote).toBeNull();
    expect(current.lastNoteId).toBe("b1");
  });
});

describe("saving while changing screens", () => {
  it.each(["/estudio/nb1", "/revisar", "/configuracoes/ia"])(
    "never mounts older text after visiting %s",
    async (screen) => {
      await open();
      await isOpen("n1");
      const gate = holdSave();
      act(() => void current.saveNote("n1", { doc: { text: "new" } }));
      await go(screen);
      mountedDocs = [];
      vi.mocked(fetchNote).mockClear();
      await go("/");
      expect(fetchNote).not.toHaveBeenCalled();
      expect(current.loadingNote).toBe(true);
      await act(async () => gate.resolve());
      await isOpen("n1");
      expect(mountedDocs.length).toBeGreaterThan(0);
      for (const doc of mountedDocs) expect(doc).toEqual({ text: "new" });
    },
  );

  it("loads again when a save starts during the request", async () => {
    await open();
    await go("/revisar");
    const response = deferred();
    vi.mocked(fetchNote).mockImplementationOnce(async (id) => {
      const stale = server[id]!;
      await response.promise;
      return stale;
    });
    mountedDocs = [];
    await go("/");
    const gate = holdSave();
    act(() => void current.saveNote("n1", { doc: { text: "new" } }));
    await act(async () => response.resolve());
    expect(current.selectedNote).toBeNull();
    await act(async () => gate.resolve());
    await isOpen("n1");
    for (const doc of mountedDocs) expect(doc).toEqual({ text: "new" });
  });

  it("updates only the title when a save finishes on another screen", async () => {
    await open();
    await isOpen("n1");
    const gate = holdSave();
    act(() => void current.saveNote("n1", { title: "Novo título" }));
    await go("/revisar");
    await act(async () => gate.resolve());
    expect(current.notebooks[0]?.notes?.[0]?.title).toBe("Novo título");
    expect(current.selectedNote).toBeNull();
    expect(navigation.href()).toBe("/revisar");
  });

  it("shows a save error on another screen", async () => {
    await open();
    await go("/revisar");
    vi.mocked(updateNote).mockRejectedValueOnce(new Error("offline"));
    let saved = true;
    await act(async () => {
      saved = await current.saveNote("n1", { title: "x" });
    });
    expect(saved).toBe(false);
    expect(current.error).toBe(messages.notes.saveError);
  });
});

describe("actions from other screens", () => {
  it("uses the Studio notebook without changing the last note", async () => {
    await open();
    await isOpen("n1");
    await go("/estudio/nb2");
    act(() => current.visitNotebook("nb2"));
    expect(current.currentNotebookId).toBe("nb2");
    expect(current.lastNoteId).toBe("n1");
    act(() => current.visitNotebook("missing"));
    expect(current.currentNotebookId).toBe("nb2");
  });

  it("fetches a created note before mounting it", async () => {
    await open();
    await go("/revisar");
    server.n3 = makeNote("n3", "nb1", "server");
    vi.mocked(createNote).mockResolvedValue(makeNote("n3", "nb1", "created"));
    mountedDocs = [];
    await act(() => current.createNote("nb1"));
    await isOpen("n3");
    expect(mountedDocs).not.toContainEqual({ text: "created" });
    expect(current.notebooks[0]?.noteCount).toBe(3);
  });

  it("does not leave the new screen when a note is created late", async () => {
    await open();
    await go("/revisar");
    const created = deferred<NoteDto>();
    vi.mocked(createNote).mockImplementationOnce(() => created.promise);
    act(() => void current.createNote("nb1"));
    await go("/configuracoes/ia");
    await act(async () => created.resolve(makeNote("n3", "nb1")));
    expect(navigation.href()).toBe("/configuracoes/ia");
    expect(current.notebooks[0]?.notes?.[0]?.id).toBe("n3");
  });

  it("forgets a deleted last note without changing screens", async () => {
    await open();
    await isOpen("n1");
    current.noteScroll.save("n1", 300);
    await go("/revisar");
    await act(() => current.deleteNote("nb1", "n1"));
    expect(deleteNote).toHaveBeenCalledWith("n1");
    expect(current.lastNoteId).toBeNull();
    expect(current.noteScroll.read("n1")).toBe(0);
    expect(navigation.href()).toBe("/revisar");
    expect(current.notebooks[0]?.noteCount).toBe(1);
  });

  it("opens the next note, then the empty notebook, when the open note is deleted", async () => {
    await open();
    await isOpen("n1");
    await act(() => current.deleteNote("nb1", "n1"));
    await isOpen("n2");
    await act(() => current.deleteNote("nb1", "n2"));
    expect(navigation.href()).toBe("/?notebook=nb1");
    expect(current.selectedNote).toBeNull();
    expect(current.loadingNote).toBe(false);
  });

  it("keeps the new notebook form until it is cancelled", async () => {
    await open();
    await isOpen("n1");
    await go("/revisar");
    vi.mocked(fetchNote).mockClear();
    await act(async () => current.startNewNotebook());
    expect(navigation.href()).toBe("/");
    expect(current.creatingNotebook).toBe(true);
    expect(fetchNote).not.toHaveBeenCalled();
    await act(async () => current.cancelNewNotebook());
    expect(current.creatingNotebook).toBe(false);
    await isOpen("n1");
  });

  it("pauses a note that is loading while the form is open", async () => {
    await open();
    await isOpen("n1");
    const slow = deferred<NoteDto>();
    vi.mocked(fetchNote).mockImplementationOnce(() => slow.promise);
    await go("/?note=n2");
    act(() => current.startNewNotebook());
    await act(async () => slow.resolve(server.n2!));
    expect(current.selectedNote?.id).toBe("n1");
    expect(current.creatingNotebook).toBe(true);
    await act(async () => current.cancelNewNotebook());
    await isOpen("n2");
  });

  it("opens a new notebook", async () => {
    await open();
    await act(async () => current.startNewNotebook());
    vi.mocked(createNotebook).mockResolvedValue(makeNotebook("new", []));
    await act(() => current.createNotebook({ name: "Redes", color: "bic" }));
    expect(navigation.href()).toBe("/?notebook=new");
    expect(current.currentNotebookId).toBe("new");
    expect(current.creatingNotebook).toBe(false);
    expect(current.selectedNote).toBeNull();
  });
});

describe("loading the workspace", () => {
  it("goes to sign in without a session", async () => {
    vi.mocked(fetchCurrentUser).mockResolvedValue(null);
    navigation.reset();
    render(
      <WorkspaceProvider>
        <Screens />
      </WorkspaceProvider>,
    );
    await waitFor(() => expect(navigation.href()).toBe("/entrar"));
    expect(fetchNotebooks).not.toHaveBeenCalled();
  });

  it("goes to sign in when the session ends before the notebooks load", async () => {
    vi.mocked(fetchNotebooks).mockRejectedValueOnce(new ApiError("expired", 401));
    navigation.reset();
    render(
      <WorkspaceProvider>
        <Screens />
      </WorkspaceProvider>,
    );
    await waitFor(() => expect(navigation.href()).toBe("/entrar"));
  });

  it("checks the session again when returning to the notes", async () => {
    await open();
    await go("/revisar");
    vi.mocked(fetchCurrentUser).mockResolvedValueOnce(null);
    await go("/");
    await waitFor(() => expect(navigation.href()).toBe("/entrar"));
  });

  it("shows an error and tries again when notebooks fail to load", async () => {
    vi.mocked(fetchNotebooks).mockRejectedValueOnce(new Error("offline"));
    await open();
    expect(current.status).toBe("error");
    expect(navigation.href()).toBe("/");
    act(() => current.reload());
    await waitFor(() => expect(current.status).toBe("ready"));
  });

  it("does not keep one account's data for the next one", async () => {
    const first = await open();
    await isOpen("n1");
    current.noteScroll.save("n1", 300);
    first.unmount();
    vi.mocked(fetchNotebooks).mockResolvedValue([makeNotebook("other", [])]);
    await open();
    expect(current.notebooks.map((notebook) => notebook.id)).toEqual(["other"]);
    expect(current.lastNoteId).toBeNull();
    expect(current.noteScroll.read("n1")).toBe(0);
  });
});
```

- [ ] **Step 3: Confirmar a falha**

Run: `rtk bypass pnpm --filter @margem/web exec vitest run --reporter=dot src/lib/use-workspace.test.tsx`

Expected: FAIL, porque `./use-workspace` ainda não existe.

- [ ] **Step 4: Criar os textos e o estado**

Em `messages.notes`, adicione:

```ts
    notFound: "Essa nota não foi encontrada.",
    openError: "Não foi possível abrir a nota. Confira a conexão e tente de novo.",
    loading: "Carregando a nota",
    retry: "Tentar de novo",
```

Em `messages.notebooks`, adicione:

```ts
    loadError: "Não foi possível carregar seus cadernos. Confira a conexão e tente de novo.",
    lastNote: "Você estava aqui",
```

`src/lib/use-workspace.tsx`:

```tsx
"use client";

import type { AuthUser, NotebookColor, NotebookDto, NoteDto } from "@margem/shared";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { messages } from "../messages/pt-br";
import {
  ApiError,
  createNote as createNoteRequest,
  createNotebook as createNotebookRequest,
  deleteNote as deleteNoteRequest,
  fetchCurrentUser,
  fetchNote,
  fetchNotebookNotes,
  fetchNotebooks,
  updateNote,
} from "./api";
import { createErrorMessage } from "./errors";
import {
  addressHref,
  noteHref,
  notebookHref,
  readNoteAddress,
  type NoteAddress,
} from "./note-address";
import { changeNoteCount } from "./note-count";
import { createNoteScroll } from "./note-scroll";

export interface NoteChanges {
  title?: string;
  doc?: Record<string, unknown>;
  sourceId?: string;
  materialOpenedAt?: string;
}

const noteSaves = new Map<string, Promise<void>>();

function useLatestState<T>(initial: T) {
  const [value, setValue] = React.useState<T>(initial);
  const ref = React.useRef<T>(initial);
  const update = React.useCallback((change: (previous: T) => T) => {
    const next = change(ref.current);
    ref.current = next;
    setValue(() => next);
  }, []);
  return [value, update, ref] as const;
}

function useWorkspaceState() {
  const router = useRouter();
  const pathname = usePathname();
  const [status, setStatus] = React.useState<"loading" | "ready" | "error">("loading");
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [notebooks, updateNotebooks, notebooksRef] = useLatestState<NotebookDto[]>([]);
  const [selectedNote, updateSelectedNote, selectedNoteRef] = useLatestState<NoteDto | null>(null);
  const [lastNoteId, updateLastNoteId, lastNoteIdRef] = useLatestState<string | null>(null);
  const [creatingNotebook, updateCreating, creatingRef] = useLatestState(false);
  const [openedNotebookId, setOpenedNotebookId] = React.useState<string | null>(null);
  const [loadingNote, setLoadingNote] = React.useState(false);
  const [noteFailed, setNoteFailed] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [noteScroll] = React.useState(createNoteScroll);

  const loadIdRef = React.useRef(0);
  const requestIdRef = React.useRef(0);
  const visitRef = React.useRef(0);
  const onNotesRef = React.useRef(false);
  const loadingNoteIdRef = React.useRef<string | null>(null);
  const addressRef = React.useRef<NoteAddress>({ kind: "last" });
  const ownAddressRef = React.useRef<string | null>(null);
  const deletedNoteIdsRef = React.useRef(new Set<string>());

  const load = React.useCallback(async () => {
    const loadId = ++loadIdRef.current;
    const isCurrent = () => loadIdRef.current === loadId;
    setStatus("loading");
    const loadedUser = await fetchCurrentUser().catch(() => null);
    if (!isCurrent()) return;
    if (!loadedUser) {
      router.replace("/entrar");
      return;
    }
    try {
      const list = await fetchNotebooks();
      if (!isCurrent()) return;
      setUser(loadedUser);
      updateNotebooks(() => list);
      setStatus("ready");
    } catch (loadError) {
      if (!isCurrent()) return;
      if (loadError instanceof ApiError && loadError.status === 401) router.replace("/entrar");
      else setStatus("error");
    }
  }, [router, updateNotebooks]);

  React.useEffect(() => {
    void load();
    return () => {
      loadIdRef.current++;
    };
  }, [load]);

  React.useEffect(() => {
    visitRef.current++;
    if (pathname !== "/") updateCreating(() => false);
  }, [pathname, updateCreating]);

  const stopLoading = React.useCallback(() => {
    requestIdRef.current++;
    loadingNoteIdRef.current = null;
    setLoadingNote(false);
  }, []);

  const showNote = React.useCallback(
    (note: NoteDto) => {
      updateSelectedNote(() => note);
      updateLastNoteId(() => note.id);
      setOpenedNotebookId(note.notebookId);
      setNoteFailed(false);
    },
    [updateLastNoteId, updateSelectedNote],
  );

  const replaceAddress = React.useCallback(
    (href: string) => {
      if (addressHref(addressRef.current) === href) return;
      ownAddressRef.current = href;
      router.replace(href, { scroll: false });
    },
    [router],
  );

  const forgetNote = React.useCallback(
    (noteId: string) => {
      noteScroll.forget(noteId);
      updateLastNoteId((previous) => (previous === noteId ? null : previous));
      updateSelectedNote((previous) => (previous?.id === noteId ? null : previous));
      updateNotebooks((previous) =>
        previous.map((notebook) =>
          notebook.notes?.some((note) => note.id === noteId)
            ? { ...notebook, notes: notebook.notes.filter((note) => note.id !== noteId) }
            : notebook,
        ),
      );
    },
    [noteScroll, updateLastNoteId, updateNotebooks, updateSelectedNote],
  );

  const resolveAddress = React.useCallback(
    (address: NoteAddress) => {
      const openDefault = () => {
        const lastId = lastNoteIdRef.current;
        if (lastId) {
          void openNote(lastId);
          return;
        }
        const first = notebooksRef.current[0];
        if (first) openNotebook(first, "/");
        else showEmpty(null, "/");
      };

      const showEmpty = (notebookId: string | null, href: string) => {
        stopLoading();
        updateSelectedNote(() => null);
        setOpenedNotebookId(notebookId);
        setNoteFailed(false);
        replaceAddress(href);
      };

      const openNotebook = (notebook: NotebookDto, emptyHref: string) => {
        const first = notebook.notes?.[0];
        if (first) void openNote(first.id);
        else showEmpty(notebook.id, emptyHref);
      };

      const openNote = async (noteId: string) => {
        stopLoading();
        setNoteFailed(false);
        const open = selectedNoteRef.current;
        if (open?.id === noteId) {
          showNote(open);
          replaceAddress(noteHref(noteId));
          return;
        }
        const requestId = requestIdRef.current;
        const isCurrent = () => requestIdRef.current === requestId;
        loadingNoteIdRef.current = noteId;
        setLoadingNote(true);
        try {
          while (isCurrent()) {
            const saves = noteSaves.get(noteId);
            await saves;
            if (!isCurrent()) return;
            const note = await fetchNote(noteId);
            if (!isCurrent()) return;
            if (deletedNoteIdsRef.current.has(noteId)) throw new ApiError("Note deleted", 404);
            if (noteSaves.get(noteId) === saves) {
              stopLoading();
              showNote(note);
              replaceAddress(noteHref(note.id));
              return;
            }
          }
        } catch (openError) {
          if (!isCurrent()) return;
          stopLoading();
          if (openError instanceof ApiError && openError.status === 404) {
            forgetNote(noteId);
            setError(messages.notes.notFound);
            openDefault();
            return;
          }
          setError(messages.notes.openError);
          const stillOpen = selectedNoteRef.current;
          if (stillOpen) replaceAddress(noteHref(stillOpen.id));
          else setNoteFailed(true);
        }
      };

      if (address.kind === "note") {
        void openNote(address.noteId);
        return;
      }
      const notebook =
        address.kind === "notebook"
          ? notebooksRef.current.find((item) => item.id === address.notebookId)
          : undefined;
      if (notebook) openNotebook(notebook, notebookHref(notebook.id));
      else openDefault();
    },
    [
      forgetNote,
      lastNoteIdRef,
      notebooksRef,
      replaceAddress,
      selectedNoteRef,
      showNote,
      stopLoading,
      updateSelectedNote,
    ],
  );

  const openAddress = React.useCallback(
    (address: NoteAddress) => {
      const entering = !onNotesRef.current;
      const own = ownAddressRef.current === addressHref(address);
      onNotesRef.current = true;
      ownAddressRef.current = null;
      addressRef.current = address;
      if (!entering && !own) {
        visitRef.current++;
        updateCreating(() => false);
      }
      if (!creatingRef.current) resolveAddress(address);
    },
    [creatingRef, resolveAddress, updateCreating],
  );

  const leaveNotes = React.useCallback(() => {
    onNotesRef.current = false;
    ownAddressRef.current = null;
    stopLoading();
    updateSelectedNote(() => null);
    setNoteFailed(false);
  }, [stopLoading, updateSelectedNote]);

  const retryNote = React.useCallback(
    () => resolveAddress(addressRef.current),
    [resolveAddress],
  );

  const goToNote = React.useCallback(
    (noteId: string) => {
      updateCreating(() => false);
      const href = noteHref(noteId);
      if (onNotesRef.current && addressHref(addressRef.current) === href) {
        resolveAddress(addressRef.current);
        return;
      }
      router.push(href, { scroll: false });
    },
    [resolveAddress, router, updateCreating],
  );

  const goToNotebook = React.useCallback(
    (notebookId: string) => {
      updateCreating(() => false);
      const href = notebookHref(notebookId);
      if (onNotesRef.current && addressHref(addressRef.current) === href) {
        resolveAddress(addressRef.current);
        return;
      }
      router.push(href, { scroll: false });
    },
    [resolveAddress, router, updateCreating],
  );

  const visitNotebook = React.useCallback(
    (notebookId: string) => {
      if (notebooksRef.current.some((notebook) => notebook.id === notebookId)) {
        setOpenedNotebookId(notebookId);
      }
    },
    [notebooksRef],
  );

  const startNewNotebook = React.useCallback(() => {
    updateCreating(() => true);
    if (onNotesRef.current) stopLoading();
    else router.push("/", { scroll: false });
  }, [router, stopLoading, updateCreating]);

  const cancelNewNotebook = React.useCallback(() => {
    updateCreating(() => false);
    if (onNotesRef.current) resolveAddress(addressRef.current);
  }, [resolveAddress, updateCreating]);

  const createNotebook = React.useCallback(
    async (values: { name: string; color: NotebookColor }) => {
      const visit = visitRef.current;
      try {
        const created = await createNotebookRequest(values);
        updateNotebooks((previous) => [created, ...previous]);
        if (visitRef.current !== visit) return;
        stopLoading();
        updateSelectedNote(() => null);
        setOpenedNotebookId(created.id);
        updateCreating(() => false);
        router.push(notebookHref(created.id), { scroll: false });
      } catch (createError) {
        setError(createErrorMessage(createError, messages.notes.saveError));
      }
    },
    [router, stopLoading, updateCreating, updateNotebooks, updateSelectedNote],
  );

  const createNote = React.useCallback(
    async (notebookId: string, sourceId?: string) => {
      const visit = visitRef.current;
      updateCreating(() => false);
      let created: NoteDto;
      try {
        created = await createNoteRequest({ notebookId, ...(sourceId ? { sourceId } : {}) });
      } catch (createError) {
        setError(createErrorMessage(createError, messages.notes.saveError));
        return;
      }
      updateNotebooks((previous) =>
        previous.map((notebook) =>
          notebook.id === notebookId
            ? {
                ...changeNoteCount(notebook, 1),
                notes: [
                  {
                    id: created.id,
                    notebookId: created.notebookId,
                    title: created.title,
                    createdAt: created.createdAt,
                    updatedAt: created.updatedAt,
                  },
                  ...(notebook.notes ?? []),
                ],
              }
            : notebook,
        ),
      );
      if (visitRef.current !== visit) return;
      if (onNotesRef.current) {
        stopLoading();
        showNote(created);
      }
      router.push(noteHref(created.id), { scroll: false });
    },
    [router, showNote, stopLoading, updateCreating, updateNotebooks],
  );

  const loadMoreNotes = React.useCallback(
    async (notebookId: string) => {
      const lastListed = notebooksRef.current
        .find((notebook) => notebook.id === notebookId)
        ?.notes?.at(-1);
      if (!lastListed) return;
      try {
        const page = await fetchNotebookNotes(notebookId, lastListed.id);
        updateNotebooks((previous) =>
          previous.map((notebook) => {
            if (notebook.id !== notebookId) return notebook;
            const known = new Set((notebook.notes ?? []).map((note) => note.id));
            return {
              ...notebook,
              notes: [
                ...(notebook.notes ?? []),
                ...page.notes.filter((note) => !known.has(note.id)),
              ],
              hasMoreNotes: page.nextCursor !== null,
            };
          }),
        );
      } catch {
        setError(messages.notebooks.loadMoreNotesError);
      }
    },
    [notebooksRef, updateNotebooks],
  );

  const saveNote = React.useCallback(
    async (noteId: string, values: NoteChanges): Promise<boolean> => {
      if (deletedNoteIdsRef.current.has(noteId)) return true;
      try {
        const request = updateNote(noteId, values);
        noteSaves.set(
          noteId,
          Promise.allSettled([noteSaves.get(noteId), request]).then(() => undefined),
        );
        const updated = await request;
        updateSelectedNote((previous) => (previous?.id === updated.id ? updated : previous));
        updateNotebooks((previous) =>
          previous.map((notebook) =>
            notebook.id === updated.notebookId
              ? {
                  ...notebook,
                  notes: (notebook.notes ?? []).map((note) =>
                    note.id === updated.id
                      ? { ...note, title: updated.title, updatedAt: updated.updatedAt }
                      : note,
                  ),
                }
              : notebook,
          ),
        );
        return true;
      } catch {
        setError(messages.notes.saveError);
        return false;
      }
    },
    [updateNotebooks, updateSelectedNote],
  );

  const deleteNote = React.useCallback(
    async (notebookId: string, noteId: string) => {
      try {
        await deleteNoteRequest(noteId);
      } catch {
        setError(messages.notebooks.deleteNoteError);
        return;
      }
      deletedNoteIdsRef.current.add(noteId);
      const notes =
        notebooksRef.current.find((notebook) => notebook.id === notebookId)?.notes ?? [];
      const index = notes.findIndex((note) => note.id === noteId);
      const remaining = notes.filter((note) => note.id !== noteId);
      const loadingId = loadingNoteIdRef.current;
      const wasOpen =
        onNotesRef.current &&
        selectedNoteRef.current?.id === noteId &&
        (loadingId === null || loadingId === noteId);
      forgetNote(noteId);
      updateNotebooks((previous) =>
        previous.map((notebook) =>
          notebook.id === notebookId ? changeNoteCount(notebook, -1) : notebook,
        ),
      );
      if (!wasOpen || creatingRef.current) return;
      const next = remaining[Math.min(Math.max(index, 0), remaining.length - 1)];
      resolveAddress(
        next ? { kind: "note", noteId: next.id } : { kind: "notebook", notebookId },
      );
    },
    [creatingRef, forgetNote, notebooksRef, resolveAddress, selectedNoteRef, updateNotebooks],
  );

  const currentNotebookId =
    notebooks.find((notebook) => notebook.id === openedNotebookId)?.id ?? notebooks[0]?.id ?? null;

  return {
    status,
    user,
    notebooks,
    currentNotebookId,
    selectedNote,
    lastNoteId,
    loadingNote,
    noteFailed,
    creatingNotebook,
    error,
    noteScroll,
    reload: load,
    setError,
    openAddress,
    retryNote,
    leaveNotes,
    goToNote,
    goToNotebook,
    visitNotebook,
    startNewNotebook,
    cancelNewNotebook,
    createNotebook,
    createNote,
    loadMoreNotes,
    saveNote,
    deleteNote,
  };
}

export type Workspace = ReturnType<typeof useWorkspaceState>;

const WorkspaceContext = React.createContext<Workspace | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  return (
    <WorkspaceContext.Provider value={useWorkspaceState()}>{children}</WorkspaceContext.Provider>
  );
}

export function useWorkspace(): Workspace {
  const workspace = React.useContext(WorkspaceContext);
  if (!workspace) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return workspace;
}

export function useNotesScreen(): void {
  const router = useRouter();
  const address = readNoteAddress(useSearchParams());
  const href = addressHref(address);
  const addressRef = React.useRef(address);
  addressRef.current = address;
  const { leaveNotes, openAddress } = useWorkspace();

  React.useLayoutEffect(() => {
    openAddress(addressRef.current);
  }, [href, openAddress]);

  React.useLayoutEffect(() => leaveNotes, [leaveNotes]);

  React.useEffect(() => {
    let active = true;
    fetchCurrentUser()
      .catch(() => null)
      .then((user) => {
        if (active && !user) router.replace("/entrar");
      });
    return () => {
      active = false;
    };
  }, [router]);
}
```

Por que funciona assim:
- `leaveNotes` descarta o documento. Por isso, voltar sempre passa por `fetchNote`, depois dos salvamentos.
- `ownAddressRef` separa uma troca de endereço feita pelo app de uma escolha da pessoa.
- `visitRef` impede que uma criação atrasada tire a pessoa da tela atual.
- Enquanto o formulário de novo caderno está aberto, o endereço não abre outra nota.

- [ ] **Step 5: Confirmar que os testes do estado passam**

Rode de novo o comando do Step 3. Expected: PASS em todos. Se um teste falhar, corrija o código. Não diminua o que o teste verifica.

- [ ] **Step 6: Usar o estado em `app/page.tsx`**

1. Renomeie o `HomePage` atual para `HomeContent`, sem `export default`. No fim do arquivo, adicione:

```tsx
export default function HomePage() {
  return (
    <WorkspaceProvider>
      <React.Suspense fallback={<HomeSkeleton />}>
        <HomeContent />
      </React.Suspense>
    </WorkspaceProvider>
  );
}
```

2. Transforme o skeleton atual em `HomeSkeleton`. Em `HomeContent`, troque as linhas do estado e das ações, até antes do `return` principal, por:

```tsx
  const router = useRouter();
  const workspace = useWorkspace();
  const { user, notebooks, currentNotebookId, selectedNote, creatingNotebook } = workspace;
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
```

Mantenha o código atual de `layout`, `topbar`, `topbarSlot`, `toolbarSlot`, refs e foco da barra. Remova `noteSaves`, `noteRequestIdRef`, `deletedNoteIdsRef` e todas as funções de carregar, criar, salvar e apagar. Mantenha `handleLogout` e `handleLogoutAll`.

3. Antes do `return` principal, use:

```tsx
  if (workspace.status === "error") {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-6">
        <p role="alert" className="text-sm text-danger">
          {messages.notebooks.loadError}
        </p>
        <div>
          <Button type="button" onClick={() => void workspace.reload()}>
            {messages.notes.retry}
          </Button>
        </div>
      </main>
    );
  }
  if (workspace.status === "loading" || !user) return <HomeSkeleton />;

  const selectedNotebook =
    notebooks.find((notebook) => notebook.id === currentNotebookId) ?? null;
  const closeMenuAnd = (action: () => void) => {
    setMobileMenuOpen(false);
    action();
  };
```

4. Coloque `<NotesAddress />` como primeiro filho da `div` com `APP_SHELL_ID`. Assim, `useNotesScreen` só roda depois que os cadernos carregam:

```tsx
function NotesAddress() {
  useNotesScreen();
  return null;
}
```

5. Use estas props:

| Componente | Props |
| --- | --- |
| `NotebookSidebar` | `selectedNotebookId={currentNotebookId}`, `onSelectNotebook={(id) => closeMenuAnd(() => workspace.goToNotebook(id))}`, `onSelectNote={(_notebookId, noteId) => closeMenuAnd(() => workspace.goToNote(noteId))}`, `onStartNewNotebook={() => closeMenuAnd(workspace.startNewNotebook)}`, `onCreateNote={(id) => closeMenuAnd(() => void workspace.createNote(id))}`, `onLoadMoreNotes={workspace.loadMoreNotes}`, `onDeleteNote={workspace.deleteNote}` |
| `NoteWorkspace` | `loadingNote={workspace.loadingNote}`, `onCancelCreateNotebook={workspace.cancelNewNotebook}`, `onCreateNotebook={workspace.createNotebook}`, `onCreateNote={workspace.createNote}`, `onSaveNote={workspace.saveNote}` |
| `Toast` | `workspace.error` e `workspace.setError` no lugar de `errorToast` e `setErrorToast` |

6. Dentro de `main`, quando `workspace.noteFailed && !selectedNote && !creatingNotebook`, mostre este bloco no lugar do `AnimatePresence`:

```tsx
<div className="mx-auto flex w-full max-w-md flex-col items-start gap-4 py-16">
  <h1 className="font-serif text-2xl font-semibold text-ink">
    {selectedNotebook?.name ?? messages.appName}
  </h1>
  <p role="alert" className="text-sm text-danger">
    {messages.notes.openError}
  </p>
  <Button type="button" onClick={workspace.retryNote}>
    {messages.notes.retry}
  </Button>
</div>
```

- [ ] **Step 7: Adaptar `page.test.tsx` sem diminuir a proteção**

- Use `vi.mock("next/navigation", () => import("../test/navigation"));` no lugar da simulação atual e remova a constante `router`.
- Na simulação de `../lib/api`, mantenha as funções atuais e inclua o módulo original, para que `ApiError` continue disponível:

```ts
vi.mock("../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/api")>()),
  createNotebook: vi.fn(),
  createNote: vi.fn(),
  deleteNote: vi.fn(),
  fetchCurrentUser: vi.fn(),
  fetchNote: vi.fn(),
  fetchNotebookNotes: vi.fn(),
  fetchNotebooks: vi.fn(),
  logout: vi.fn(),
  logoutAll: vi.fn(),
  updateNote: vi.fn(),
}));
```

- Importe `navigation` de `../test/navigation`. Troque `window.history.replaceState(null, "", url)` por `navigation.reset(url)` e remova o `afterEach` que limpa o endereço. Chame `navigation.reset()` antes de `openPage()` no `beforeEach` e no teste de sair e voltar.
- Mantenha todos os casos atuais e o que eles verificam.

Run: `rtk bypass pnpm --filter @margem/web exec vitest run --reporter=dot src/app/page.test.tsx src/lib/use-workspace.test.tsx src/components/note-workspace.test.tsx`

Expected: PASS em todos.

- [ ] **Step 8: Rodar todas as checagens e salvar a versão**

Run: `rtk bypass pnpm exec turbo run test lint typecheck --force --output-logs=errors-only`. Expected: todas passam, sem cache. Depois, salve a versão com `snapshot.sh take`.

---

### Task 3: Layout compartilhado, barra e menu

**Files:**
- Create: `apps/web/src/components/shell-context.tsx`, `screen-title.tsx`, `app-shell.tsx` e `app-shell.test.tsx`
- Create: `apps/web/src/app/(app)/layout.tsx`
- Move: `apps/web/src/app/page.tsx` e `page.test.tsx` para `apps/web/src/app/(app)/`
- Modify: `apps/web/src/components/notebook-sidebar.tsx`, `notebook-sidebar.test.tsx`, `apps/web/src/app/globals.css`, `apps/web/src/messages/pt-br.ts`

**Interfaces:**
- Consumes: `WorkspaceProvider`, `useWorkspace`, `useNotesScreen`, `noteHref` e a navegação simulada.
- Produces: `type ScreenName = "notes" | "studio" | "review" | "assistant"`
- Produces: `useShell(): { layout; updateLayout; topbarSlot; toolbarSlot; registerHeading(element: HTMLElement): () => void }`
- Produces: `ScreenMain({ className?, children })`, `ScreenTitle({ windowName?, children })`, `ScreenHeading(props: React.ComponentProps<"h1">)` e `AppShell({ children })`
- Produces: `NotebookSidebar` ganha `screen: ScreenName`, `lastNoteId: string | null`, `onNavigate: (screen: ScreenName) => void` e `closeMobileRef: React.RefObject<HTMLButtonElement | null>`.

- [ ] **Step 1: Escrever os testes da barra**

Em `notebook-sidebar.test.tsx`, adicione `screen: "notes"`, `lastNoteId: null`, `onNavigate: vi.fn()` e `closeMobileRef: React.createRef<HTMLButtonElement>()` às props padrão. Adicione também:

```tsx
vi.mock("next/link", async () => ({ default: (await import("../test/navigation")).LinkStub }));

const notes = ["n1", "n2"].map((id) => ({
  id,
  notebookId: "nb",
  title: `Nota ${id}`,
  createdAt: "2026-11-30T00:00:00.000Z",
  updatedAt: "2026-11-30T00:00:00.000Z",
}));
const withNotes = { ...props, notebooks: [{ ...props.notebooks[0]!, notes }] };

describe("navigation", () => {
  it.each([
    ["review", "Revisão do dia"],
    ["studio", "Estúdio do caderno"],
    ["assistant", "Assistente de IA"],
  ] as const)("marks only the %s screen", (screenName, label) => {
    render(<NotebookSidebar {...withNotes} screen={screenName} lastNoteId="n1" />);
    const link = screen.getByRole("link", { name: new RegExp(label) });
    expect(link).toHaveAttribute("aria-current", "page");
    expect(document.querySelectorAll("[aria-current]")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /^Nota n1.*Você estava aqui/ })).toBeInTheDocument();
  });

  it("shows the notebook in a single Studio link", () => {
    render(<NotebookSidebar {...withNotes} screen="studio" />);
    const links = screen.getAllByRole("link", { name: /Estúdio/ });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent("System Design");
    expect(links[0]).toHaveAttribute("href", "/estudio/nb");
  });

  it("marks the open note and returns to it from the logo", () => {
    const onNavigate = vi.fn();
    render(
      <NotebookSidebar
        {...withNotes}
        selectedNoteId="n1"
        lastNoteId="n1"
        onNavigate={onNavigate}
      />,
    );
    expect(screen.getByRole("button", { name: "Nota n1" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByText("Você estava aqui")).not.toBeInTheDocument();
    const logo = screen.getByRole("link", { name: "Margem, abrir a última nota" });
    expect(logo).toHaveAttribute("href", "/?note=n1");
    expect(logo).toHaveAttribute("data-scroll", "false");
    fireEvent.click(logo);
    expect(onNavigate).toHaveBeenCalledWith("notes");
  });
});
```

No teste atual da transição no celular, com a barra fechada, espere `transition-[translate,visibility]`. Depois, renderize com `mobileOpen`, espere `transition-[translate]` e confirme que `transition-[translate,visibility]` não está presente.

- [ ] **Step 2: Escrever os testes do layout**

`app-shell.test.tsx`:

```tsx
import type { NotebookDto, NoteDto } from "@margem/shared";
import { ToastProvider } from "@margem/ui";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { navigation, usePathname } from "../test/navigation";

vi.mock("next/navigation", () => import("../test/navigation"));
vi.mock("next/link", async () => ({ default: (await import("../test/navigation")).LinkStub }));
vi.mock("../lib/use-header-height", () => ({ useHeaderHeight: vi.fn() }));
vi.mock("../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/api")>()),
  fetchCurrentUser: vi.fn(),
  fetchNote: vi.fn(),
  fetchNotebooks: vi.fn(),
}));

import { fetchCurrentUser, fetchNote, fetchNotebooks } from "../lib/api";
import { useNotesScreen, useWorkspace, WorkspaceProvider } from "../lib/use-workspace";
import { messages } from "../messages/pt-br";
import { AppShell } from "./app-shell";
import { ScreenHeading, ScreenMain, ScreenTitle } from "./screen-title";

const now = "2026-12-01T12:00:00.000Z";
const note: NoteDto = {
  id: "n1",
  notebookId: "nb",
  authorId: "u1",
  title: "Banco de dados",
  doc: {},
  materialOpenedAt: null,
  sourceId: null,
  createdAt: now,
  updatedAt: now,
};
const { doc: _doc, ...summary } = note;
const notebook: NotebookDto = {
  id: "nb",
  name: "System Design",
  color: "bic",
  createdAt: now,
  updatedAt: now,
  notes: [summary],
};

let desktop = true;
let listeners = new Set<() => void>();

function Notes() {
  useNotesScreen();
  const { selectedNote } = useWorkspace();
  return (
    <ScreenMain>
      {selectedNote ? <ScreenHeading>{selectedNote.title}</ScreenHeading> : null}
    </ScreenMain>
  );
}

function Screen() {
  const pathname = usePathname();
  if (pathname === "/") return <Notes />;
  const title = pathname === "/revisar" ? "Revisão do dia" : "Assistente de IA";
  return (
    <ScreenMain key={pathname}>
      <ScreenTitle windowName={title}>{title}</ScreenTitle>
      <ScreenHeading>{title}</ScreenHeading>
    </ScreenMain>
  );
}

async function open(href = "/revisar") {
  navigation.reset(href);
  render(
    <ToastProvider>
      <WorkspaceProvider>
        <AppShell>
          <Screen />
        </AppShell>
      </WorkspaceProvider>
    </ToastProvider>,
  );
  await screen.findByRole("complementary", { hidden: true });
  await act(async () => undefined);
}

const aside = () => document.getElementById("notebook-sidebar")!;
const menuButton = () => screen.getByRole("button", { name: "Abrir menu de cadernos" });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  desktop = true;
  listeners = new Set();
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query.includes("min-width") && desktop;
    },
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }));
  vi.mocked(fetchCurrentUser).mockResolvedValue({
    id: "u1",
    email: "teste@margem.local",
    name: null,
    avatarUrl: null,
  });
  vi.mocked(fetchNotebooks).mockResolvedValue([notebook]);
  vi.mocked(fetchNote).mockResolvedValue(note);
});

describe("AppShell", () => {
  it("keeps the same sidebar, search and preference between screens", async () => {
    await open();
    const first = aside();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ACID" } });
    fireEvent.click(screen.getByRole("link", { name: "Assistente de IA" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Assistente de IA");
    expect(aside()).toBe(first);
    expect(screen.getByRole("searchbox")).toHaveValue("ACID");
    expect(first).not.toHaveClass("md:starting:w-0");
    expect(fetchNotebooks).toHaveBeenCalledOnce();
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(document.title).toBe("Assistente de IA — Margem");

    fireEvent.click(screen.getByRole("button", { name: "Fechar barra lateral" }));
    act(() => navigation.go("/revisar"));
    expect(aside()).toHaveAttribute("inert");
    expect(screen.getByRole("button", { name: "Cadernos" })).toBeInTheDocument();
  });

  it("moves focus to the new screen, the note or the current heading", async () => {
    await open();
    fireEvent.click(screen.getByRole("link", { name: "Assistente de IA" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Banco de dados" }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: "Banco de dados" })).toHaveFocus(),
    );
    const item = screen.getByRole("button", { name: "Banco de dados" });
    item.focus();
    fireEvent.click(item);
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveFocus());
  });

  it("returns focus to the menu button when the mobile menu is dismissed", async () => {
    desktop = false;
    await open();
    for (const close of [
      () => fireEvent.click(screen.getByRole("button", { name: "Fechar menu" })),
      () => fireEvent.click(screen.getByTestId("menu-backdrop")),
      () => fireEvent.keyDown(aside(), { key: "Escape" }),
    ]) {
      const button = menuButton();
      fireEvent.click(button);
      expect(screen.getByRole("button", { name: "Fechar menu" })).toHaveFocus();
      expect(document.getElementById("app-content")).toHaveAttribute("inert");
      close();
      expect(document.getElementById("app-content")).not.toHaveAttribute("inert");
      await waitFor(() => expect(button).toHaveFocus());
    }
  });

  it("keeps the menu open when an item inside it already handled Escape", async () => {
    desktop = false;
    await open();
    fireEvent.click(menuButton());
    const search = screen.getByRole("searchbox");
    search.addEventListener("keydown", (event) => event.preventDefault());
    fireEvent.keyDown(search, { key: "Escape" });
    expect(aside()).not.toHaveAttribute("inert");
  });

  it("closes the menu after a choice and when the window becomes wide", async () => {
    desktop = false;
    await open();
    fireEvent.click(menuButton());
    fireEvent.click(screen.getByRole("link", { name: "Assistente de IA" }));
    expect(aside()).toHaveAttribute("inert");
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();

    fireEvent.click(menuButton());
    desktop = true;
    act(() => listeners.forEach((listener) => listener()));
    desktop = false;
    act(() => listeners.forEach((listener) => listener()));
    expect(aside()).toHaveAttribute("inert");
  });

  it("shows a retry without the screen when notebooks fail to load", async () => {
    vi.mocked(fetchNotebooks).mockRejectedValueOnce(new Error("offline"));
    navigation.reset("/revisar");
    render(
      <ToastProvider>
        <WorkspaceProvider>
          <AppShell>
            <Screen />
          </AppShell>
        </WorkspaceProvider>
      </ToastProvider>,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(messages.notebooks.loadError);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Revisão do dia" }),
    ).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Confirmar a falha**

Run: `rtk bypass pnpm --filter @margem/web exec vitest run --reporter=dot src/components/notebook-sidebar.test.tsx src/components/app-shell.test.tsx`

Expected: FAIL. Os componentes do layout não existem, e a barra ainda não indica a tela nem a última nota.

- [ ] **Step 4: Criar o contexto e as partes da tela**

`shell-context.tsx`:

```tsx
"use client";

import { DEFAULT_EDITOR_LAYOUT, type EditorLayout } from "@margem/shared";
import * as React from "react";
import type { EditorLayoutPatch } from "../lib/use-editor-layout";

export type ScreenName = "notes" | "studio" | "review" | "assistant";

export interface Shell {
  layout: EditorLayout;
  updateLayout: (patch: EditorLayoutPatch) => void;
  topbarSlot: HTMLElement | null;
  toolbarSlot: HTMLElement | null;
  registerHeading: (element: HTMLElement) => () => void;
}

export const ShellContext = React.createContext<Shell>({
  layout: DEFAULT_EDITOR_LAYOUT,
  updateLayout: () => undefined,
  topbarSlot: null,
  toolbarSlot: null,
  registerHeading: () => () => undefined,
});

export function useShell(): Shell {
  return React.useContext(ShellContext);
}

export function screenFromPath(pathname: string): ScreenName {
  if (pathname.startsWith("/estudio/")) return "studio";
  if (pathname === "/revisar") return "review";
  if (pathname === "/configuracoes/ia") return "assistant";
  return "notes";
}
```

`screen-title.tsx`:

```tsx
"use client";

import { cn } from "@margem/config/cn";
import * as React from "react";
import { createPortal } from "react-dom";
import { windowTitle } from "../lib/window-title";
import { useShell } from "./shell-context";

export function ScreenMain({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  React.useLayoutEffect(() => window.scrollTo(0, 0), []);
  return (
    <main className={cn("screen-enter min-w-0 flex-1 px-4 py-8 md:px-6", className)}>
      {children}
    </main>
  );
}

export function ScreenTitle({
  windowName,
  children,
}: {
  windowName?: string;
  children: React.ReactNode;
}) {
  const { topbarSlot } = useShell();
  React.useEffect(() => {
    if (!windowName) return;
    document.title = windowTitle(windowName);
    return () => {
      document.title = windowTitle(null);
    };
  }, [windowName]);
  return topbarSlot
    ? createPortal(
        <p className="truncate text-sm font-medium text-ink">{children}</p>,
        topbarSlot,
      )
    : null;
}

export function ScreenHeading({ className, ...props }: React.ComponentProps<"h1">) {
  const { registerHeading } = useShell();
  const ref = React.useRef<HTMLHeadingElement>(null);
  React.useLayoutEffect(
    () => (ref.current ? registerHeading(ref.current) : undefined),
    [registerHeading],
  );
  return (
    <h1
      {...props}
      ref={ref}
      tabIndex={-1}
      className={cn("font-serif font-semibold text-ink focus:outline-none", className)}
    />
  );
}
```

Em `globals.css`:

```css
.screen-enter {
  animation: screen-enter var(--dur-slow) var(--ease-out);
}

@keyframes screen-enter {
  from {
    opacity: 0;
    translate: 0 8px;
  }
}
```

- [ ] **Step 5: Adaptar `NotebookSidebar`**

1. Adicione as quatro props novas e envolva o `<aside>` com:

```tsx
<FocusScope
  asChild
  loop={menuOpen}
  trapped={menuOpen}
  onMountAutoFocus={(event) => event.preventDefault()}
  onUnmountAutoFocus={(event) => event.preventDefault()}
>
```

Use `const menuOpen = !isDesktop && mobileOpen;`. Importe `FocusScope` de `@margem/ui`, `noteHref` de `../lib/note-address` e `ScreenName` de `./shell-context`. Passe `closeMobileRef` como `ref` do botão X. No `<aside>`, adicione:

```tsx
onKeyDown={(event) => {
  if (!menuOpen || event.key !== "Escape" || event.defaultPrevented) return;
  event.preventDefault();
  onCloseMobile?.();
}}
```

2. Tire `transition-[translate,visibility]` da classe base e use uma transição para cada estado:

```tsx
mobileOpen
  ? "translate-x-0 transition-[translate]"
  : "invisible -translate-x-full transition-[translate,visibility]",
```

Assim, o menu já está visível quando recebe o foco. Ao fechar, ele continua visível até o fim da animação, mas recebe `inert` na hora. As classes `md:transition-*` continuam valendo no computador.

3. Troque `<Wordmark />` por:

```tsx
<Link
  href={lastNoteId ? noteHref(lastNoteId) : "/"}
  scroll={false}
  onNavigate={() => onNavigate("notes")}
  aria-label={messages.layout.homeLink}
  className="inline-flex min-h-11 shrink-0 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic"
>
  <Wordmark />
</Link>
```

Em `messages.layout`, mude `homeLink` para `"Margem, abrir a última nota"`. `back-home.tsx` usa o mesmo texto até ser removido na Task 5. Por isso, troque também o nome esperado do logo em `back-home.test.tsx`.

4. Troque os três links por este componente, definido no mesmo arquivo. Use os ícones atuais `Clock`, `LibraryBig` e `Sparkles`:

```tsx
interface ScreenLinkProps {
  href: string;
  current: boolean;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  detail?: string;
  onNavigate: () => void;
  children: React.ReactNode;
}

function ScreenLink({
  href,
  current,
  icon: Icon,
  detail,
  onNavigate,
  children,
}: ScreenLinkProps) {
  return (
    <Link
      href={href}
      scroll={false}
      onNavigate={onNavigate}
      aria-current={current ? "page" : undefined}
      className={cn(
        "flex min-h-11 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors duration-fast ease-margem-out hover:bg-hover hover:text-ink md:min-h-9 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic",
        current ? "bg-selected text-ink" : "text-ink-muted",
      )}
    >
      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} />
      <span className="min-w-0">
        <span className="block">{children}</span>
        {detail ? (
          <span className="block truncate text-xs font-normal text-ink-muted" title={detail}>
            {detail}
          </span>
        ) : null}
      </span>
    </Link>
  );
}
```

```tsx
<div className="flex flex-col gap-1">
  <ScreenLink
    href="/revisar"
    current={screen === "review"}
    icon={Clock}
    onNavigate={() => onNavigate("review")}
  >
    {messages.review.navLink}
  </ScreenLink>
  {currentNotebook ? (
    <ScreenLink
      href={`/estudio/${encodeURIComponent(currentNotebook.id)}`}
      current={screen === "studio"}
      icon={LibraryBig}
      detail={currentNotebook.name}
      onNavigate={() => onNavigate("studio")}
    >
      {messages.studio.navLink}
    </ScreenLink>
  ) : null}
  <ScreenLink
    href="/configuracoes/ia"
    current={screen === "assistant"}
    icon={Sparkles}
    onNavigate={() => onNavigate("assistant")}
  >
    {messages.ai.navLink}
  </ScreenLink>
</div>
```

Use `const currentNotebook = notebooks.find((item) => item.id === selectedNotebookId);`.

5. O caderno só fica destacado se `screen === "notes"` e a condição atual for verdadeira. Use a mesma regra na classe de hover. No item da nota, adicione `aria-current={note.id === selectedNoteId ? "page" : undefined}` e troque o conteúdo do título por:

```tsx
<span className="min-w-0">
  <span className="block truncate">
    {note.title.trim() || messages.notebooks.untitledNote}
  </span>
  {note.id === lastNoteId && note.id !== selectedNoteId ? (
    <span className="block text-xs font-normal text-ink-muted">
      {" "}
      {messages.notebooks.lastNote}
    </span>
  ) : null}
</span>
```

- [ ] **Step 6: Criar `AppShell`**

`app-shell.tsx`:

```tsx
"use client";

import { Button, Skeleton, Toast, ToastClose, ToastTitle } from "@margem/ui";
import { Menu } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";
import { logout, logoutAll } from "../lib/api";
import { useEditorLayout } from "../lib/use-editor-layout";
import { useHeaderHeight } from "../lib/use-header-height";
import { useMediaQuery } from "../lib/use-media-query";
import { useWorkspace } from "../lib/use-workspace";
import { messages } from "../messages/pt-br";
import { APP_SHELL_ID } from "./editor/material-panel";
import { NotebookSidebar, SIDEBAR_ID } from "./notebook-sidebar";
import { OpenSidebarButton } from "./open-sidebar-button";
import { screenFromPath, ShellContext, type ScreenName } from "./shell-context";

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const screen = screenFromPath(usePathname());
  const workspace = useWorkspace();
  const { layout, updateLayout } = useEditorLayout();
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const [menuRequested, setMenuRequested] = React.useState(false);
  const menuOpen = menuRequested && !isDesktop;
  const [topbar, setTopbar] = React.useState<HTMLElement | null>(null);
  const [topbarSlot, setTopbarSlot] = React.useState<HTMLElement | null>(null);
  const [toolbarSlot, setToolbarSlot] = React.useState<HTMLElement | null>(null);
  const collapseRef = React.useRef<HTMLButtonElement>(null);
  const openRef = React.useRef<HTMLButtonElement>(null);
  const menuButtonRef = React.useRef<HTMLButtonElement>(null);
  const closeMobileRef = React.useRef<HTMLButtonElement>(null);
  const sidebarWasOpenRef = React.useRef(layout.sidebarOpen);
  const headingRef = React.useRef<HTMLElement | null>(null);
  const focusNextHeadingRef = React.useRef(false);
  useHeaderHeight(topbar, toolbarSlot);

  React.useEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    return () => {
      window.history.scrollRestoration = previous;
    };
  }, []);

  React.useEffect(() => {
    if (sidebarWasOpenRef.current === layout.sidebarOpen) return;
    sidebarWasOpenRef.current = layout.sidebarOpen;
    (layout.sidebarOpen ? collapseRef : openRef).current?.focus();
  }, [layout.sidebarOpen]);

  React.useEffect(() => {
    if (isDesktop) setMenuRequested(false);
  }, [isDesktop]);

  React.useEffect(() => {
    if (menuOpen) closeMobileRef.current?.focus({ preventScroll: true });
  }, [menuOpen]);

  React.useEffect(() => {
    if (workspace.error) focusNextHeadingRef.current = false;
  }, [workspace.error]);

  const registerHeading = React.useCallback((element: HTMLElement) => {
    headingRef.current = element;
    if (focusNextHeadingRef.current) {
      focusNextHeadingRef.current = false;
      element.focus({ preventScroll: true });
    }
    return () => {
      if (headingRef.current === element) headingRef.current = null;
    };
  }, []);

  const shell = React.useMemo(
    () => ({ layout, updateLayout, topbarSlot, toolbarSlot, registerHeading }),
    [layout, registerHeading, toolbarSlot, topbarSlot, updateLayout],
  );

  if (workspace.status === "error") {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-6">
        <h1 className="font-serif text-2xl font-semibold text-ink">{messages.appName}</h1>
        <p role="alert" className="text-sm text-danger">
          {messages.notebooks.loadError}
        </p>
        <div>
          <Button type="button" onClick={() => void workspace.reload()}>
            {messages.notes.retry}
          </Button>
        </div>
      </main>
    );
  }

  if (workspace.status === "loading" || !workspace.user) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-6">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-64" />
      </main>
    );
  }

  const selectedNoteId = workspace.selectedNote?.id ?? null;

  function dismissMenu() {
    setMenuRequested(false);
    requestAnimationFrame(() => menuButtonRef.current?.focus({ preventScroll: true }));
  }

  function moveTo(samePlace: boolean) {
    setMenuRequested(false);
    focusNextHeadingRef.current = !samePlace;
    if (samePlace) {
      requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true }));
    }
  }

  function handleNavigate(target: ScreenName) {
    if (target !== "notes") {
      moveTo(screen === target);
      return;
    }
    const samePlace =
      screen === "notes" &&
      !workspace.creatingNotebook &&
      selectedNoteId !== null &&
      selectedNoteId === workspace.lastNoteId;
    moveTo(samePlace);
    if (screen === "notes" && workspace.creatingNotebook) workspace.cancelNewNotebook();
  }

  async function handleLogout(all: boolean) {
    await (all ? logoutAll() : logout());
    router.replace("/entrar");
  }

  return (
    <ShellContext.Provider value={shell}>
      <div id={APP_SHELL_ID} className="flex min-h-screen bg-ground">
        <NotebookSidebar
          user={workspace.user}
          notebooks={workspace.notebooks}
          screen={screen}
          selectedNotebookId={workspace.currentNotebookId}
          selectedNoteId={selectedNoteId}
          lastNoteId={workspace.lastNoteId}
          desktopOpen={layout.sidebarOpen}
          collapseRef={collapseRef}
          closeMobileRef={closeMobileRef}
          onCollapse={() => updateLayout({ sidebarOpen: false })}
          onNavigate={handleNavigate}
          onSelectNotebook={(notebookId) => {
            moveTo(false);
            workspace.goToNotebook(notebookId);
          }}
          onSelectNote={(_notebookId, noteId) => {
            moveTo(
              screen === "notes" && selectedNoteId === noteId && !workspace.creatingNotebook,
            );
            workspace.goToNote(noteId);
          }}
          onStartNewNotebook={() => {
            moveTo(workspace.creatingNotebook);
            workspace.startNewNotebook();
          }}
          onCreateNote={(notebookId) => {
            moveTo(false);
            void workspace.createNote(notebookId);
          }}
          onLoadMoreNotes={workspace.loadMoreNotes}
          onDeleteNote={workspace.deleteNote}
          onLogout={() => void handleLogout(false)}
          onLogoutAll={() => void handleLogout(true)}
          mobileOpen={menuOpen}
          onCloseMobile={dismissMenu}
        />
        {menuOpen ? (
          <div
            data-testid="menu-backdrop"
            aria-hidden="true"
            onClick={dismissMenu}
            className="fixed inset-0 z-25 bg-ink/35 md:hidden"
          />
        ) : null}

        <div id="app-content" inert={menuOpen} className="flex min-w-0 flex-1 flex-col">
          <header
            ref={setTopbar}
            className="sticky top-0 z-20 flex min-h-15 flex-wrap items-center gap-2 border-b border-line bg-paper px-4 py-2"
          >
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMenuRequested(true)}
              aria-label={messages.notebooks.openMenu}
              aria-expanded={menuOpen}
              aria-controls={SIDEBAR_ID}
              className="inline-flex h-11 w-11 items-center justify-center rounded-md text-ink hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic md:hidden"
            >
              <Menu className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
            </button>
            <AnimatePresence initial={false}>
              {!layout.sidebarOpen ? (
                <OpenSidebarButton
                  key="open-sidebar"
                  ref={openRef}
                  onClick={() => updateLayout({ sidebarOpen: true })}
                />
              ) : null}
            </AnimatePresence>
            <div ref={setTopbarSlot} className="min-w-0 flex-1" />
          </header>
          <div
            ref={setToolbarSlot}
            className="md:sticky md:top-(--editor-topbar-height) md:z-10"
          />
          {children}
        </div>

        <Toast
          open={Boolean(workspace.error)}
          onOpenChange={(open) => {
            if (!open) workspace.setError(null);
          }}
          variant="danger"
        >
          <ToastTitle>{workspace.error}</ToastTitle>
          <ToastClose />
        </Toast>
      </div>
    </ShellContext.Provider>
  );
}
```

`closeMobileRef` e `menuButtonRef` usam o foco do DOM. Por isso, o menu recebe foco antes de a animação terminar.

- [ ] **Step 7: Mover a tela `/` para o layout compartilhado**

Run, em comandos separados:

```bash
mkdir -p "apps/web/src/app/(app)"
```

```bash
mv apps/web/src/app/page.tsx "apps/web/src/app/(app)/page.tsx"
```

```bash
mv apps/web/src/app/page.test.tsx "apps/web/src/app/(app)/page.test.tsx"
```

`app/(app)/layout.tsx`:

```tsx
import type * as React from "react";
import { AppShell } from "../../components/app-shell";
import { WorkspaceProvider } from "../../lib/use-workspace";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <WorkspaceProvider>
      <AppShell>{children}</AppShell>
    </WorkspaceProvider>
  );
}
```

Troque o conteúdo de `app/(app)/page.tsx` por:

```tsx
"use client";

import { MOTION_DURATIONS, MOTION_EASINGS } from "@margem/config/motion";
import { Button, Skeleton } from "@margem/ui";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import * as React from "react";
import { NoteWorkspace } from "../../components/note-workspace";
import { ScreenHeading, ScreenMain, ScreenTitle } from "../../components/screen-title";
import { useShell } from "../../components/shell-context";
import { useNotesScreen, useWorkspace } from "../../lib/use-workspace";
import { messages } from "../../messages/pt-br";

const EASE = [...MOTION_EASINGS.out] as [number, number, number, number];

function NotesScreen() {
  useNotesScreen();
  const workspace = useWorkspace();
  const { notebooks, currentNotebookId, selectedNote, creatingNotebook } = workspace;
  const { layout, updateLayout, topbarSlot, toolbarSlot } = useShell();
  const reduceMotion = useReducedMotion();
  const selectedNotebook =
    notebooks.find((notebook) => notebook.id === currentNotebookId) ?? null;
  const notebookName = selectedNotebook?.name ?? messages.appName;

  return (
    <ScreenMain className="px-6">
      {!selectedNote || creatingNotebook ? (
        <ScreenTitle>
          {creatingNotebook ? messages.notebooks.newNotebook : notebookName}
        </ScreenTitle>
      ) : null}
      {workspace.noteFailed && !selectedNote && !creatingNotebook ? (
        <div className="mx-auto flex w-full max-w-md flex-col items-start gap-4 py-16">
          <ScreenHeading className="text-2xl">{notebookName}</ScreenHeading>
          <p role="alert" className="text-sm text-danger">
            {messages.notes.openError}
          </p>
          <Button type="button" onClick={workspace.retryNote}>
            {messages.notes.retry}
          </Button>
        </div>
      ) : (
        <AnimatePresence mode="wait" initial={false}>
          <m.div
            key={
              selectedNote?.id ??
              (creatingNotebook ? "new-notebook" : (currentNotebookId ?? "empty"))
            }
            initial={{ opacity: 0, y: 8 }}
            animate={{
              opacity: 1,
              y: 0,
              transition: { duration: reduceMotion ? 0 : MOTION_DURATIONS.slow, ease: EASE },
            }}
            exit={{
              opacity: 0,
              y: -4,
              transition: { duration: reduceMotion ? 0 : MOTION_DURATIONS.fast, ease: EASE },
            }}
          >
            <NoteWorkspace
              key={selectedNote?.id ?? currentNotebookId ?? "empty"}
              notebooks={notebooks}
              selectedNotebook={selectedNotebook}
              selectedNote={selectedNote}
              loadingNote={workspace.loadingNote}
              creatingNotebook={creatingNotebook}
              onCancelCreateNotebook={workspace.cancelNewNotebook}
              onCreateNotebook={workspace.createNotebook}
              onCreateNote={workspace.createNote}
              onSaveNote={workspace.saveNote}
              layout={layout}
              onLayoutChange={updateLayout}
              topbarSlot={topbarSlot}
              toolbarSlot={toolbarSlot}
            />
          </m.div>
        </AnimatePresence>
      )}
    </ScreenMain>
  );
}

export default function NotesPage() {
  return (
    <React.Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-note flex-col gap-4 px-6 py-12">
          <h1 className="sr-only">{messages.notes.loading}</h1>
          <Skeleton className="h-9 w-2/3" />
          <Skeleton className="h-5 w-full" />
        </main>
      }
    >
      <NotesScreen />
    </React.Suspense>
  );
}
```

Em `page.test.tsx`:
- adicione um `../` aos imports e às simulações;
- importe `AppLayout` de `./layout` e renderize `<AppLayout><HomePage /></AppLayout>` dentro de `ToastProvider`;
- simule `matchMedia` e `window.scrollTo`, como no teste de `AppShell`;
- mantenha todos os casos e o que eles verificam.

- [ ] **Step 8: Confirmar e salvar**

Run: `rtk bypass pnpm --filter @margem/web exec vitest run --reporter=dot src/components/notebook-sidebar.test.tsx src/components/app-shell.test.tsx src/lib/use-workspace.test.tsx src/components/note-workspace.test.tsx src/components/back-home.test.tsx src/app`

Expected: PASS. Depois, rode todas as checagens com o comando da Task 2, Step 8. Expected: PASS. Salve a versão com `snapshot.sh take`. Os testes de salvamento precisam passar antes da Task 4.

---

### Task 4: Nota com `h1` e volta ao mesmo ponto

**Files:**
- Modify: `apps/web/src/components/note-workspace.tsx`, `apps/web/src/components/note-workspace.test.tsx`, `apps/web/src/app/(app)/page.tsx`

**Interfaces:**
- Consumes: `NoteScroll`, `useNoteScroll`, `ScreenHeading` e `workspace.noteScroll`.
- Produces: `NoteWorkspace` ganha a prop obrigatória `noteScroll: NoteScroll`.

- [ ] **Step 1: Escrever os testes**

Em `note-workspace.test.tsx`, crie `const noteScroll = createNoteScroll();` no começo do arquivo e passe essa constante em todas as renderizações de `NoteWorkspace`. No `beforeEach`, chame `noteScroll.forget("n1")` e simule `window.scrollTo`. Adicione:

```tsx
it("has one heading with the current note title", async () => {
  await renderReady({});
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  fireEvent.change(screen.getByLabelText(messages.notes.titlePlaceholder), {
    target: { value: "Transações" },
  });
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Transações");
});

it("restores the saved position once, after the editor is ready", async () => {
  noteScroll.save("n1", 420);
  await renderReady({});
  expect(window.scrollTo).not.toHaveBeenCalledWith(0, 420);
  act(() => {
    (editorProps.current.onReady as (api: unknown) => void)({
      editor: { on: () => undefined, off: () => undefined, isActive: () => false },
      getAnchorTop: () => null,
      applyCloze: () => false,
    });
  });
  await waitFor(() => expect(window.scrollTo).toHaveBeenCalledWith(0, 420));
  expect(
    vi.mocked(window.scrollTo).mock.calls.filter((call) => (call[1] as unknown) === 420),
  ).toHaveLength(1);
});
```

Se o `EditorToolbar` não aceitar esse editor simulado, adicione `vi.mock("./editor/editor-toolbar", () => ({ EditorToolbar: () => null }))`. Os testes próprios da barra de formatação continuam iguais.

- [ ] **Step 2: Confirmar a falha**

Run: `rtk bypass pnpm --filter @margem/web exec vitest run --reporter=dot src/components/note-workspace.test.tsx`

Expected: os dois testes novos falham, porque a nota ainda não tem `h1` nem restaura a rolagem. Os outros continuam passando.

- [ ] **Step 3: Implementar**

Em `NoteWorkspace`, adicione a prop e os imports. Logo depois de criar `editorApi`, chame:

```tsx
  useNoteScroll(selectedNoteId, editorApi !== null, noteScroll);
```

Essa chamada precisa ficar **antes** do `useLayoutEffect` que chama `flushPending` na limpeza. Assim, a posição é guardada antes de o salvamento começar. A ordem entre os dois não muda o texto.

Troque os `h1` de "novo caderno" e do caderno vazio por `ScreenHeading`, com `className="text-2xl"`. No skeleton, use um `h1` comum, para ele não receber o foco que deve ir para a nota:

```tsx
<h1 className="sr-only">{messages.notes.loading}</h1>
```

Antes do campo do título, dentro de `NoteSheet`, adicione:

```tsx
<ScreenHeading className="sr-only">
  {title.trim() || messages.notebooks.untitledNote}
</ScreenHeading>
```

O campo continua editável. Em `app/(app)/page.tsx`, passe `noteScroll={workspace.noteScroll}`.

- [ ] **Step 4: Confirmar e salvar**

Rode o comando do Step 2, os testes de `src/app` e todas as checagens. Expected: PASS. Salve a versão com `snapshot.sh take`.

---

### Task 5: Estúdio, Revisão e Assistente

**Files:**
- Move: as três telas para `apps/web/src/app/(app)/`, como mostra a tabela de arquivos
- Create: `apps/web/src/app/(app)/screens.test.tsx`
- Modify: `apps/web/src/components/studio/studio-overview.tsx`, `read-mode.tsx`, `session-mode.tsx`, `session-setup.tsx`, `apps/web/src/messages/pt-br.ts`
- Delete: `apps/web/src/components/back-home.tsx`, `apps/web/src/components/back-home.test.tsx`

**Interfaces:**
- Consumes: `ScreenMain`, `ScreenTitle`, `ScreenHeading`, `useWorkspace().visitNotebook` e a navegação simulada.
- Produces: as quatro telas usam o layout compartilhado.

- [ ] **Step 1: Mover os arquivos**

Use um comando por vez:

```bash
mkdir -p "apps/web/src/app/(app)/configuracoes/ia"
```

```bash
mv apps/web/src/app/estudio "apps/web/src/app/(app)/estudio"
```

```bash
mv apps/web/src/app/revisar "apps/web/src/app/(app)/revisar"
```

```bash
mv apps/web/src/app/configuracoes/ia/page.tsx "apps/web/src/app/(app)/configuracoes/ia/page.tsx"
```

Adicione um `../` aos imports relativos. Não mova `apps/web/src/app/configuracoes/ia/openrouter`. Rode `pnpm --filter @margem/web typecheck`. Expected: PASS, ainda com os topos antigos.

- [ ] **Step 2: Escrever os testes das telas**

`app/(app)/screens.test.tsx`:

```tsx
import type { NotebookDto } from "@margem/shared";
import { ToastProvider } from "@margem/ui";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { navigation } from "../../test/navigation";

vi.mock("next/navigation", () => import("../../test/navigation"));
vi.mock("next/link", async () => ({ default: (await import("../../test/navigation")).LinkStub }));
vi.mock("../../lib/use-header-height", () => ({ useHeaderHeight: vi.fn() }));
vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
  fetchAiSettings: vi.fn(),
  fetchCurrentUser: vi.fn(),
  fetchDueReviews: vi.fn(),
  fetchNotebooks: vi.fn(),
  fetchStudioOverview: vi.fn(),
}));

import {
  ApiError,
  fetchAiSettings,
  fetchCurrentUser,
  fetchDueReviews,
  fetchNotebooks,
  fetchStudioOverview,
} from "../../lib/api";
import { ThemeProvider } from "../../components/theme-toggle";
import AssistantPage from "./configuracoes/ia/page";
import StudioPage from "./estudio/[notebookId]/page";
import AppLayout from "./layout";
import ReviewPage from "./revisar/page";

const now = "2026-12-01T12:00:00.000Z";
const notebooks: NotebookDto[] = ["nb1", "nb2"].map((id) => ({
  id,
  name: id === "nb1" ? "System Design" : "Biologia Molecular",
  color: "bic",
  createdAt: now,
  updatedAt: now,
  notes: [],
}));

async function open(href: string, page: React.ReactNode) {
  navigation.reset(href);
  render(
    <ThemeProvider>
      <ToastProvider>
        <AppLayout>{page}</AppLayout>
      </ToastProvider>
    </ThemeProvider>,
  );
  await screen.findByRole("heading", { level: 1 });
  await act(async () => undefined);
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("min-width"),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.mocked(fetchCurrentUser).mockResolvedValue({
    id: "u1",
    email: "teste@margem.local",
    name: null,
    avatarUrl: null,
  });
  vi.mocked(fetchNotebooks).mockResolvedValue(notebooks);
  vi.mocked(fetchDueReviews).mockResolvedValue([]);
  vi.mocked(fetchAiSettings).mockRejectedValue(new Error("not mocked"));
  vi.mocked(fetchStudioOverview).mockResolvedValue({
    notebook: { id: "nb2", name: "Biologia Molecular" },
    sources: [],
  });
});

describe("screens with the shared sidebar", () => {
  it.each([
    ["/estudio/nb2", <StudioPage key="studio" />, "Material do caderno", /Estúdio do caderno/],
    ["/revisar", <ReviewPage key="review" />, "Revisão do dia", "Revisão do dia"],
    ["/configuracoes/ia", <AssistantPage key="ai" />, "Assistente de IA", "Assistente de IA"],
  ])("shows one main, one heading and the current link on %s", async (href, page, title, link) => {
    await open(href, page);
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(title);
    expect(screen.getByRole("link", { name: link })).toHaveAttribute("aria-current", "page");
    expect(screen.getAllByRole("link", { name: /^Margem/ })).toHaveLength(1);
    expect(screen.queryByText("Voltar", { exact: true })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Mudar para tema/ })).toHaveLength(1);
  });

  it("uses the Studio notebook in the sidebar and keeps its keyboard tabs", async () => {
    await open("/estudio/nb2", <StudioPage />);
    expect(screen.getByRole("link", { name: /Estúdio do caderno/ })).toHaveTextContent(
      "Biologia Molecular",
    );
    const overview = screen.getByRole("tab", { name: "Visão geral" });
    overview.focus();
    fireEvent.keyDown(overview, { key: "ArrowRight" });
    expect(await screen.findByRole("tab", { name: "Ler e praticar" })).toHaveFocus();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("keeps the sidebar when the Studio notebook does not exist", async () => {
    vi.mocked(fetchStudioOverview).mockRejectedValue(new ApiError("missing", 404));
    await open("/estudio/missing", <StudioPage />);
    expect(await screen.findByRole("link", { name: "Voltar aos cadernos" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("link", { name: /Estúdio do caderno/ })).toHaveTextContent(
      "System Design",
    );
  });

  it("offers only another try when the Studio fails to load", async () => {
    vi.mocked(fetchStudioOverview).mockRejectedValueOnce(new Error("offline"));
    await open("/estudio/nb2", <StudioPage />);
    expect(screen.queryByRole("link", { name: "Voltar aos cadernos" })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("tab", { name: "Visão geral" })).toBeInTheDocument();
  });

  it("returns from an empty review to the notes", async () => {
    await open("/revisar", <ReviewPage />);
    fireEvent.click(screen.getByRole("button", { name: "Voltar aos cadernos" }));
    expect(navigation.href()).toBe("/");
  });
});
```

- [ ] **Step 3: Confirmar a falha**

Run: `rtk bypass pnpm --filter @margem/web exec vitest run --reporter=dot "src/app/(app)/screens.test.tsx"`

Expected: FAIL, por causa dos dois logos, do "Voltar", dos títulos extras e do caderno errado no Estúdio.

- [ ] **Step 4: Adaptar a Revisão e o Assistente**

Nas duas telas, remova o `header`, `BackLink`, `HomeLogo`, `ThemeToggle` e seus imports. Mantenha `fetchCurrentUser`, o tratamento da sessão e o carregamento como estão.

**Revisão:** troque os dois `main`, do carregamento e do conteúdo, por um só:

```tsx
return (
  <ScreenMain>
    <ScreenTitle windowName={messages.review.title}>{messages.review.title}</ScreenTitle>
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <ScreenHeading className="text-3xl">{messages.review.title}</ScreenHeading>
      {loading ? (
        <div aria-busy="true">
          <Skeleton className="h-48 w-full" />
        </div>
      ) : (
        reviewCards
      )}
    </div>
    {errorMessage}
  </ScreenMain>
);
```

Antes desse `return`, coloque o `<AnimatePresence mode="wait">…</AnimatePresence>` atual em `const reviewCards = (…)` e o `<Toast>…</Toast>` atual em `const errorMessage = (…)`, sem mudar o conteúdo deles. Use `scroll={false}` em "Ver na nota" e `router.push("/", { scroll: false })` em "Voltar aos cadernos".

**Assistente:** troque `<main …>` e o topo por:

```tsx
<ScreenMain>
  <ScreenTitle windowName={messages.ai.title}>{messages.ai.title}</ScreenTitle>
  <div className="mx-auto flex w-full max-w-2xl flex-col">
    <ScreenHeading className="text-3xl">{messages.ai.title}</ScreenHeading>
```

Mantenha o restante da tela dentro dessa `div`, sem mudar a ordem. No fim, feche a `div` e depois `ScreenMain`.

- [ ] **Step 5: Adaptar o Estúdio**

1. Remova o topo antigo, `backHref`, `HomeLogo`, `BackLink`, `ThemeToggle` e seus imports. Adicione:

```tsx
const { notebooks, visitNotebook } = useWorkspace();

React.useEffect(() => visitNotebook(notebookId), [notebookId, visitNotebook]);

const notebookName =
  load.status === "ready"
    ? load.overview.notebook.name
    : notebooks.find((notebook) => notebook.id === notebookId)?.name;
```

2. Use este começo no `return` e feche `ScreenMain` no fim. Assim, o `h1` é o mesmo em todos os estados:

```tsx
<ScreenMain className="flex flex-col">
  <ScreenTitle windowName={text.title}>
    {notebookName ? (
      <span className="max-sm:sr-only">
        {notebookName} <span aria-hidden="true">/</span>{" "}
      </span>
    ) : null}
    {text.title}
  </ScreenTitle>
  <div className="mx-auto flex w-full max-w-6xl flex-col gap-1.5">
    <ScreenHeading className="text-3xl leading-tight md:text-4xl">
      {text.overviewTitle}
    </ScreenHeading>
    {sources.length > 0 ? (
      <p className="text-[15px] text-ink-muted">{text.overviewSubtitle(sources.length)}</p>
    ) : null}
  </div>
```

3. Em `StudioMessage`, troque `main` por `div` e `h1` por `h2`. No caso `error`, mantenha só "Tentar de novo". No caso `notFound`, mantenha o link para `/`, agora com `scroll={false}`.

4. Nas abas, use estas classes e remova o `span` de `text.modes[mode].sub`:

```tsx
<Tabs className="mx-auto mt-6 flex w-full max-w-6xl flex-1 flex-col">
```

```tsx
<nav
  aria-label={text.modesLabel}
  className="sticky top-(--editor-topbar-height) z-10 border-b border-margin-rule bg-ground/95 py-2 backdrop-blur-sm"
>
  <TabsList className="w-full overflow-x-auto">
```

Mantenha `value`, `onValueChange`, o mapa de abas e `TabsTrigger`. Nos itens, troque o alinhamento por `items-center`. Na área animada, use `className="relative flex-1 overflow-x-clip pt-6 pb-14"` e mantenha a animação atual. Remova as três propriedades `sub` de `messages.studio.modes`.

5. Ajuste os títulos:

| Arquivo | Mudança |
| --- | --- |
| `studio-overview.tsx` | Remova o `h1` e o subtítulo. Mostre a linha do botão só se `weakest` existir, com `className="flex justify-end"`. Mantenha o `h2` da tela vazia. |
| `read-mode.tsx` | Troque o `h1` por `h2` e o `h2` da fonte por `h3`. Mantenha `id`, classes e conteúdo. |
| `session-mode.tsx` | Troque o `h1` por `h2` e os dois `h2` por `h3`. Mantenha refs, `id`, foco, classes e conteúdo. |
| `session-setup.tsx` | Troque o `h2` por `h3`. |

Atualize também as tags de fechamento. Se algum teste usar o nível antigo, mude só o nível esperado.

- [ ] **Step 6: Remover o "← Voltar"**

Use um comando por vez:

```bash
rm apps/web/src/components/back-home.tsx
```

```bash
rm apps/web/src/components/back-home.test.tsx
```

Esses arquivos estão na versão `e049cb2`. Remova `layout.back` e `layout.backToNotebooks`. Mantenha `studio.backToNotebooks` e `review.backToNotebooks`, que ainda são usados. Depois, rode:

```bash
git grep --untracked -n -E "back-home|BackLink|HomeLogo|layout\.back|\.sub\b" -- apps/web/src
```

Expected: nenhum resultado dessas peças antigas. Se `.sub` aparecer em outro contexto, confira e mantenha.

- [ ] **Step 7: Confirmar e salvar**

Rode o comando do Step 3 e todas as checagens. Expected: PASS. Salve a versão com `snapshot.sh take`.

---

### Task 6: Navegador, documentos, revisão e E2E

**Files:**
- Modify: `apps/web/e2e/layout.spec.ts`
- Create: `docs/decisoes/018-barra-em-todas-as-telas.md`
- Modify: `docs/decisoes/README.md`, `docs/02-funcionalidades.md`, `docs/03-jornada-e-telas.md`, `docs/07-design-system.md`, `docs/09-roadmap.md`
- Create, fora do repositório: `<scratchpad>/shell-check.cjs`

**Interfaces:**
- Consumes: o app completo das Tasks 1 a 5.
- Produces: testes no navegador, documentos, revisão independente e resultado do E2E.

- [ ] **Step 1: Adicionar a jornada ao E2E**

Em `layout.spec.ts`, adicione este passo depois de "opens the first note again from the sidebar search". Nesse ponto, a nota "Banco de dados" já tem 60 linhas:

```ts
  await test.step("keeps the sidebar, text and position across screens", async () => {
    const sidebar = page.getByRole("complementary", { name: "Cadernos" });
    const marked = "Texto antes de trocar de tela.";
    const line = editor.locator("p", { hasText: /^Linha 40/ });
    const noteUrl = page.url();
    expect(new URL(noteUrl).searchParams.get("note")).toBeTruthy();
    await sidebar.evaluate((node) => node.setAttribute("data-same-sidebar", "true"));

    const screens = [
      ["Estúdio do caderno", "Material do caderno"],
      ["Revisão do dia", "Revisão do dia"],
      ["Assistente de IA", "Assistente de IA"],
    ] as const;
    for (const [index, [link, heading]] of screens.entries()) {
      const text = `${marked} ${index}`;
      const saved = noteSaved(page, text);
      await line.click();
      await page.keyboard.press("End");
      await page.keyboard.type(` ${text}`);
      const position = await page.evaluate(() => window.scrollY);
      expect(position).toBeGreaterThan(300);

      await sidebar.getByRole("link", { name: link }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
      await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
      await expect(sidebar).toHaveAttribute("data-same-sidebar", "true");
      await expect(sidebar.getByRole("button", { name: /Você estava aqui/ })).toBeVisible();
      expect((await saved).ok()).toBe(true);

      if (index === 0) await page.goBack();
      else await sidebar.getByRole("link", { name: "Margem, abrir a última nota" }).click();
      await expect(page).toHaveURL(noteUrl);
      await expect(editor).toContainText(text);
      await expect
        .poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - position))
        .toBeLessThanOrEqual(2);
    }

    await page.reload();
    await expect(page).toHaveURL(noteUrl);
    for (const index of screens.keys()) {
      await expect(editor).toContainText(`${marked} ${index}`);
    }
  });
```

O localizador usa `/^Linha 40/`, sem `$`, porque a linha muda depois da primeira edição.

Run: `pnpm --filter @margem/web typecheck`. Expected: PASS. Não rode o E2E ainda.

- [ ] **Step 2: Atualizar os documentos**

Confirme de novo que o número 018 está livre no worktree e na pasta principal. Crie o ADR com este conteúdo:

```markdown
# ADR-018: Barra de cadernos em todas as telas

- **Status:** Aceita
- **Data:** 2026-12-01

## Contexto

A barra sumia no Estúdio, na Revisão do dia e no Assistente de IA. A Mari se sentia perdida e não aprovou uma seta no topo nem um "← Voltar" dentro da tela. Ela escolheu manter a barra nas três telas, no [protótipo](https://claude.ai/artifact/5tF4LDbSsRm49F9pJaudzQ).

## Decisão

1. Um layout do grupo de rotas `(app)` mantém a barra e os dados montados nas quatro telas. A entrada e o fim da conexão com o OpenRouter ficam fora dele.
2. Na tela `/`, o endereço decide o que abrir: `?note=`, depois `?notebook=` e, por fim, a última nota.
3. Ao sair da nota, o app descarta o documento da memória. Ao voltar, espera os salvamentos já iniciados e busca a nota na API.
4. A última nota e a rolagem de cada nota ficam só na memória da aba.
5. O Estúdio é um item único da barra e usa o caderno atual.

## Alternativas

- **Seta ou botão de voltar:** ajuda a sair, mas não mostra onde a pessoa está.
- **Repetir a barra em cada tela:** ela seria recriada a cada troca e perderia a busca, os cadernos abertos e a rolagem.
- **Guardar o documento ao sair:** abriria mais rápido, mas poderia mostrar um texto antigo. A próxima edição poderia apagar o novo.
- **Ler o endereço só ao carregar:** "Ver na nota" deixaria de funcionar com o layout montado.
- **Estúdio dentro de cada caderno:** repetiria o item na barra. A Mari pediu para desfazer essa opção.

## Consequências

- As navegações internas não usam a rolagem automática do Next. O app controla a rolagem.
- Voltar a uma nota depende da API. Se um salvamento nunca terminar, só a nota dele não abre. As outras telas e notas continuam funcionando.
- O que já ficava só na memória do Estúdio, da Revisão e do Assistente ainda se perde ao sair dessas telas.
- O último salvamento ao sair da nota ainda pode falhar, sem uma nova tentativa depois que ela sai da tela.
- A verificação de login do layout precisa da revisão de uma pessoa antes do merge.
```

Adicione esta linha ao índice, depois do 017:

```markdown
| [018](018-barra-em-todas-as-telas.md) | Barra de cadernos em todas as telas | Aceita |
```

Faça também estas mudanças:

| Documento | Texto |
| --- | --- |
| `02-funcionalidades.md`, seção de cadernos | `- A mesma barra aparece na nota, no Estúdio, na Revisão do dia e no Assistente de IA. Fora da nota, a última aparece com "Você estava aqui". Clicar nela ou no logo volta para a mesma nota e o mesmo ponto do texto. Recarregar mantém a nota, mas não o ponto. Sair do Estúdio, da Revisão ou do Assistente apaga o que ainda não foi salvo.` |
| `03-jornada-e-telas.md`, antes da tabela de telas | `A nota, o Estúdio, a Revisão do dia e o Assistente de IA usam a mesma barra ([protótipo aprovado](https://claude.ai/artifact/5tF4LDbSsRm49F9pJaudzQ), ADR-018). No celular, ela é um menu.` |
| `07-design-system.md`, no lugar do parágrafo sobre `HomeLogo` e `BackLink` | `A nota, o Estúdio, a Revisão do dia e o Assistente de IA usam a mesma barra (ADR-018). Ela não se move ao trocar de tela; só o conteúdo entra, em --dur-slow. A tela aberta usa selected e aria-current="page", e o foco vai para o h1. A tela que conclui a conexão com o OpenRouter não tem barra.` |
| `09-roadmap.md`, depois do item do ADR-015 | `- Barra de cadernos em todas as telas, com volta à mesma nota e ao mesmo ponto do texto (ADR-018).` |

- [ ] **Step 3: Rodar as checagens e gerar o build**

Rode cada comando separadamente:

```bash
pnpm exec prettier --check apps/web/src apps/web/e2e packages/config
```

```bash
rtk bypass pnpm exec turbo run test lint typecheck --force --output-logs=errors-only
```

```bash
git diff --check
```

```bash
rtk bypass pnpm exec turbo run build --filter=@margem/web --filter=@margem/api --output-logs=errors-only
```

Expected: tudo passa, e o build mostra os mesmos endereços de antes. `git diff --check` não inclui arquivos novos, e o Prettier não inclui `docs/`. Registre esses limites.

Salve a versão com `snapshot.sh take`. Avise a Mari antes de iniciar o app. Inicie a API e o web com os comandos do `progress.md`, cada um em segundo plano, e anote os ids das tarefas. A API pode carregar o `.env` da pasta principal, mas ninguém pode abrir nem mostrar esse arquivo.

- [ ] **Step 4: Testar no navegador com a API simulada**

Crie `shell-check.cjs` no scratchpad desta sessão. Use Playwright, `context.route` e uma API na memória, com dois cadernos, uma nota longa e respostas para todas as telas, inclusive as configurações completas do Assistente. Use `http://localhost:3000` e **nenhum link de entrada**. O script precisa sair com erro se uma verificação falhar. Ele deve testar:

| Caso | Como testar | Resultado esperado |
| --- | --- | --- |
| Salvamento | Para cada uma das três telas: digitar, sair, segurar o `PATCH` por 1,5 s, voltar e editar de novo | O `GET` só acontece depois do `PATCH`. O editor só mostra o texto novo, e o servidor mantém as duas edições. |
| Falha | Fazer o `PATCH` falhar ao sair | O aviso aparece na outra tela, e o app não tenta salvar sem parar. |
| Material | Segurar o envio, trocar de tela, voltar, editar e soltar o envio | O `PATCH` do material tem só `sourceId`, e o texto novo continua lá. |
| Barra | Marcar o elemento da barra e medir `x` e largura a cada `requestAnimationFrame` durante 600 ms | É o mesmo elemento, com a mesma posição e largura em todos os quadros. A busca e a rolagem da barra continuam iguais. |
| Rolagem | Voltar por "Você estava aqui", pelo logo e pelo botão Voltar do navegador. Repetir rolando antes da restauração e com uma nota menor | A diferença é de até 2 px. O app não mexe na rolagem da pessoa, e a nota menor vai até o fim. |
| Endereço | "Ver na nota" de uma nota fora da lista, recarga, 404 e falha seguida de "Tentar de novo" | A nota certa abre. Nada carrega sem parar. |
| Celular | Em 390 px, abrir o menu e fechar pelo X, pelo fundo, com Esc e ao escolher uma tela | O foco e `inert` seguem a spec. Não há controle visível com menos de 44 px de altura. |
| Tamanhos | 4 telas × 320, 390, 768, 1024, 1222, 1440 e 2464 px × barra aberta e fechada × 2 temas | Um `main` e um `h1`, sem erro da página nem rolagem horizontal. As abas do Estúdio ficam abaixo do topo. |
| Movimento | Repetir a troca de tela com `reducedMotion: "reduce"` | O conteúdo aparece na hora, e a barra não se move. |
| Textos longos e zoom | Nome de caderno com 80 letras, e-mail longo e página com 200% de zoom em 1440 px | Os botões não encolhem, e nenhuma informação se perde. |
| OpenRouter | Abrir a tela de conclusão com a resposta simulada | Não há barra, e o Assistente abre em seguida. |
| Desempenho | Nota com 50 perguntas: digitar por 10 s e abrir a nota de novo | Nenhuma tarefa acima de 50 ms enquanto a pessoa digita. Registre o tempo para abrir. |

Tire capturas das quatro telas em 390 e 1440 px, confira cada imagem e envie à Mari as mais úteis. Se um caso falhar, escreva um teste que reproduza o problema antes de corrigir.

- [ ] **Step 5: Pedir uma revisão independente**

Use um agente Claude novo, com `ai-forge-core-code-review`, para revisar a diferença entre `e049cb2` e a versão final. Envie o pedido aprovado, a spec, este plano e os limites, mas **não** as suas conclusões. Peça atenção especial a:
- perda de texto e versões antigas;
- respostas fora de ordem, 404 e criação ou exclusão atrasadas;
- sessão, troca de conta e verificação de login;
- foco, `inert`, menu e rolagem;
- testes que passariam mesmo com o app quebrado.

Corrija antes do E2E o que causar perda de texto, salvar dados errados, impedir o uso, prejudicar a acessibilidade ou descumprir a spec. Liste o restante para a Mari. Depois de corrigir, rode todas as checagens, gere o build, repita os casos afetados e peça ao revisor para conferir.

- [ ] **Step 6: Rodar o E2E completo uma vez**

Confira a hora e os links já usados. Avise a Mari e peça que ela não use links até o fim. Rode:

```bash
E2E_ENV_FILE=/home/mari/projects/margem/.env rtk bypass pnpm --filter @margem/web exec playwright test --workers=1 --reporter=line
```

Expected: 4 de 4. Se falhar, encontre a causa antes de rodar de novo. Se não houver links suficientes, espere. Não mexa no Redis. Rode no conteúdo final e confirme com `snapshot.sh take` que ele não mudou durante os testes.

- [ ] **Step 7: Entregar o resultado**

Compare cada critério de aceite da spec com um resultado. Registre no `progress.md` a versão final, as checagens, a revisão, o E2E, as tarefas em segundo plano e o que não foi testado. Inclua celular de verdade, Firefox, Safari e leitor de tela, se continuarem pendentes.

Mostre o resultado à Mari e peça autorização para os commits locais. Sugira esta divisão:
1. tema Papel, botões e animações, com o ADR-017;
2. barra nas quatro telas e proteção do texto, com os testes;
3. spec, plano, ADR-018 e outros documentos.

Antes de propor a divisão final, confira se algum arquivo mistura os assuntos. Não divida um arquivo se isso criar uma versão que não foi testada. Peça também a revisão humana da verificação de login. O push e o PR precisam de uma autorização separada.

---

## Cobertura da spec

| Parte da spec | Tarefa |
| --- | --- |
| Telas, rotas e layout montado | 3 e 5 |
| Barra, caderno atual e ações em todas as telas | 2 e 3 |
| Topo, títulos, larguras e erros das telas | 3, 4 e 5 |
| Endereço, histórico, 404 e falhas | 1, 2 e 6 |
| Salvamento e respostas atrasadas | 2, 3 e 6 |
| Ponto do texto | 1, 4 e 6 |
| O que se perde ao sair de uma tela | 5 mantém o comportamento atual, e 6 documenta |
| Entrada e conta | 2, 3 e 6 |
| Celular, foco e movimento | 3 e 6 |
| Segurança, documentos, testes e entrega | 6 |
