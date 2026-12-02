import type { NotebookDto, NoteDto } from "@margem/shared";
import { ToastProvider, ToastViewport } from "@margem/ui";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { domAnimation, LazyMotion } from "motion/react";
import * as React from "react";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { navigation, router, usePathname } from "../test/navigation";

const link = vi.hoisted(() => ({ pending: false }));
const motionPreference = vi.hoisted(() => ({ reduced: false }));

vi.mock("motion/react", async (importOriginal) => {
  const original = await importOriginal<typeof import("motion/react")>();
  return {
    ...original,
    useReducedMotion: function useReducedMotionStub() {
      const preferred = original.useReducedMotion();
      return motionPreference.reduced || preferred;
    },
  };
});
vi.mock("next/navigation", () => import("../test/navigation"));
vi.mock("next/link", async () => {
  const { LinkStub } = await import("../test/navigation");
  return {
    default: ({ onNavigate, ...props }: React.ComponentProps<typeof LinkStub>) => (
      <LinkStub
        {...props}
        onNavigate={(event) => {
          onNavigate?.(event);
          if (link.pending) event.preventDefault();
        }}
      />
    ),
  };
});
vi.mock("../lib/use-header-height", () => ({ useHeaderHeight: vi.fn() }));
vi.mock("../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/api")>()),
  createNote: vi.fn(),
  fetchCurrentUser: vi.fn(),
  fetchNote: vi.fn(),
  fetchNotebooks: vi.fn(),
  fetchQuestions: vi.fn(),
  logout: vi.fn(),
  logoutAll: vi.fn(),
  updateNote: vi.fn(),
}));
vi.mock("./editor/note-editor", () => ({ NoteEditor: () => null }));
vi.mock("./editor/note-margin", () => ({ NoteMargin: () => null }));

import NotesPage from "../app/(app)/page";
import {
  ApiError,
  createNote,
  fetchCurrentUser,
  fetchNote,
  fetchNotebooks,
  fetchQuestions,
  logout,
  logoutAll,
  updateNote,
} from "../lib/api";
import { noteHref, notebookHref } from "../lib/note-address";
import {
  useNotesScreen,
  useWorkspace,
  WorkspaceProvider,
  type Workspace,
} from "../lib/use-workspace";
import { messages } from "../messages/pt-br";
import { AppShell } from "./app-shell";
import { MaterialPanel } from "./editor/material-panel";
import { ScreenHeading, ScreenMain, ScreenTitle } from "./screen-title";
import { useShell } from "./shell-context";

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
const emptyNotebook: NotebookDto = { ...notebook, id: "nb2", name: "Redes", notes: [] };

let desktop = true;
let listeners = new Set<() => void>();
let workspace: Workspace;

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

function Notes() {
  useNotesScreen();
  const { creatingNotebook, currentNotebookId, selectedNote } = useWorkspace();
  const title = creatingNotebook
    ? "Novo caderno"
    : (selectedNote?.title ?? (currentNotebookId === "nb2" ? "Redes" : null));
  return (
    <ScreenMain>{title ? <ScreenHeading key={title}>{title}</ScreenHeading> : null}</ScreenMain>
  );
}

function OtherScreen() {
  const pathname = usePathname();
  const titles: Record<string, string> = {
    "/revisar": "Revisão do dia",
    "/configuracoes/ia": "Assistente de IA",
  };
  const title = titles[pathname] ?? `Estúdio ${pathname.split("/")[2]}`;
  return (
    <ScreenMain key={pathname}>
      <ScreenTitle windowName={title}>{title}</ScreenTitle>
      <ScreenHeading>{title}</ScreenHeading>
    </ScreenMain>
  );
}

function Screen() {
  return usePathname() === "/" ? <Notes /> : <OtherScreen />;
}

function RealNotesScreen() {
  return usePathname() === "/" ? <NotesPage /> : <OtherScreen />;
}

function Probe() {
  workspace = useWorkspace();
  return null;
}

function renderShell(href: string, content: React.ReactNode) {
  navigation.reset(href);
  return render(
    <ToastProvider>
      <WorkspaceProvider>
        <Probe />
        <AppShell>{content}</AppShell>
      </WorkspaceProvider>
      <ToastViewport />
    </ToastProvider>,
  );
}

async function open(href = "/revisar", content: React.ReactNode = <Screen />) {
  renderShell(href, content);
  await screen.findByRole("complementary", { name: "Cadernos", hidden: true });
  await act(async () => undefined);
}

const aside = () => document.getElementById("notebook-sidebar")!;
const content = () => document.getElementById("app-content")!;
const heading = () => screen.getByRole("heading", { level: 1 });
const menuButton = () => screen.getByRole("button", { name: "Abrir menu de cadernos" });
const clickLink = (name: string | RegExp) => fireEvent.click(screen.getByRole("link", { name }));
const clickButton = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));
const nextFrame = () =>
  act(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });

const LOGO = "Margem, abrir a última nota";
const NOTE_ITEM = /^Banco de dados/;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  desktop = true;
  link.pending = false;
  motionPreference.reduced = false;
  listeners = new Set();
  vi.spyOn(window, "scrollTo").mockImplementation(() => Promise.resolve());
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
  vi.mocked(fetchNotebooks).mockResolvedValue([notebook, emptyNotebook]);
  vi.mocked(fetchNote).mockResolvedValue(note);
  vi.mocked(fetchQuestions).mockResolvedValue([]);
});

describe("AppShell", () => {
  it("keeps the same sidebar, search and preference between screens", async () => {
    await open();
    const first = aside();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ACID" } });
    clickLink("Assistente de IA");
    expect(heading()).toHaveTextContent("Assistente de IA");
    expect(aside()).toBe(first);
    expect(screen.getByRole("searchbox")).toHaveValue("ACID");
    expect(first).not.toHaveClass("md:starting:w-0");
    expect(fetchNotebooks).toHaveBeenCalledOnce();
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(document.title).toBe("Assistente de IA — Margem");

    clickButton("Fechar barra lateral");
    act(() => navigation.go("/revisar"));
    expect(aside()).toHaveAttribute("inert");
    expect(screen.getByRole("button", { name: "Cadernos" })).toBeInTheDocument();
  });

  it("moves focus to the new screen, the note or the current heading", async () => {
    await open();
    clickLink("Assistente de IA");
    expect(heading()).toHaveFocus();
    clickButton(NOTE_ITEM);
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: "Banco de dados" })).toHaveFocus(),
    );
    const item = screen.getByRole("button", { name: "Banco de dados" });
    item.focus();
    fireEvent.click(item);
    await waitFor(() => expect(heading()).toHaveFocus());
  });

  it("returns focus to the menu button when the mobile menu is dismissed", async () => {
    desktop = false;
    await open();
    for (const close of [
      () => clickButton("Fechar menu"),
      () => fireEvent.click(screen.getByTestId("menu-backdrop")),
      () => fireEvent.keyDown(aside(), { key: "Escape" }),
    ]) {
      const button = menuButton();
      fireEvent.click(button);
      expect(screen.getByRole("button", { name: "Fechar menu" })).toHaveFocus();
      expect(content()).toHaveAttribute("inert");
      expect(screen.getByTestId("menu-backdrop")).toHaveClass("bg-(--shade-pop)");
      close();
      expect(content()).not.toHaveAttribute("inert");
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
    clickLink("Assistente de IA");
    expect(aside()).toHaveAttribute("inert");
    expect(heading()).toHaveFocus();

    fireEvent.click(menuButton());
    desktop = true;
    act(() => listeners.forEach((listener) => listener()));
    desktop = false;
    act(() => listeners.forEach((listener) => listener()));
    expect(aside()).toHaveAttribute("inert");
  });

  it.each([
    ["the logo", () => clickLink(LOGO)],
    ["the screen that is already open", () => clickLink("Revisão do dia")],
    ["another screen", () => clickLink(/^Estúdio/)],
    ["a note", () => clickButton(NOTE_ITEM)],
    ["an empty notebook", () => clickButton(/^Redes/)],
    ["a new note", () => clickButton("Nova nota em System Design")],
    ["a new notebook", () => clickButton("Novo caderno")],
  ])("closes the menu after choosing %s", async (_label, choose) => {
    desktop = false;
    vi.mocked(createNote).mockReturnValue(new Promise(() => undefined));
    await open();
    fireEvent.click(menuButton());
    expect(aside()).not.toHaveAttribute("inert");
    choose();
    expect(aside()).toHaveAttribute("inert");
    expect(content()).not.toHaveAttribute("inert");
    expect(screen.queryByTestId("menu-backdrop")).not.toBeInTheDocument();
    await nextFrame();
  });

  it("keeps focus in the menu with a closed material panel mounted", async () => {
    desktop = false;
    await open(
      "/revisar",
      <>
        <Screen />
        <MaterialPanel open={false} onClose={() => undefined}>
          Material
        </MaterialPanel>
      </>,
    );
    const sidebar = aside();
    for (let round = 0; round < 2; round++) {
      const button = menuButton();
      fireEvent.click(button);
      expect(screen.getByRole("button", { name: "Fechar menu" })).toHaveFocus();
      expect(aside()).toBe(sidebar);

      const first = sidebar.querySelector<HTMLElement>("a[href], button")!;
      const last = screen.getByRole("button", { name: "Sair de todos os aparelhos" });
      act(() => last.focus());
      fireEvent.keyDown(last, { key: "Tab" });
      expect(first).toHaveFocus();
      fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
      expect(last).toHaveFocus();
      act(() => button.focus());
      expect(last).toHaveFocus();

      clickButton("Fechar menu");
      await waitFor(() => expect(button).toHaveFocus());
      await nextFrame();
    }
  });

  it("moves focus to the new screen from a focused menu item", async () => {
    desktop = false;
    await open();
    fireEvent.click(menuButton());
    const item = screen.getByRole("link", { name: "Assistente de IA" });
    act(() => item.focus());
    fireEvent.click(item);
    expect(heading()).toHaveTextContent("Assistente de IA");
    expect(heading()).toHaveFocus();
    await nextFrame();
    expect(heading()).toHaveFocus();
  });

  it.each([
    ["outside Strict Mode", React.Fragment],
    ["in Strict Mode", React.StrictMode],
  ])("brings focus back from the first opening, %s", async (_label, Wrapper) => {
    desktop = false;
    const outside = document.createElement("button");
    document.body.append(outside);
    onTestFinished(() => outside.remove());
    navigation.reset("/revisar");
    render(
      <Wrapper>
        <ToastProvider>
          <WorkspaceProvider>
            <AppShell>
              <Screen />
              <MaterialPanel open={false} onClose={() => undefined}>
                Material
              </MaterialPanel>
            </AppShell>
          </WorkspaceProvider>
        </ToastProvider>
      </Wrapper>,
    );
    await screen.findByRole("complementary", { name: "Cadernos", hidden: true });
    await act(async () => undefined);
    const sidebar = aside();

    for (let round = 0; round < 2; round++) {
      const button = menuButton();
      const close = screen.getByRole("button", { name: "Fechar menu" });
      fireEvent.click(button);
      await waitFor(() => expect(close).toHaveFocus());
      act(() => outside.focus());
      expect(close).toHaveFocus();
      expect(aside()).toBe(sidebar);

      fireEvent.click(close);
      await waitFor(() => expect(button).toHaveFocus());
      await nextFrame();
    }
  });

  it("shows a retry without the screen when notebooks fail to load", async () => {
    vi.mocked(fetchNotebooks).mockRejectedValueOnce(new Error("offline"));
    renderShell("/revisar", <Screen />);
    expect(await screen.findByRole("alert")).toHaveTextContent(messages.notebooks.loadError);
    expect(screen.queryByRole("heading", { name: "Revisão do dia" })).not.toBeInTheDocument();
    clickButton("Tentar de novo");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Revisão do dia" }),
    ).toBeInTheDocument();
  });

  it("shows a retry instead of sign in when the user check fails", async () => {
    vi.mocked(fetchCurrentUser).mockRejectedValueOnce(new Error("offline"));
    renderShell("/revisar", <Screen />);
    expect(await screen.findByRole("alert")).toHaveTextContent(messages.notebooks.loadError);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "Revisão do dia" })).not.toBeInTheDocument();
    clickButton("Tentar de novo");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Revisão do dia" }),
    ).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("keeps the screen mounted and registerHeading stable while the layout changes", async () => {
    const mounted = vi.fn();
    const unmounted = vi.fn();
    const registrations = new Set<unknown>();
    function Draft() {
      registrations.add(useShell().registerHeading);
      React.useEffect(() => {
        mounted();
        return unmounted;
      }, []);
      return <input aria-label="Rascunho" />;
    }
    await open(
      "/revisar",
      <ScreenMain>
        <Draft />
      </ScreenMain>,
    );
    const draft = screen.getByRole("textbox", { name: "Rascunho" });
    fireEvent.change(draft, { target: { value: "minha resposta" } });

    clickButton("Fechar barra lateral");
    clickButton("Cadernos");
    desktop = false;
    act(() => listeners.forEach((listener) => listener()));
    fireEvent.click(menuButton());
    clickButton("Fechar menu");
    desktop = true;
    act(() => listeners.forEach((listener) => listener()));
    act(() => workspace.setError("Falhou"));
    act(() => workspace.setError(null));
    await nextFrame();

    expect(screen.getByRole("textbox", { name: "Rascunho" })).toBe(draft);
    expect(draft).toHaveValue("minha resposta");
    expect(mounted).toHaveBeenCalledOnce();
    expect(unmounted).not.toHaveBeenCalled();
    expect(registrations.size).toBe(1);
  });

  it.each([
    ["Sair", logout],
    ["Sair de todos os aparelhos", logoutAll],
  ])("goes to the login screen after %s", async (name, request) => {
    await open();
    clickButton(name);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/entrar"));
    expect(request).toHaveBeenCalledOnce();
  });

  it("logs out once when the button is clicked twice", async () => {
    const response = deferred<void>();
    vi.mocked(logout).mockReturnValueOnce(response.promise);
    await open();
    clickButton("Sair");
    clickButton("Sair");
    expect(logout).toHaveBeenCalledOnce();
    await act(async () => response.resolve());
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/entrar"));
  });

  it("tells the person when logging out fails and stays in the app", async () => {
    vi.mocked(logout).mockRejectedValueOnce(new Error("offline"));
    await open();
    clickButton("Sair");
    expect(await screen.findByText(messages.auth.logoutError)).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Sair" })).toBeEnabled();
  });
});

describe("choosing another place", () => {
  it("ignores a late note response after a click on a screen link", async () => {
    const response = deferred<NoteDto>();
    vi.mocked(fetchNote).mockReturnValueOnce(response.promise);
    await open("/");
    await waitFor(() => expect(fetchNote).toHaveBeenCalledOnce());
    link.pending = true;
    clickLink("Revisão do dia");
    await act(async () => response.resolve(note));
    expect(navigation.href()).toBe("/");
    expect(workspace.selectedNote).toBeNull();
  });

  it.each(["Revisão do dia", "Assistente de IA"])(
    "ignores a late note creation after a click on %s from Review",
    async (name) => {
      const response = deferred<NoteDto>();
      vi.mocked(createNote).mockReturnValueOnce(response.promise);
      await open();
      clickButton("Nova nota em System Design");
      link.pending = true;
      clickLink(name);
      await act(async () => response.resolve({ ...note, id: "n3", title: "Criada" }));
      expect(screen.getByRole("button", { name: "Criada" })).toBeInTheDocument();
      expect(router.push).not.toHaveBeenCalled();
      expect(navigation.href()).toBe("/revisar");
    },
  );

  it("returns to the last note from the logo on the notes screen, without the router", async () => {
    await open("/");
    await waitFor(() => expect(heading()).toHaveTextContent("Banco de dados"));
    clickButton(/^Redes/);
    await waitFor(() => expect(heading()).toHaveTextContent("Redes"));
    expect(navigation.href()).toBe(notebookHref("nb2"));

    const pushState = vi.spyOn(window.history, "pushState");
    clickLink(LOGO);
    expect(pushState.mock.calls).toEqual([[null, "", noteHref("n1")]]);
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: "Banco de dados" })).toHaveFocus(),
    );
  });

  it("returns to the last note from the logo on another screen", async () => {
    await open("/");
    await waitFor(() => expect(heading()).toHaveTextContent("Banco de dados"));
    clickLink("Revisão do dia");
    expect(heading()).toHaveTextContent("Revisão do dia");
    clickLink(LOGO);
    expect(router.push.mock.calls).toEqual([[noteHref("n1"), { scroll: false }]]);
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: "Banco de dados" })).toHaveFocus(),
    );
  });

  it("closes the new notebook form from the logo", async () => {
    await open("/");
    await waitFor(() => expect(heading()).toHaveTextContent("Banco de dados"));
    clickButton("Novo caderno");
    expect(screen.getByRole("heading", { level: 1, name: "Novo caderno" })).toHaveFocus();
    clickLink(LOGO);
    expect(screen.getByRole("heading", { level: 1, name: "Banco de dados" })).toHaveFocus();
    expect(navigation.href()).toBe(noteHref("n1"));
  });

  it("moves to the Studio of a notebook different from the one in the path", async () => {
    await open("/estudio/missing");
    const studio = screen.getByRole("link", { name: /^Estúdio/ });
    expect(studio).toHaveAttribute("href", "/estudio/nb");
    link.pending = true;
    act(() => studio.focus());
    fireEvent.click(studio);
    await nextFrame();
    expect(studio).toHaveFocus();
    act(() => navigation.go("/estudio/nb"));
    expect(screen.getByRole("heading", { level: 1, name: "Estúdio nb" })).toHaveFocus();
  });

  it("goes to the current heading when the Studio link leads to the same notebook", async () => {
    await open("/estudio/nb");
    const studio = screen.getByRole("link", { name: /^Estúdio/ });
    act(() => studio.focus());
    fireEvent.click(studio);
    await waitFor(() => expect(heading()).toHaveFocus());
    expect(heading()).toHaveTextContent("Estúdio nb");
  });

  it("goes to the current heading when the empty notebook is already open", async () => {
    await open(notebookHref("nb2"));
    await waitFor(() => expect(heading()).toHaveTextContent("Redes"));
    const item = screen.getByRole("button", { name: /^Redes/ });
    act(() => item.focus());
    fireEvent.click(item);
    await waitFor(() => expect(heading()).toHaveFocus());
  });
});

describe("focus after a choice, with the real notes page", () => {
  const second: NoteDto = { ...note, id: "n2", title: "Filas" };
  const created: NoteDto = { ...note, id: "n3", title: "Criada" };
  const { doc: _secondDoc, ...secondSummary } = second;
  const server: Record<string, NoteDto> = { n1: note, n2: second, n3: created };
  const search = () => screen.getByRole("searchbox");
  const noteHeading = (name: string) => screen.findByRole("heading", { level: 1, name });
  const releaseFocus = () => act(() => (document.activeElement as HTMLElement).blur());
  const choose = (element: HTMLElement) => {
    fireEvent.pointerDown(element);
    act(() => element.focus());
    fireEvent.click(element);
  };
  const chooseButton = (name: string | RegExp) => choose(screen.getByRole("button", { name }));
  const chooseLink = (name: string | RegExp) => choose(screen.getByRole("link", { name }));
  const openReal = (href: string) => open(href, <RealNotesScreen />);

  function holdNote() {
    const response = deferred<NoteDto>();
    vi.mocked(fetchNote).mockReturnValueOnce(response.promise);
    return response;
  }

  async function openFirstNote() {
    await openReal(noteHref("n1"));
    await noteHeading("Banco de dados");
  }

  beforeEach(() => {
    vi.mocked(fetchNotebooks).mockResolvedValue([
      { ...notebook, notes: [summary, secondSummary] },
      emptyNotebook,
    ]);
    vi.mocked(fetchNote).mockImplementation(async (id) => server[id]!);
    vi.mocked(createNote).mockResolvedValue(created);
  });

  describe.each([
    ["desktop", true],
    ["mobile", false],
  ])("on %s", (_size, isDesktop) => {
    beforeEach(() => {
      desktop = isDesktop;
    });

    it.each([
      ["a note", "Filas", "n2", () => chooseButton(/^Filas/)],
      ["the logo", "Banco de dados", "n1", () => chooseLink(LOGO)],
      ["a new note", "Criada", "n3", () => chooseButton("Nova nota em System Design")],
    ])("moves from another screen to %s that loads later", async (_label, name, id, pick) => {
      const response = holdNote();
      await openReal("/revisar");
      if (!isDesktop) fireEvent.click(menuButton());
      pick();
      if (!isDesktop) releaseFocus();
      await waitFor(() => expect(fetchNote).toHaveBeenCalledWith(id));
      expect(heading()).toHaveTextContent(messages.notes.loading);
      await act(async () => response.resolve(server[id]!));
      expect(await noteHeading(name)).toHaveFocus();
      await nextFrame();
      expect(heading()).toHaveFocus();
    });

    it("moves from another screen to an empty notebook", async () => {
      await openReal("/revisar");
      if (!isDesktop) fireEvent.click(menuButton());
      chooseButton(/^Redes/);
      if (!isDesktop) releaseFocus();
      expect(await noteHeading("Redes")).toHaveFocus();
    });

    it("moves from an open note to one that loads later", async () => {
      await openFirstNote();
      const response = holdNote();
      if (!isDesktop) fireEvent.click(menuButton());
      chooseButton(/^Filas/);
      if (!isDesktop) releaseFocus();
      await nextFrame();
      expect(heading()).not.toHaveFocus();
      await act(async () => response.resolve(second));
      expect(await noteHeading("Filas")).toHaveFocus();
    });
  });

  it.each(["/revisar", noteHref("n1")])(
    "leaves focus in the search when a note chosen from %s loads late",
    async (href) => {
      await openReal(href);
      await waitFor(() => expect(heading()).not.toHaveTextContent(messages.notes.loading));
      const response = holdNote();
      chooseButton(/^Filas/);
      act(() => search().focus());
      fireEvent.change(search(), { target: { value: "AC" } });
      await act(async () => response.resolve(second));
      await noteHeading("Filas");
      await nextFrame();
      expect(search()).toHaveFocus();
      expect(search()).toHaveValue("AC");
    },
  );

  it.each([
    ["a press", (element: HTMLElement) => fireEvent.pointerDown(element)],
    ["a key", (element: HTMLElement) => fireEvent.keyDown(element, { key: "a" })],
    ["typed text", (element: HTMLElement) => fireEvent.input(element)],
  ])("cancels the request after %s", async (_label, interact) => {
    await openFirstNote();
    const response = holdNote();
    chooseButton(/^Filas/);
    const item = document.activeElement;
    interact(search());
    await act(async () => response.resolve(second));
    await noteHeading("Filas");
    expect(item).toHaveFocus();
  });

  it.each([
    "Control",
    "Shift",
    "Alt",
    "AltGraph",
    "Meta",
    "CapsLock",
    "Fn",
    "NumLock",
    "ScrollLock",
    "Insert",
  ])("keeps the request after only %s is pressed", async (key) => {
    await openFirstNote();
    const response = holdNote();
    chooseButton(/^Filas/);
    fireEvent.keyDown(document.activeElement!, { key });
    fireEvent.keyUp(document.activeElement!, { key });
    await act(async () => response.resolve(second));
    expect(await noteHeading("Filas")).toHaveFocus();
  });

  it("keeps the request for a late note from the mobile menu after only Control is pressed", async () => {
    desktop = false;
    const response = holdNote();
    await openReal("/revisar");
    fireEvent.click(menuButton());
    chooseButton(/^Filas/);
    releaseFocus();
    await waitFor(() => expect(fetchNote).toHaveBeenCalledWith("n2"));
    fireEvent.keyDown(document.body, { key: "Control", ctrlKey: true });
    fireEvent.keyUp(document.body, { key: "Control" });
    await act(async () => response.resolve(second));
    expect(await noteHeading("Filas")).toHaveFocus();
  });

  it.each([
    ["Tab", [{ key: "Tab" }]],
    ["Enter", [{ key: "Enter" }]],
    ["Escape", [{ key: "Escape" }]],
    ["an arrow", [{ key: "ArrowDown" }]],
    [
      "Ctrl+F",
      [
        { key: "Control", ctrlKey: true },
        { key: "f", ctrlKey: true },
      ],
    ],
  ])("cancels the request after %s is pressed", async (_label, keys) => {
    await openFirstNote();
    const response = holdNote();
    chooseButton(/^Filas/);
    const item = document.activeElement!;
    for (const key of keys) fireEvent.keyDown(item, key);
    await act(async () => response.resolve(second));
    await noteHeading("Filas");
    expect(item).toHaveFocus();
  });

  it("keeps the request while the key that made the choice repeats", async () => {
    await openFirstNote();
    const response = holdNote();
    const item = screen.getByRole("button", { name: "Filas" });
    act(() => item.focus());
    fireEvent.keyDown(item, { key: "Enter" });
    fireEvent.click(item);
    fireEvent.keyDown(item, { key: "Enter", repeat: true });
    await act(async () => response.resolve(second));
    expect(await noteHeading("Filas")).toHaveFocus();
  });

  it("keeps the request when an unrelated error appears", async () => {
    await openFirstNote();
    const response = holdNote();
    chooseButton(/^Filas/);
    act(() => workspace.setError(messages.notes.saveError));
    await act(async () => response.resolve(second));
    expect(await noteHeading("Filas")).toHaveFocus();
  });

  it("treats the logo as the same place when the same empty notebook stays open", async () => {
    vi.mocked(fetchNotebooks).mockResolvedValue([emptyNotebook]);
    await openReal("/");
    await noteHeading("Redes");
    chooseLink(LOGO);
    await nextFrame();
    expect(heading()).toHaveFocus();
  });

  it("ends the request when the same error happens twice", async () => {
    await openFirstNote();
    vi.mocked(fetchNote).mockRejectedValue(new Error("offline"));
    const item = screen.getByRole("button", { name: "Filas" });
    for (let attempt = 0; attempt < 2; attempt++) {
      choose(item);
      await waitFor(() => expect(workspace.loadingNote).toBe(false));
      expect(workspace.error).toBe(messages.notes.openError);
      expect(item).toHaveFocus();
    }
    act(() => navigation.go("/revisar"));
    expect(heading()).toHaveTextContent("Revisão do dia");
    expect(heading()).not.toHaveFocus();
  });

  it("ends a screen request when the browser goes back", async () => {
    await openReal("/revisar");
    act(() => navigation.go("/configuracoes/ia"));
    link.pending = true;
    chooseLink(/^Estúdio/);
    act(() => navigation.back());
    act(() => navigation.go("/estudio/nb"));
    expect(heading()).toHaveTextContent("Estúdio nb");
    expect(heading()).not.toHaveFocus();
  });

  it("gives a new note the focus, not the note that the form was covering", async () => {
    await openFirstNote();
    const response = deferred<NoteDto>();
    vi.mocked(createNote).mockReturnValueOnce(response.promise);
    chooseButton("Novo caderno");
    const button = screen.getByRole("button", { name: "Nova nota em System Design" });
    choose(button);
    expect(await noteHeading("Banco de dados")).not.toHaveFocus();
    expect(button).toHaveFocus();
    await act(async () => response.resolve(created));
    expect(await noteHeading("Criada")).toHaveFocus();
  });

  it("keeps the focus request when the plus is clicked a second time", async () => {
    await openFirstNote();
    const response = deferred<NoteDto>();
    vi.mocked(createNote).mockReturnValueOnce(response.promise);
    chooseButton("Novo caderno");
    const button = screen.getByRole("button", { name: "Nova nota em System Design" });
    choose(button);
    fireEvent.click(button);
    expect(createNote).toHaveBeenCalledOnce();
    expect(await noteHeading("Banco de dados")).not.toHaveFocus();
    expect(button).toHaveFocus();
    await act(async () => response.resolve(created));
    expect(await noteHeading("Criada")).toHaveFocus();
  });

  describe.each([
    ["/revisar", "Revisão do dia"],
    [noteHref("n1"), "Banco de dados"],
  ])("when creating a note fails on %s", (href, name) => {
    async function failCreation(interact: () => void) {
      desktop = false;
      await openReal(href);
      await noteHeading(name);
      let reject: (error: Error) => void = () => undefined;
      vi.mocked(createNote).mockReturnValueOnce(
        new Promise<NoteDto>((_resolve, fail) => (reject = fail)),
      );
      fireEvent.click(menuButton());
      chooseButton("Nova nota em System Design");
      releaseFocus();
      interact();
      await act(async () => reject(new Error("offline")));
      await nextFrame();
    }

    it("moves focus from the body to the current heading", async () => {
      await failCreation(() => undefined);
      expect(heading()).toHaveTextContent(name);
      expect(heading()).toHaveFocus();
    });

    it("does not move focus after the person does something else", async () => {
      await failCreation(() => fireEvent.pointerDown(content()));
      expect(document.body).toHaveFocus();
    });
  });

  it.each([
    ["the error", "/revisar", new Error("offline"), "System Design"],
    ["the open note", noteHref("n1"), new Error("offline"), "Banco de dados"],
    ["the next note", "/revisar", new ApiError("Not found", 404), "Banco de dados"],
  ])("moves focus from the body to %s when opening fails", async (_label, href, error, name) => {
    desktop = false;
    await openReal(href);
    await waitFor(() => expect(heading()).not.toHaveTextContent(messages.notes.loading));
    vi.mocked(fetchNote).mockRejectedValueOnce(error);
    fireEvent.click(menuButton());
    chooseButton(/^Filas/);
    releaseFocus();
    await waitFor(() => expect(workspace.error).not.toBeNull());
    await waitFor(() => expect(heading()).toHaveTextContent(name));
    expect(heading()).toHaveFocus();
  });

  describe("when a held navigation opens a note before a creation finishes", () => {
    async function finishLateCreation(isDesktop: boolean, interact: () => void) {
      desktop = isDesktop;
      await openReal("/revisar");
      const response = deferred<NoteDto>();
      vi.mocked(createNote).mockReturnValueOnce(response.promise);
      const releaseNavigation = navigation.hold();
      if (!isDesktop) fireEvent.click(menuButton());
      chooseButton(/^Filas/);
      if (!isDesktop) fireEvent.click(menuButton());
      chooseButton("Nova nota em System Design");
      if (!isDesktop) releaseFocus();
      act(() => releaseNavigation());
      await noteHeading("Filas");
      interact();
      const focused = document.activeElement;
      expect(heading()).not.toHaveFocus();
      await act(async () => response.resolve(created));
      await nextFrame();
      expect(screen.getByRole("button", { name: "Criada" })).toBeInTheDocument();
      expect(heading()).toHaveTextContent("Filas");
      expect(navigation.href()).toBe(noteHref("n2"));
      return focused;
    }

    it("moves focus from the body to the open note", async () => {
      await finishLateCreation(false, () => undefined);
      expect(heading()).toHaveFocus();
    });

    it("does not move focus after the person does something else", async () => {
      await finishLateCreation(false, () => fireEvent.pointerDown(content()));
      expect(document.body).toHaveFocus();
    });

    it("leaves focus on the sidebar button on desktop", async () => {
      const focused = await finishLateCreation(true, () => undefined);
      expect(focused).toHaveAccessibleName("Nova nota em System Design");
      expect(focused).toHaveFocus();
    });
  });

  describe("when a creation fails while another note loads", () => {
    async function failCreationWhileLoading(interact: () => void) {
      desktop = false;
      await openFirstNote();
      let resolveNote: (value: NoteDto) => void = () => undefined;
      let rejectNote: (error: Error) => void = () => undefined;
      vi.mocked(fetchNote).mockReturnValueOnce(
        new Promise<NoteDto>((resolve, reject) => {
          resolveNote = resolve;
          rejectNote = reject;
        }),
      );
      let rejectCreation: (error: Error) => void = () => undefined;
      vi.mocked(createNote).mockReturnValueOnce(
        new Promise<NoteDto>((_resolve, reject) => (rejectCreation = reject)),
      );
      fireEvent.click(menuButton());
      chooseButton(/^Filas/);
      fireEvent.click(menuButton());
      chooseButton("Nova nota em System Design");
      releaseFocus();
      interact();
      await act(async () => rejectCreation(new Error("offline")));
      await nextFrame();
      expect(workspace.loadingNote).toBe(true);
      expect(heading()).toHaveTextContent("Banco de dados");
      return { resolveNote, rejectNote };
    }

    it("waits for the other note instead of focusing the open one", async () => {
      const { resolveNote } = await failCreationWhileLoading(() => undefined);
      expect(heading()).not.toHaveFocus();
      await act(async () => resolveNote(second));
      expect(await noteHeading("Filas")).toHaveFocus();
    });

    it("focuses the open note if the other one also fails", async () => {
      const { rejectNote } = await failCreationWhileLoading(() => undefined);
      expect(heading()).not.toHaveFocus();
      await act(async () => rejectNote(new Error("offline")));
      expect(heading()).toHaveTextContent("Banco de dados");
      expect(heading()).toHaveFocus();
    });

    it("does not move focus after the person does something else", async () => {
      const { resolveNote } = await failCreationWhileLoading(() =>
        fireEvent.pointerDown(content()),
      );
      await act(async () => resolveNote(second));
      await noteHeading("Filas");
      expect(document.body).toHaveFocus();
    });
  });

  describe.each([
    ["with reduced motion", true, { opacity: "1", transform: "none" }],
    ["without reduced motion", false, { opacity: "0", transform: "translateY(8px)" }],
  ])("note animation %s", (_label, reduced, firstStyle) => {
    const animated = (
      <LazyMotion features={domAnimation}>
        <RealNotesScreen />
      </LazyMotion>
    );

    beforeEach(() => {
      motionPreference.reduced = reduced;
    });

    it.each([
      ["another screen", "/revisar"],
      ["another note", noteHref("n1")],
    ])("has the right first style when a note opens from %s", async (_from, href) => {
      const styles: { opacity: string; transform: string }[] = [];
      const recordStyle = (event: FocusEvent) => {
        const target = event.target as HTMLElement;
        if (target.tagName !== "H1" || target.textContent !== "Filas") return;
        const { opacity, transform } = target.closest<HTMLElement>("main > div")!.style;
        styles.push({ opacity, transform });
      };
      document.addEventListener("focusin", recordStyle);
      onTestFinished(() => document.removeEventListener("focusin", recordStyle));
      await open(href, animated);
      await waitFor(() => expect(heading()).not.toHaveTextContent(messages.notes.loading));
      chooseButton(/^Filas/);
      expect(await noteHeading("Filas")).toHaveFocus();
      expect(styles).toEqual([firstStyle]);
    });

    it("saves the old note once, as it closes and before the new one appears", async () => {
      await open(noteHref("n1"), animated);
      const title = await screen.findByLabelText(messages.notes.titlePlaceholder);
      const states: unknown[] = [];
      vi.mocked(updateNote).mockImplementationOnce(async (_id, values) => {
        states.push({
          selected: workspace.selectedNote?.id,
          oldMounted: title.isConnected,
          newMounted: screen.queryByRole("heading", { level: 1, name: "Filas" }) !== null,
        });
        return { ...note, ...values };
      });
      fireEvent.change(title, { target: { value: "Transações" } });
      chooseButton(/^Filas/);
      await noteHeading("Filas");
      expect(title).not.toBeInTheDocument();
      expect(states).toEqual([{ selected: "n2", oldMounted: true, newMounted: false }]);
      expect(vi.mocked(updateNote).mock.calls).toEqual([["n1", { title: "Transações", doc: {} }]]);
    });
  });

  it("waits for the closing animation before focusing the new note", async () => {
    await open(
      noteHref("n1"),
      <LazyMotion features={domAnimation}>
        <RealNotesScreen />
      </LazyMotion>,
    );
    const previous = await noteHeading("Banco de dados");
    chooseButton(/^Filas/);
    await waitFor(() => expect(workspace.selectedNote?.id).toBe("n2"));
    expect(previous).toBeInTheDocument();
    expect(previous).not.toHaveFocus();
    expect(await noteHeading("Filas")).toHaveFocus();
  });

  it("keeps the open note mounted and unsaved while another one fails to load", async () => {
    await openFirstNote();
    const title = screen.getByLabelText(messages.notes.titlePlaceholder);
    let reject: (error: Error) => void = () => undefined;
    vi.mocked(fetchNote).mockReturnValueOnce(
      new Promise<NoteDto>((_resolve, fail) => (reject = fail)),
    );
    fireEvent.change(title, { target: { value: "Transações" } });
    fireEvent.click(screen.getByRole("button", { name: "Filas" }));
    expect(workspace.loadingNote).toBe(true);
    expect(screen.getByLabelText(messages.notes.titlePlaceholder)).toBe(title);
    await act(async () => reject(new Error("offline")));
    expect(screen.getByLabelText(messages.notes.titlePlaceholder)).toBe(title);
    expect(title).toHaveValue("Transações");
    expect(updateNote).not.toHaveBeenCalled();
  });

  it("shows the new notebook form from another screen without remounting it", async () => {
    const check = deferred<Awaited<ReturnType<typeof fetchCurrentUser>>>();
    await openReal("/revisar");
    const user = await fetchCurrentUser();
    vi.mocked(fetchCurrentUser).mockReturnValueOnce(check.promise);
    chooseButton("Novo caderno");
    const field = screen.getByLabelText(messages.notebooks.nameLabel);
    await act(async () => check.resolve(user));
    expect(screen.getByLabelText(messages.notebooks.nameLabel)).toBe(field);
  });
});

describe("shell state", () => {
  it("has a plain heading while it loads", () => {
    vi.mocked(fetchCurrentUser).mockReturnValue(new Promise(() => undefined));
    renderShell("/revisar", <Screen />);
    expect(heading()).toHaveTextContent(messages.appName);
    expect(heading()).toHaveClass("sr-only");
    expect(heading()).not.toHaveAttribute("tabindex");
  });

  it("offers the real cancelOpening in a stable context value", async () => {
    const values = new Set<ReturnType<typeof useShell>>();
    function Reader() {
      values.add(useShell());
      useWorkspace();
      return null;
    }
    await open("/revisar", <Reader />);
    values.clear();
    act(() => workspace.setError("Falhou"));
    expect(values.size).toBe(1);
    expect([...values][0]!.cancelOpening).toBe(workspace.cancelOpening);
  });

  it("does not apply other updates early on desktop", async () => {
    await open();
    const toggle = screen.getByRole("button", { name: /: System Design$/ });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    let expanded: string | null = null;
    vi.mocked(createNote).mockImplementationOnce(() => {
      expanded = toggle.getAttribute("aria-expanded");
      return new Promise(() => undefined);
    });
    clickButton("Nova nota em System Design");
    expect(expanded).toBe("false");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
  });
});

describe("leaving the notes screen with text that was not saved yet", () => {
  it.each([
    ["a screen link", "the note", () => clickLink("Revisão do dia"), () => clickButton(/^Banco/)],
    ["a screen link", "the logo", () => clickLink("Revisão do dia"), () => clickLink(LOGO)],
    [
      "a screen link",
      "browser Back",
      () => clickLink("Revisão do dia"),
      () => act(() => navigation.back()),
    ],
    [
      "browser Back",
      "browser Forward",
      () => act(() => navigation.back()),
      () => act(() => navigation.forward()),
    ],
  ])(
    "saves it when leaving with %s and waits for that save when returning with %s",
    async (_leaving, _returning, leave, comeBack) => {
      let saved = note;
      vi.mocked(fetchNote).mockImplementation(async () => saved);
      const gate = deferred<void>();
      onTestFinished(() => gate.resolve());
      vi.mocked(updateNote).mockImplementationOnce(async (_id, values) => {
        await gate.promise;
        saved = { ...saved, ...values };
        return saved;
      });
      await open("/revisar", <RealNotesScreen />);
      clickButton(/^Banco/);
      const title = await screen.findByLabelText(messages.notes.titlePlaceholder);
      fireEvent.change(title, { target: { value: "Transações" } });
      expect(updateNote).not.toHaveBeenCalled();

      leave();
      expect(heading()).toHaveTextContent("Revisão do dia");
      expect(vi.mocked(updateNote).mock.calls).toEqual([["n1", { title: "Transações", doc: {} }]]);
      expect(workspace.selectedNote).toBeNull();
      expect(workspace.lastNoteId).toBe("n1");

      vi.mocked(fetchNote).mockClear();
      vi.mocked(fetchCurrentUser).mockClear();
      comeBack();
      expect(navigation.href()).toBe(noteHref("n1"));
      expect(fetchCurrentUser).toHaveBeenCalledOnce();
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(heading()).toHaveTextContent(messages.notes.loading);
      expect(screen.queryByLabelText(messages.notes.titlePlaceholder)).not.toBeInTheDocument();
      expect(fetchNote).not.toHaveBeenCalled();

      await act(async () => gate.resolve());
      expect(await screen.findByLabelText(messages.notes.titlePlaceholder)).toHaveValue(
        "Transações",
      );
      expect(fetchNote).toHaveBeenCalledOnce();
    },
  );
});

describe("opening a screen from the sidebar", () => {
  const loadingStatus = () => screen.queryByText("Carregando…");
  const sidebarLink = (name: string | RegExp) =>
    within(aside()).getByRole("link", { name, hidden: true });

  it("shows the skeleton and highlights the clicked screen while the route loads", async () => {
    await open("/");
    await waitFor(() => expect(heading()).toHaveTextContent("Banco de dados"));
    link.pending = true;
    clickLink("Revisão do dia");
    expect(sidebarLink("Revisão do dia")).toHaveAttribute("aria-current", "page");
    expect(loadingStatus()).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    const old = document.querySelector("[data-pending-screen]");
    expect(old).toHaveAttribute("hidden");
    expect(old).toHaveTextContent("Banco de dados");
  });

  it("swaps the skeleton for the arrived screen and focuses its heading", async () => {
    await open("/");
    await waitFor(() => expect(heading()).toHaveTextContent("Banco de dados"));
    link.pending = true;
    clickLink("Revisão do dia");
    act(() => navigation.go("/revisar"));
    expect(loadingStatus()).toBeNull();
    expect(document.querySelector("[data-pending-screen]")).toBeNull();
    expect(heading()).toHaveTextContent("Revisão do dia");
    expect(heading()).toHaveFocus();
    expect(sidebarLink("Revisão do dia")).toHaveAttribute("aria-current", "page");
  });

  it("hides the old title in the top bar while pending", async () => {
    await open("/revisar");
    link.pending = true;
    clickLink("Assistente de IA");
    const slot = document.querySelector<HTMLElement>("[data-topbar-title]")!;
    expect(slot).not.toBeVisible();
    expect(within(slot).getByText("Revisão do dia")).not.toBeVisible();
    act(() => navigation.go("/configuracoes/ia"));
    expect(slot).toBeVisible();
    expect(within(slot).getByText("Assistente de IA")).toBeVisible();
  });

  it("goes back to the current screen when the browser goes back", async () => {
    await open("/");
    await waitFor(() => expect(heading()).toHaveTextContent("Banco de dados"));
    link.pending = true;
    clickLink("Revisão do dia");
    act(() => window.dispatchEvent(new PopStateEvent("popstate")));
    expect(loadingStatus()).toBeNull();
    expect(heading()).toHaveTextContent("Banco de dados");
    expect(sidebarLink("Revisão do dia")).not.toHaveAttribute("aria-current");
  });

  it("replaces the pending screen when another link is clicked", async () => {
    await open("/revisar");
    link.pending = true;
    clickLink("Assistente de IA");
    clickLink(/^Estúdio/);
    expect(sidebarLink(/^Estúdio/)).toHaveAttribute("aria-current", "page");
    expect(sidebarLink("Assistente de IA")).not.toHaveAttribute("aria-current");
  });

  it("gives up after 15 seconds without a new address", async () => {
    await open("/revisar");
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    link.pending = true;
    clickLink("Assistente de IA");
    expect(loadingStatus()).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(14_999));
    expect(loadingStatus()).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(loadingStatus()).toBeNull();
    expect(heading()).toHaveTextContent("Revisão do dia");
  });

  it("covers a navigation to notes from another screen with the router held", async () => {
    await open("/revisar");
    const release = navigation.hold();
    onTestFinished(release);
    clickLink(LOGO);
    expect(loadingStatus()).toBeInTheDocument();
    expect(sidebarLink("Revisão do dia")).not.toHaveAttribute("aria-current");
  });

  it("covers selecting a note from another screen and shows it on arrival", async () => {
    await open("/revisar");
    const release = navigation.hold();
    clickButton(NOTE_ITEM);
    expect(loadingStatus()).toBeInTheDocument();
    expect(sidebarLink("Revisão do dia")).not.toHaveAttribute("aria-current");
    act(() => release());
    await waitFor(() => expect(heading()).toHaveTextContent("Banco de dados"));
    expect(loadingStatus()).toBeNull();
  });

  it.each([
    ["a notebook", () => clickButton(/^Redes/)],
    ["a new notebook", () => clickButton("Novo caderno")],
  ])("covers selecting %s from another screen", async (_name, act_) => {
    await open("/revisar");
    const release = navigation.hold();
    onTestFinished(release);
    act_();
    expect(loadingStatus()).toBeInTheDocument();
  });

  it("replaces a pending Studio with the notes screen when a note is chosen", async () => {
    await open("/revisar");
    const release = navigation.hold();
    onTestFinished(release);
    link.pending = true;
    clickLink(/^Estúdio/);
    expect(sidebarLink(/^Estúdio/)).toHaveAttribute("aria-current", "page");
    clickButton(NOTE_ITEM);
    expect(sidebarLink(/^Estúdio/)).not.toHaveAttribute("aria-current");
    expect(loadingStatus()).toBeInTheDocument();
  });

  it("hides the material panel while pending without closing it", async () => {
    await open(
      "/",
      <>
        <Screen />
        <MaterialPanel open onClose={() => undefined}>
          Material
        </MaterialPanel>
      </>,
    );
    const panel = () =>
      screen.queryByRole("complementary", { name: messages.layout.materialTitle });
    expect(panel()).toBeInTheDocument();
    link.pending = true;
    clickLink("Revisão do dia");
    expect(panel()).toBeNull();
    const hiddenPanel = document.getElementById("material-panel")!;
    expect(hiddenPanel).toHaveAttribute("hidden");
    expect(hiddenPanel).toHaveAttribute("inert");
    act(() => window.dispatchEvent(new PopStateEvent("popstate")));
    expect(panel()).toBeInTheDocument();
  });

  it("does not wait for a modified click that opens elsewhere", async () => {
    await open("/revisar");
    link.pending = true;
    fireEvent.click(screen.getByRole("link", { name: "Assistente de IA" }), { ctrlKey: true });
    expect(loadingStatus()).toBeNull();
    expect(heading()).toHaveTextContent("Revisão do dia");
  });

  it("does not wait when the clicked screen is the current one", async () => {
    await open("/revisar");
    link.pending = true;
    clickLink("Revisão do dia");
    expect(loadingStatus()).toBeNull();
    expect(heading()).toHaveTextContent("Revisão do dia");
  });

  it("does not wait when changing notes inside the notes screen", async () => {
    await open("/");
    await waitFor(() => expect(heading()).toHaveTextContent("Banco de dados"));
    clickButton(/^Redes/);
    expect(loadingStatus()).toBeNull();
  });
});
