import type { NotebookDto, NoteDto } from "@margem/shared";
import { ToastProvider } from "@margem/ui";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createNote,
  createNotebook,
  fetchCurrentUser,
  fetchNote,
  fetchNotebooks,
  updateNote,
} from "../../lib/api";
import { replacePage } from "../../lib/replace-page";
import { messages } from "../../messages/pt-br";
import { navigation } from "../../test/navigation";
import AppLayout from "./layout";
import HomePage from "./page";

interface WorkspaceProps {
  selectedNote: NoteDto | null;
  loadingNote: boolean;
  creatingNotebook: boolean;
  onCancelCreateNotebook: () => void;
  onCreateNotebook: (values: { name: string; color: "bic" }) => Promise<void>;
  onCreateNote: (notebookId: string) => Promise<void>;
  onSaveNote: (noteId: string, values: { doc: Record<string, unknown> }) => Promise<boolean>;
}
interface SidebarProps {
  onSelectNote: (notebookId: string, noteId: string) => void;
  onStartNewNotebook: () => void;
  onDeleteNote: (notebookId: string, noteId: string) => Promise<void>;
}

const workspace = vi.hoisted(() => ({ current: null as unknown }));
const sidebar = vi.hoisted(() => ({ current: null as unknown }));
const visibleNotes = vi.hoisted(() => ({ current: [] as string[] }));

vi.mock("next/navigation", () => import("../../test/navigation"));
vi.mock("../../lib/replace-page", () => ({ replacePage: vi.fn() }));
vi.mock("motion/react", () => ({
  AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
  m: {
    div: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    button: ({ children }: { children: React.ReactNode }) => <button>{children}</button>,
  },
  useIsPresent: () => true,
  useReducedMotion: () => false,
}));
vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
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
vi.mock("../../lib/use-header-height", () => ({ useHeaderHeight: vi.fn() }));
vi.mock("../../components/note-workspace", () => ({
  NoteWorkspace: (props: WorkspaceProps) => {
    workspace.current = props;
    if (props.creatingNotebook) return <input aria-label="Nome" />;
    if (props.selectedNote) visibleNotes.current.push(props.selectedNote.id);
    return <p>{JSON.stringify(props.selectedNote?.doc)}</p>;
  },
}));
vi.mock("../../components/notebook-sidebar", () => ({
  SIDEBAR_ID: "sidebar",
  NotebookSidebar: (props: SidebarProps) => {
    sidebar.current = props;
    return null;
  },
}));

beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("min-width"),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});

const now = "2026-12-01T12:00:00.000Z";
const oldDoc = { text: "old" };
const newDoc = { text: "new" };
const otherDoc = { text: "other" };

function makeNote(id: string, doc: Record<string, unknown>): NoteDto {
  return {
    id,
    notebookId: "nb1",
    authorId: "u1",
    title: id,
    doc,
    materialOpenedAt: null,
    sourceId: null,
    createdAt: now,
    updatedAt: now,
  };
}

function deferred() {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
}

const currentWorkspace = () => workspace.current as WorkspaceProps;
const save = (noteId: string, doc: Record<string, unknown>) =>
  currentWorkspace().onSaveNote(noteId, { doc });
const select = (noteId: string) => (sidebar.current as SidebarProps).onSelectNote("nb1", noteId);
const shows = (doc: Record<string, unknown>) =>
  waitFor(() => expect(screen.getByText(JSON.stringify(doc))).toBeInTheDocument());

describe("opening the notebook from the address", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const notes = [makeNote("n1", oldDoc), { ...makeNote("n2", otherDoc), notebookId: "nb2" }];
    vi.mocked(fetchCurrentUser).mockResolvedValue({
      id: "u1",
      email: "teste@margem.local",
      name: null,
      avatarUrl: null,
    });
    vi.mocked(fetchNotebooks).mockResolvedValue(
      notes.map((note) => ({
        id: note.notebookId,
        name: note.notebookId,
        color: "bic" as const,
        createdAt: now,
        updatedAt: now,
        notes: [note],
      })),
    );
    vi.mocked(fetchNote).mockImplementation(async (id) => notes.find((note) => note.id === id)!);
  });

  const openPage = () =>
    render(
      <ToastProvider>
        <AppLayout>
          <HomePage />
        </AppLayout>
      </ToastProvider>,
    );

  it.each([
    ["/?notebook=nb2", otherDoc],
    ["/?notebook=missing", oldDoc],
    ["/", oldDoc],
    ["/?note=n1&notebook=nb2", oldDoc],
    ["/#notebook=nb2", otherDoc],
    ["/#notebook=missing", oldDoc],
    ["/#note=n1&notebook=nb2", oldDoc],
  ])("opens the right note for %s", async (url, doc) => {
    navigation.reset(url);
    const view = openPage();
    if (url.includes("?")) {
      await waitFor(() => expect(replacePage).toHaveBeenCalledTimes(1));
      expect(fetchNote).not.toHaveBeenCalled();
      view.unmount();
      navigation.reset(vi.mocked(replacePage).mock.calls[0]![0]);
      openPage();
    }
    await shows(doc);
  });

  it("offers another try when a note fails to load with nothing open", async () => {
    navigation.reset("/#note=n1");
    vi.mocked(fetchNote).mockRejectedValueOnce(new Error("offline"));
    openPage();
    const retry = await screen.findByRole("button", { name: messages.notes.retry });
    const alerts = screen.getAllByRole("alert").map((alert) => alert.textContent);
    expect(alerts).toContain(messages.notes.openError);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("nb1");
    fireEvent.click(retry);
    await shows(oldDoc);
  });

  it("offers another try when the notebooks fail to load", async () => {
    navigation.reset();
    vi.mocked(fetchNotebooks).mockRejectedValueOnce(new Error("offline"));
    openPage();
    expect(await screen.findByRole("alert")).toHaveTextContent(messages.notebooks.loadError);
    fireEvent.click(screen.getByRole("button", { name: messages.notes.retry }));
    await shows(oldDoc);
  });
});

describe("reopening a note while it is being saved", () => {
  let server: Record<string, NoteDto>;
  let notebook: NotebookDto;
  let view: ReturnType<typeof render>;

  const openPage = () =>
    render(
      <ToastProvider>
        <AppLayout>
          <HomePage />
        </AppLayout>
      </ToastProvider>,
    );

  beforeEach(async () => {
    vi.clearAllMocks();
    server = { n1: makeNote("n1", oldDoc), n2: makeNote("n2", otherDoc) };
    notebook = {
      id: "nb1",
      name: "System Design",
      color: "bic",
      createdAt: now,
      updatedAt: now,
      notes: Object.values(server),
    };
    vi.mocked(fetchCurrentUser).mockResolvedValue({
      id: "u1",
      email: "teste@margem.local",
      name: null,
      avatarUrl: null,
    });
    vi.mocked(fetchNotebooks).mockResolvedValue([notebook]);
    vi.mocked(fetchNote).mockImplementation(async (id) => server[id]!);
    navigation.reset();
    view = openPage();
    await shows(oldDoc);
  });

  function holdSave() {
    const gate = deferred();
    vi.mocked(updateNote).mockImplementationOnce(async (id, values) => {
      await gate.promise;
      server[id] = { ...server[id]!, ...values };
      return server[id];
    });
    return gate;
  }

  it("waits for a save that already started, without blocking other notes", async () => {
    const gate = holdSave();
    act(() => void save("n1", newDoc));
    act(() => select("n2"));
    await shows(otherDoc);

    vi.mocked(fetchNote).mockClear();
    await act(async () => select("n1"));
    expect(fetchNote).not.toHaveBeenCalled();
    await shows(otherDoc);

    await act(async () => gate.resolve());
    await shows(newDoc);
  });

  it("loads the note again when a save starts while it is loading", async () => {
    act(() => select("n2"));
    await shows(otherDoc);

    const response = deferred();
    vi.mocked(fetchNote).mockImplementationOnce(async (id) => {
      const stale = server[id]!;
      await response.promise;
      return stale;
    });
    await act(async () => select("n1"));
    const gate = holdSave();
    act(() => void save("n1", newDoc));
    await act(async () => response.resolve());
    await shows(otherDoc);

    await act(async () => gate.resolve());
    await shows(newDoc);
  });

  it("does not return to a note that was waiting after another one is opened", async () => {
    const gate = holdSave();
    act(() => void save("n1", newDoc));
    act(() => select("n2"));
    await shows(otherDoc);
    await act(async () => select("n1"));
    await act(async () => select("n2"));

    vi.mocked(fetchNote).mockClear();
    await act(async () => gate.resolve());
    expect(fetchNote).not.toHaveBeenCalled();
    await shows(otherDoc);
  });

  it("still opens the note when the save fails", async () => {
    const gate = deferred();
    vi.mocked(updateNote).mockImplementationOnce(async () => {
      await gate.promise;
      throw new Error("offline");
    });
    act(() => void save("n1", newDoc));
    act(() => select("n2"));
    await shows(otherDoc);
    await act(async () => select("n1"));

    await act(async () => gate.resolve());
    await shows(oldDoc);
  });

  it("waits for every save when they overlap", async () => {
    const first = holdSave();
    act(() => void save("n1", newDoc));
    const second = holdSave();
    act(() => void save("n1", newDoc));
    act(() => select("n2"));
    await shows(otherDoc);

    vi.mocked(fetchNote).mockClear();
    await act(async () => select("n1"));
    await act(async () => second.resolve());
    expect(fetchNote).not.toHaveBeenCalled();

    await act(async () => first.resolve());
    await shows(newDoc);
  });

  it("waits for the save after leaving the page and coming back", async () => {
    const gate = holdSave();
    act(() => void save("n1", newDoc));
    view.unmount();
    sidebar.current = null;
    vi.mocked(fetchNote).mockClear();

    navigation.reset();
    openPage();
    await waitFor(() => expect(sidebar.current).not.toBeNull());
    expect(currentWorkspace().loadingNote).toBe(true);
    expect(fetchNote).not.toHaveBeenCalled();

    await act(async () => gate.resolve());
    await shows(newDoc);
  });

  it("stops loading when a notebook is created while a note waits", async () => {
    const gate = holdSave();
    act(() => void save("n1", newDoc));
    act(() => select("n2"));
    await shows(otherDoc);
    await act(async () => select("n1"));
    expect(currentWorkspace().loadingNote).toBe(true);

    vi.mocked(createNotebook).mockResolvedValue({ ...notebook, id: "nb2", notes: [] });
    await act(() => currentWorkspace().onCreateNotebook({ name: "Redes", color: "bic" }));
    expect(currentWorkspace().selectedNote).toBeNull();
    expect(currentWorkspace().loadingNote).toBe(false);

    await act(async () => gate.resolve());
    expect(currentWorkspace().selectedNote).toBeNull();
  });

  it("keeps a new note open when another one was waiting", async () => {
    const gate = holdSave();
    act(() => void save("n1", newDoc));
    act(() => select("n2"));
    await shows(otherDoc);
    await act(async () => select("n1"));

    const createdDoc = { text: "created" };
    vi.mocked(createNote).mockResolvedValue(makeNote("n3", createdDoc));
    await act(() => currentWorkspace().onCreateNote("nb1"));
    expect(currentWorkspace().loadingNote).toBe(false);

    await act(async () => gate.resolve());
    await shows(createdDoc);
  });

  it("keeps the form mounted when its hidden note is deleted", async () => {
    act(() => (sidebar.current as SidebarProps).onStartNewNotebook());
    const field = screen.getByRole("textbox", { name: "Nome" });
    fireEvent.change(field, { target: { value: "Redes" } });
    visibleNotes.current = [];
    await act(() => (sidebar.current as SidebarProps).onDeleteNote("nb1", "n1"));
    expect(screen.getByRole("textbox", { name: "Nome" })).toBe(field);
    expect(field).toHaveValue("Redes");
    await act(async () => currentWorkspace().onCancelCreateNotebook());
    await shows(otherDoc);
    expect(visibleNotes.current).not.toContain("n1");
  });

  it("keeps the form mounted when a notebook is created late with no note open", async () => {
    view.unmount();
    sidebar.current = null;
    const user = await fetchCurrentUser();
    vi.mocked(fetchCurrentUser)
      .mockResolvedValueOnce(user)
      .mockImplementationOnce(() => new Promise(() => undefined));
    navigation.reset();
    openPage();
    await waitFor(() => expect(sidebar.current).not.toBeNull());
    expect(currentWorkspace().selectedNote).toBeNull();
    const gate = deferred();
    vi.mocked(createNotebook).mockImplementationOnce(async () => {
      await gate.promise;
      return { ...notebook, id: "nb0", notes: [] };
    });
    act(() => (sidebar.current as SidebarProps).onStartNewNotebook());
    act(() => void currentWorkspace().onCreateNotebook({ name: "Redes", color: "bic" }));
    act(() => (sidebar.current as SidebarProps).onStartNewNotebook());
    const field = screen.getByRole("textbox", { name: "Nome" });
    fireEvent.change(field, { target: { value: "Outro" } });
    await act(async () => gate.resolve());
    expect(screen.getByRole("textbox", { name: "Nome" })).toBe(field);
    expect(field).toHaveValue("Outro");
  });
});
