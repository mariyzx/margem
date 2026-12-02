import type { AuthUser, NotebookDto, NoteDto } from "@margem/shared";
import { act, render, waitFor } from "@testing-library/react";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { navigation, router, usePathname } from "../test/navigation";

vi.mock("next/navigation", () => import("../test/navigation"));
vi.mock("./replace-page", () => ({ replacePage: vi.fn() }));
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
import { replacePage } from "./replace-page";
import { useNotesScreen, useWorkspace, WorkspaceProvider } from "./use-workspace";

type Workspace = ReturnType<typeof useWorkspace>;

const now = "2026-12-01T12:00:00.000Z";
const user: AuthUser = { id: "u1", email: "teste@margem.local", name: null, avatarUrl: null };
let current: Workspace;
let server: Record<string, NoteDto>;
let mountedDocs: unknown[];
let visibleNotes: string[];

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
  const { selectedNote, creatingNotebook } = useWorkspace();
  if (selectedNote) {
    mountedDocs.push(selectedNote.doc);
    if (!creatingNotebook) visibleNotes.push(selectedNote.id);
  }
  return null;
}

function Screens() {
  current = useWorkspace();
  const pathname = usePathname();
  if (current.status !== "ready") return null;
  return pathname === "/" ? <Notes /> : null;
}

function renderWorkspace() {
  return render(
    <WorkspaceProvider>
      <Screens />
    </WorkspaceProvider>,
  );
}

async function open(href = "/") {
  navigation.reset(href);
  const view = renderWorkspace();
  await waitFor(() => expect(current.status).not.toBe("loading"));
  await act(async () => undefined);
  return view;
}

const go = (href: string) => act(async () => navigation.go(href));
const isOpen = (id: string) => waitFor(() => expect(current.selectedNote?.id).toBe(id));

async function openFirst() {
  const view = await open();
  await isOpen("n1");
  return view;
}

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function holdFetch() {
  const response = deferred<NoteDto>();
  let requested = false;
  vi.mocked(fetchNote).mockImplementationOnce(() => {
    requested = true;
    return response.promise;
  });
  return { ...response, isRequested: () => waitFor(() => expect(requested).toBe(true)) };
}

let heldSaves: (() => void)[] = [];

function holdSave() {
  const gate = deferred();
  heldSaves.push(() => gate.resolve());
  vi.mocked(updateNote).mockImplementationOnce(async (id, values) => {
    await gate.promise;
    server[id] = { ...server[id]!, ...values } as NoteDto;
    return server[id];
  });
  return gate;
}

function holdDelete() {
  const gate = deferred();
  vi.mocked(deleteNote).mockImplementationOnce(() => gate.promise);
  return gate;
}

function holdCheck() {
  const check = deferred<AuthUser | null>();
  vi.mocked(fetchCurrentUser).mockImplementationOnce(() => check.promise);
  return check;
}

beforeEach(() => {
  vi.resetAllMocks();
  mountedDocs = [];
  visibleNotes = [];
  server = {
    n1: makeNote("n1", "nb1"),
    n2: makeNote("n2", "nb1"),
    b1: makeNote("b1", "nb2"),
    old: makeNote("old", "nb2"),
  };
  vi.mocked(fetchCurrentUser).mockResolvedValue(user);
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

afterEach(async () => {
  await act(async () => heldSaves.forEach((finish) => finish()));
  heldSaves = [];
});

describe("action identity", () => {
  it("keeps createNote and deleteNote stable across a re-render", async () => {
    const view = await openFirst();
    const { createNote: create, deleteNote: remove } = current;
    view.rerender(
      <WorkspaceProvider>
        <Screens />
      </WorkspaceProvider>,
    );
    expect(current.createNote).toBe(create);
    expect(current.deleteNote).toBe(remove);
  });
});

describe("opening from the address", () => {
  it.each([
    ["/", "n1", "nb1"],
    ["/#notebook=nb2", "b1", "nb2"],
    ["/#notebook=missing", "n1", "nb1"],
    ["/#note=old", "old", "nb2"],
    ["/#note=n2&notebook=nb2", "n2", "nb1"],
  ])("opens %s", async (href, noteId, notebookId) => {
    await open(href);
    await isOpen(noteId);
    expect(current.currentNotebookId).toBe(notebookId);
    expect(navigation.href()).toBe(`/#note=${noteId}`);
    expect(navigation.entries()).toHaveLength(1);
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("follows address changes while it stays mounted", async () => {
    await openFirst();
    await go("/revisar");
    expect(current.selectedNote).toBeNull();
    await go("/#note=old");
    await isOpen("old");
    await go("/#note=n2");
    await isOpen("n2");
  });

  it("opens an empty notebook but still remembers the last note", async () => {
    await openFirst();
    await go("/#notebook=empty");
    expect(current.selectedNote).toBeNull();
    expect(current.loadingNote).toBe(false);
    expect(current.currentNotebookId).toBe("empty");
    expect(current.lastNoteId).toBe("n1");
    await go("/");
    await isOpen("n1");
  });

  it("falls back once when the note does not exist", async () => {
    await open("/#note=missing");
    await isOpen("n1");
    expect(current.error).toBe(messages.notes.notFound);
    expect(fetchNote).toHaveBeenCalledTimes(2);
    expect(navigation.entries()).toEqual(["/#note=n1"]);
    expect(router.replace).not.toHaveBeenCalled();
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
    await openFirst();
    vi.mocked(fetchNote).mockRejectedValueOnce(new Error("offline"));
    await go("/#note=n2");
    await waitFor(() => expect(current.error).toBe(messages.notes.openError));
    expect(current.selectedNote?.id).toBe("n1");
    expect(navigation.href()).toBe("/#note=n1");
    expect(navigation.entries()).toEqual(["/#note=n1", "/#note=n1"]);
    expect(router.replace).not.toHaveBeenCalled();
    await go("/#note=n2");
    await isOpen("n2");
  });

  it("offers another try when nothing is open", async () => {
    vi.mocked(fetchNote).mockRejectedValueOnce(new Error("offline"));
    await open("/#note=n2");
    await waitFor(() => expect(current.noteFailed).toBe(true));
    expect(current.loadingNote).toBe(false);
    act(() => current.retryNote());
    await isOpen("n2");
    expect(current.noteFailed).toBe(false);
  });

  it("ignores old responses after another note or screen is chosen", async () => {
    await openFirst();
    const slow = holdFetch();
    await go("/#note=n2");
    await slow.isRequested();
    await go("/#note=b1");
    await isOpen("b1");
    const second = holdFetch();
    await go("/#note=n2");
    await second.isRequested();
    await go("/revisar");
    await act(async () => {
      slow.resolve(server.n2!);
      second.resolve(server.n2!);
    });
    expect(navigation.href()).toBe("/revisar");
    expect(current.selectedNote).toBeNull();
    expect(current.lastNoteId).toBe("b1");
  });

  it("opens the note once for popstate and hashchange", async () => {
    await openFirst();
    vi.mocked(fetchNote).mockClear();
    const slow = holdFetch();
    await go("/#note=n2");
    expect(fetchNote).toHaveBeenCalledTimes(1);
    await act(async () => void window.dispatchEvent(new HashChangeEvent("hashchange")));
    await act(async () => slow.resolve(server.n2!));
    await isOpen("n2");
    expect(fetchNote).toHaveBeenCalledTimes(1);
  });

  it("follows a manual hashchange without popstate", async () => {
    await openFirst();
    await act(async () => {
      window.history.pushState(null, "", "/#note=b1");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await isOpen("b1");
  });

  it("ignores an old response as soon as the browser goes back", async () => {
    await openFirst();
    act(() => current.goToNote("n2"));
    await isOpen("n2");
    const slow = holdFetch();
    act(() => current.goToNote("b1"));
    await slow.isRequested();
    const release = navigation.hold();
    act(() => navigation.back());
    await act(async () => slow.resolve(server.b1!));
    expect(navigation.entries()).toEqual(["/#note=n1", "/#note=n2", "/#note=b1"]);
    expect(navigation.href()).toBe("/#note=n2");
    expect(current.selectedNote?.id).toBe("n2");
    act(release);
  });

  it("resumes a note when the browser goes forward before the screen changes", async () => {
    await open("/revisar");
    const slow = holdFetch();
    await go("/#note=n2");
    await slow.isRequested();
    const release = navigation.hold();
    act(() => navigation.back());
    await act(async () => slow.resolve(server.n2!));
    expect(navigation.href()).toBe("/revisar");
    expect(current.selectedNote).toBeNull();
    act(() => navigation.forward());
    await isOpen("n2");
    expect(navigation.entries()).toEqual(["/revisar", "/#note=n2"]);
    act(release);
    expect(current.selectedNote?.id).toBe("n2");
  });

  it("resumes a note when a link is clicked between back and forward", async () => {
    await open("/revisar");
    const slow = holdFetch();
    await go("/#note=n2");
    await slow.isRequested();
    const release = navigation.hold();
    act(() => navigation.back());
    act(() => current.cancelOpening());
    await act(async () => navigation.forward());
    await isOpen("n2");
    expect(current.loadingNote).toBe(false);
    expect(navigation.entries()).toEqual(["/revisar", "/#note=n2"]);
    await act(async () => slow.resolve(server.n2!));
    act(release);
    expect(current.selectedNote?.id).toBe("n2");
  });

  it("uses the router for a choice made while the browser leaves the notes", async () => {
    await open("/revisar");
    await go("/");
    await isOpen("n1");
    const release = navigation.hold();
    act(() => navigation.back());
    act(() => current.goToNote("n2"));
    expect(router.push).toHaveBeenCalledWith("/#note=n2", { scroll: false });
    act(release);
    await isOpen("n2");
  });

  it("opens one note in Strict Mode", async () => {
    navigation.reset("/#note=n2");
    render(
      <React.StrictMode>
        <WorkspaceProvider>
          <Screens />
        </WorkspaceProvider>
      </React.StrictMode>,
    );
    await isOpen("n2");
    expect(fetchNote).toHaveBeenCalledTimes(1);
    expect(current.loadingNote).toBe(false);
  });
});

describe("old query addresses", () => {
  it.each([
    ["/?note=n2", "/#note=n2"],
    ["/?notebook=nb2", "/#notebook=nb2"],
    ["/?note=n2&notebook=nb2", "/#note=n2"],
    ["/?note=n2#notebook=nb2", "/#notebook=nb2"],
    ["/?note=n2#other", "/#note=n2"],
  ])("replaces %s before opening a note", async (href, expected) => {
    await open(href);
    await waitFor(() => expect(replacePage).toHaveBeenCalledTimes(1));
    expect(replacePage).toHaveBeenCalledWith(expected);
    expect(fetchNote).not.toHaveBeenCalled();
    expect(current.selectedNote).toBeNull();
    expect(navigation.href()).toBe(href);
    expect(router.replace).not.toHaveBeenCalled();
  });

  async function waitOnOldAddress() {
    await openFirst();
    const first = holdSave();
    act(() => void current.saveNote("n1", { title: "one" }));
    await go("/revisar");
    vi.mocked(fetchNote).mockClear();
    await go("/?note=b1");
    return first;
  }

  it("waits for every save, including one that starts during the wait", async () => {
    const first = await waitOnOldAddress();
    const second = holdSave();
    act(() => void current.saveNote("n2", { title: "two" }));
    await act(async () => first.resolve());
    expect(replacePage).not.toHaveBeenCalled();
    await act(async () => second.resolve());
    expect(replacePage).toHaveBeenCalledTimes(1);
    expect(replacePage).toHaveBeenCalledWith("/#note=b1");
    expect(fetchNote).not.toHaveBeenCalled();
  });

  it("waits for an older save after a newer one finishes", async () => {
    await openFirst();
    const older = holdSave();
    act(() => void current.saveNote("n1", { title: "one" }));
    const newer = holdSave();
    act(() => void current.saveNote("n2", { title: "two" }));
    await go("/revisar");
    await go("/?note=b1");
    await act(async () => newer.resolve());
    expect(replacePage).not.toHaveBeenCalled();
    await act(async () => older.resolve());
    expect(replacePage).toHaveBeenCalledTimes(1);
    expect(replacePage).toHaveBeenCalledWith("/#note=b1");
  });

  it("waits for a save from a workspace that unmounted", async () => {
    const view = await openFirst();
    const gate = holdSave();
    act(() => void current.saveNote("n1", { title: "one" }));
    view.unmount();
    await open("/?note=b1");
    expect(current.status).toBe("ready");
    expect(current.loadingNote).toBe(true);
    expect(replacePage).not.toHaveBeenCalled();
    await act(async () => gate.resolve());
    expect(replacePage).toHaveBeenCalledTimes(1);
    expect(replacePage).toHaveBeenCalledWith("/#note=b1");
  });

  it("still replaces the address when a save fails", async () => {
    await openFirst();
    const gate = deferred<NoteDto>();
    heldSaves.push(() => gate.resolve(server.n1!));
    vi.mocked(updateNote).mockImplementationOnce(() => gate.promise);
    act(() => void current.saveNote("n1", { title: "one" }));
    await go("/revisar");
    await go("/?note=b1");
    expect(replacePage).not.toHaveBeenCalled();
    await act(async () => gate.reject(new Error("offline")));
    expect(replacePage).toHaveBeenCalledTimes(1);
  });

  it.each(["leaving", "clicking a link to another screen"])(
    "cancels the replacement when %s",
    async (action) => {
      const gate = await waitOnOldAddress();
      if (action === "leaving") await go("/revisar");
      else act(() => current.cancelOpening());
      await act(async () => gate.resolve());
      expect(replacePage).not.toHaveBeenCalled();
    },
  );

  it("uses a choice made during the wait, without opening a note", async () => {
    const gate = await waitOnOldAddress();
    act(() => current.goToNote("n2"));
    expect(navigation.href()).toBe("/?note=b1");
    await act(async () => gate.resolve());
    expect(replacePage).toHaveBeenCalledTimes(1);
    expect(replacePage).toHaveBeenCalledWith("/#note=n2");
    expect(fetchNote).not.toHaveBeenCalled();
  });

  it("waits until the form closes", async () => {
    const gate = await waitOnOldAddress();
    act(() => current.startNewNotebook());
    await act(async () => gate.resolve());
    expect(replacePage).not.toHaveBeenCalled();
    await act(async () => current.cancelNewNotebook());
    expect(replacePage).toHaveBeenCalledTimes(1);
  });

  it("starts a normal visit if the query goes away during the wait", async () => {
    const gate = await waitOnOldAddress();
    await go("/#note=n2");
    await isOpen("n2");
    await act(async () => gate.resolve());
    expect(replacePage).not.toHaveBeenCalled();
  });

  it("does not reload over an open note", async () => {
    await openFirst();
    await go("/?note=n2");
    await isOpen("n2");
    expect(replacePage).not.toHaveBeenCalled();
    expect(navigation.entries()).toEqual(["/#note=n1", "/#note=n2"]);
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe("changing the address without the router", () => {
  it("adds one entry when a note or notebook is chosen", async () => {
    await openFirst();
    act(() => current.goToNote("n2"));
    await isOpen("n2");
    expect(navigation.entries()).toEqual(["/#note=n1", "/#note=n2"]);
    act(() => current.goToNotebook("nb2"));
    await isOpen("b1");
    expect(navigation.entries()).toEqual(["/#note=n1", "/#note=n2", "/#note=b1"]);
    act(() => current.goToNotebook("empty"));
    expect(navigation.href()).toBe("/#notebook=empty");
    expect(navigation.entries()).toHaveLength(4);
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("adds one entry when a note is created and mounts it at once", async () => {
    await openFirst();
    vi.mocked(createNote).mockResolvedValue(makeNote("n3", "nb1", "created"));
    vi.mocked(fetchNote).mockClear();
    await act(() => current.createNote("nb1"));
    expect(current.selectedNote?.id).toBe("n3");
    expect(fetchNote).not.toHaveBeenCalled();
    expect(navigation.entries()).toEqual(["/#note=n1", "/#note=n3"]);
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it.each([
    ["from a note", "/", "/#note=n1"],
    ["from an empty notebook", "/#notebook=empty", "/#note=n1"],
  ])("goes to the last note %s", async (_name, href, expected) => {
    await openFirst();
    if (href !== "/") act(() => current.goToNotebook("empty"));
    act(() => current.goToLastNote());
    await isOpen("n1");
    expect(navigation.href()).toBe(expected);
    expect(navigation.entries()).toHaveLength(href === "/" ? 1 : 3);
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("goes to the default note on the notes screen when there is no last note", async () => {
    await open("/#notebook=empty");
    await waitFor(() => expect(current.loadingNote).toBe(false));
    act(() => current.goToLastNote());
    await isOpen("n1");
    expect(navigation.entries()).toEqual(["/#notebook=empty", "/#note=n1"]);
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("closes the form when going to the last note", async () => {
    await openFirst();
    act(() => current.startNewNotebook());
    act(() => current.goToLastNote());
    expect(current.creatingNotebook).toBe(false);
    expect(current.selectedNote?.id).toBe("n1");
    expect(navigation.entries()).toEqual(["/#note=n1"]);
  });

  it("uses the router without scrolling from another screen", async () => {
    await open("/revisar");
    await act(async () => current.goToLastNote());
    expect(router.push).toHaveBeenLastCalledWith("/", { scroll: false });
    await isOpen("n1");
    await go("/revisar");
    await act(async () => current.goToLastNote());
    expect(router.push).toHaveBeenLastCalledWith("/#note=n1", { scroll: false });
    await go("/revisar");
    await act(async () => current.goToNote("n2"));
    expect(router.push).toHaveBeenLastCalledWith("/#note=n2", { scroll: false });
    await go("/revisar");
    await act(async () => current.goToNotebook("nb2"));
    expect(router.push).toHaveBeenLastCalledWith("/#notebook=nb2", { scroll: false });
    await isOpen("b1");
    await go("/revisar");
    vi.mocked(createNote).mockResolvedValue(makeNote("n3", "nb1"));
    await act(() => current.createNote("nb1"));
    expect(router.push).toHaveBeenLastCalledWith("/#note=n3", { scroll: false });
    expect(router.push).toHaveBeenCalledTimes(5);
  });
});

describe("saving while changing screens", () => {
  it.each(["/estudio/nb1", "/revisar", "/configuracoes/ia"])(
    "never mounts older text after visiting %s",
    async (screen) => {
      await openFirst();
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
    await openFirst();
    await go("/revisar");
    const response = deferred();
    vi.mocked(fetchNote).mockImplementationOnce(async (id) => {
      const stale = server[id]!;
      await response.promise;
      return stale;
    });
    mountedDocs = [];
    vi.mocked(fetchNote).mockClear();
    await go("/");
    await waitFor(() => expect(fetchNote).toHaveBeenCalledTimes(1));
    const gate = holdSave();
    act(() => void current.saveNote("n1", { doc: { text: "new" } }));
    await act(async () => response.resolve());
    expect(current.selectedNote).toBeNull();
    await act(async () => gate.resolve());
    await isOpen("n1");
    for (const doc of mountedDocs) expect(doc).toEqual({ text: "new" });
  });

  it("waits for overlapping saves and one that fails after leaving", async () => {
    await openFirst();
    const first = holdSave();
    act(() => void current.saveNote("n1", { doc: { text: "new" } }));
    const second = deferred<NoteDto>();
    heldSaves.push(() => second.resolve(server.n1!));
    vi.mocked(updateNote).mockImplementationOnce(() => second.promise);
    act(() => void current.saveNote("n1", { title: "x" }));
    await go("/revisar");
    vi.mocked(fetchNote).mockClear();
    mountedDocs = [];
    await go("/");
    await act(async () => second.reject(new Error("offline")));
    expect(current.error).toBe(messages.notes.saveError);
    expect(fetchNote).not.toHaveBeenCalled();
    await act(async () => first.resolve());
    await isOpen("n1");
    for (const doc of mountedDocs) expect(doc).toEqual({ text: "new" });
  });

  it("updates only the title when a save finishes on another screen", async () => {
    await openFirst();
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
    await openFirst();
    await go("/estudio/nb2");
    act(() => current.visitNotebook("nb2"));
    expect(current.currentNotebookId).toBe("nb2");
    expect(current.lastNoteId).toBe("n1");
    act(() => current.visitNotebook("missing"));
    expect(current.currentNotebookId).toBe("nb2");
  });

  it("fetches a created note before mounting it", async () => {
    await openFirst();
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

  it.each(["back", "forward"] as const)(
    "does not override going %s when a note is created late on another screen",
    async (direction) => {
      await open("/estudio/nb1");
      await go("/revisar");
      if (direction === "forward") await act(async () => navigation.back());
      const created = deferred<NoteDto>();
      vi.mocked(createNote).mockImplementationOnce(() => created.promise);
      act(() => void current.createNote("nb1"));
      const release = navigation.hold();
      act(() => navigation[direction]());
      await act(async () => created.resolve(makeNote("n3", "nb1")));
      expect(router.push).not.toHaveBeenCalled();
      expect(navigation.href()).toBe(direction === "back" ? "/estudio/nb1" : "/revisar");
      expect(current.notebooks[0]?.notes?.[0]?.id).toBe("n3");
      act(release);
    },
  );

  it("does not navigate when a note is created after the workspace unmounts", async () => {
    const view = await open("/revisar");
    const created = deferred<NoteDto>();
    vi.mocked(createNote).mockImplementationOnce(() => created.promise);
    act(() => void current.createNote("nb1"));
    view.unmount();
    await act(async () => created.resolve(makeNote("n3", "nb1")));
    expect(router.push).not.toHaveBeenCalled();
  });

  it("forgets a deleted last note without changing screens", async () => {
    await openFirst();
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
    await openFirst();
    await act(() => current.deleteNote("nb1", "n1"));
    await isOpen("n2");
    expect(navigation.entries()).toEqual(["/#note=n2"]);
    await act(() => current.deleteNote("nb1", "n2"));
    expect(navigation.href()).toBe("/#notebook=nb1");
    expect(navigation.entries()).toHaveLength(1);
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(current.selectedNote).toBeNull();
    expect(current.loadingNote).toBe(false);
  });

  it("keeps the new notebook form until it is cancelled", async () => {
    await openFirst();
    await go("/revisar");
    vi.mocked(fetchNote).mockClear();
    await act(async () => current.startNewNotebook());
    expect(navigation.href()).toBe("/");
    expect(router.push).toHaveBeenLastCalledWith("/", { scroll: false });
    expect(current.creatingNotebook).toBe(true);
    expect(fetchNote).not.toHaveBeenCalled();
    await act(async () => current.cancelNewNotebook());
    expect(current.creatingNotebook).toBe(false);
    await isOpen("n1");
  });

  it("pauses a note that is loading while the form is open", async () => {
    await openFirst();
    const slow = holdFetch();
    await go("/#note=n2");
    await slow.isRequested();
    act(() => current.startNewNotebook());
    await act(async () => slow.resolve(server.n2!));
    expect(current.selectedNote?.id).toBe("n1");
    expect(current.creatingNotebook).toBe(true);
    await act(async () => current.cancelNewNotebook());
    await isOpen("n2");
  });

  it("opens a new notebook", async () => {
    await openFirst();
    await act(async () => current.startNewNotebook());
    vi.mocked(createNotebook).mockResolvedValue(makeNotebook("new", []));
    await act(() => current.createNotebook({ name: "Redes", color: "bic" }));
    expect(navigation.href()).toBe("/#notebook=new");
    expect(navigation.entries()).toEqual(["/#note=n1", "/#notebook=new"]);
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(current.currentNotebookId).toBe("new");
    expect(current.creatingNotebook).toBe(false);
    expect(current.selectedNote).toBeNull();
  });
});

describe("choices, late results and the form", () => {
  it("ignores an old response after a new choice, before its address reaches the app", async () => {
    await open("/#notebook=empty");
    await waitFor(() => expect(current.loadingNote).toBe(false));
    const slow = holdFetch();
    act(() => current.goToNote("n2"));
    await slow.isRequested();
    const release = navigation.hold();
    const next = holdFetch();
    act(() => current.goToNote("b1"));
    await next.isRequested();
    await act(async () => slow.resolve(server.n2!));
    expect(current.selectedNote).toBeNull();
    expect(navigation.href()).toBe("/#note=b1");
    act(release);
    await act(async () => next.resolve(server.b1!));
    await isOpen("b1");
  });

  it.each(["note", "notebook"])(
    "keeps the current note when it is chosen again before a late %s",
    async (kind) => {
      await openFirst();
      const note = deferred<NoteDto>();
      const notebook = deferred<NotebookDto>();
      vi.mocked(createNote).mockImplementationOnce(() => note.promise);
      vi.mocked(createNotebook).mockImplementationOnce(() => notebook.promise);
      if (kind === "note") act(() => void current.createNote("nb1"));
      else act(() => void current.createNotebook({ name: "Redes", color: "bic" }));
      act(() => current.goToNote("n1"));
      await act(async () => {
        note.resolve(makeNote("n3", "nb1"));
        notebook.resolve(makeNotebook("new", []));
      });
      expect(current.selectedNote?.id).toBe("n1");
      expect(navigation.entries()).toEqual(["/#note=n1"]);
    },
  );

  it("keeps the form open when a note is created late", async () => {
    await openFirst();
    const created = deferred<NoteDto>();
    vi.mocked(createNote).mockImplementationOnce(() => created.promise);
    act(() => void current.createNote("nb1"));
    act(() => current.startNewNotebook());
    await act(async () => created.resolve(makeNote("n3", "nb1")));
    expect(current.creatingNotebook).toBe(true);
    expect(current.selectedNote?.id).toBe("n1");
    expect(navigation.href()).toBe("/#note=n1");
  });

  it("keeps the form when an address the app requested arrives late", async () => {
    await openFirst();
    const slow = holdFetch();
    act(() => current.goToNote("n2"));
    await slow.isRequested();
    act(() => current.startNewNotebook());
    await act(async () => {
      window.dispatchEvent(new PopStateEvent("popstate"));
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      slow.resolve(server.n2!);
    });
    expect(current.creatingNotebook).toBe(true);
    await act(async () => current.cancelNewNotebook());
    await isOpen("n2");
  });

  it("never shows a note deleted under the form", async () => {
    await openFirst();
    const gate = holdDelete();
    act(() => void current.deleteNote("nb1", "n1"));
    act(() => current.startNewNotebook());
    visibleNotes = [];
    vi.mocked(fetchNote).mockClear();
    await act(async () => gate.resolve());
    expect(current.selectedNote?.id).toBe("n1");
    expect(current.creatingNotebook).toBe(true);
    await act(async () => current.cancelNewNotebook());
    await isOpen("n2");
    expect(visibleNotes).not.toContain("n1");
    expect(fetchNote).not.toHaveBeenCalledWith("n1");
  });

  it("drops a note deleted under the form before another one loads", async () => {
    await openFirst();
    act(() => current.startNewNotebook());
    await act(() => current.deleteNote("nb1", "n1"));
    visibleNotes = [];
    const slow = holdFetch();
    act(() => current.goToNote("b1"));
    expect(current.selectedNote).toBeNull();
    expect(current.loadingNote).toBe(true);
    await act(async () => slow.resolve(server.b1!));
    await isOpen("b1");
    expect(visibleNotes).not.toContain("n1");
  });

  it("skips every note deleted under the form", async () => {
    server.n3 = makeNote("n3", "nb1");
    vi.mocked(fetchNotebooks).mockResolvedValue([
      makeNotebook("nb1", [server.n1!, server.n2!, server.n3]),
    ]);
    await open("/#note=n1");
    await isOpen("n1");
    act(() => current.startNewNotebook());
    await act(() => current.deleteNote("nb1", "n1"));
    await act(() => current.deleteNote("nb1", "n2"));
    vi.mocked(fetchNote).mockClear();
    await act(async () => current.cancelNewNotebook());
    await isOpen("n3");
    expect(vi.mocked(fetchNote).mock.calls).toEqual([["n3"]]);
  });

  it("does not request a missing note again when its fallback fails", async () => {
    vi.mocked(fetchNote)
      .mockRejectedValueOnce(new ApiError("missing", 404))
      .mockRejectedValueOnce(new Error("offline"));
    await open("/#note=missing");
    await waitFor(() => expect(current.noteFailed).toBe(true));
    vi.mocked(fetchNote).mockClear();
    await act(async () => current.retryNote());
    await isOpen("n1");
    expect(vi.mocked(fetchNote).mock.calls).toEqual([["n1"]]);
  });

  it("does not request a deleted note again when the next one fails", async () => {
    await open("/#note=n1");
    await isOpen("n1");
    vi.mocked(fetchNote).mockRejectedValueOnce(new Error("offline"));
    await act(() => current.deleteNote("nb1", "n1"));
    await waitFor(() => expect(current.noteFailed).toBe(true));
    vi.mocked(fetchNote).mockClear();
    await act(async () => current.retryNote());
    await isOpen("n2");
    expect(vi.mocked(fetchNote).mock.calls).toEqual([["n2"]]);
  });

  it("does not request a missing note again when the form closes", async () => {
    await open("/#note=missing");
    await isOpen("n1");
    const slow = holdFetch();
    await go("/#note=missing");
    await slow.isRequested();
    act(() => current.startNewNotebook());
    await act(async () => slow.reject(new Error("offline")));
    vi.mocked(fetchNote).mockClear();
    await act(async () => current.cancelNewNotebook());
    await isOpen("n1");
    expect(fetchNote).not.toHaveBeenCalled();
    expect(navigation.href()).toBe("/#note=n1");
  });

  it("falls back when a note is deleted while it loads", async () => {
    await openFirst();
    const slow = holdFetch();
    act(() => current.goToNote("n2"));
    await slow.isRequested();
    await act(() => current.deleteNote("nb1", "n2"));
    await act(async () => slow.resolve(server.n2!));
    expect(current.selectedNote?.id).toBe("n1");
    expect(current.error).toBe(messages.notes.notFound);
    expect(current.loadingNote).toBe(false);
    expect(navigation.href()).toBe("/#note=n1");
  });

  it("resumes a paused note when creating another one fails", async () => {
    const slow = holdFetch();
    await open("/#note=n2");
    await slow.isRequested();
    act(() => current.startNewNotebook());
    await act(async () => slow.resolve(server.n2!));
    vi.mocked(createNote).mockRejectedValueOnce(new Error("offline"));
    await act(() => current.createNote("nb1"));
    await isOpen("n2");
    expect(current.error).toBe(messages.notes.saveError);
    expect(current.loadingNote).toBe(false);
  });
});

describe("cancelling an opening", () => {
  it("keeps the open note and ignores the late response", async () => {
    await openFirst();
    const slow = holdFetch();
    act(() => current.goToNote("n2"));
    await slow.isRequested();
    act(() => current.cancelOpening());
    expect(current.loadingNote).toBe(false);
    await act(async () => slow.resolve(server.n2!));
    expect(current.selectedNote?.id).toBe("n1");
    expect(current.lastNoteId).toBe("n1");
    expect(navigation.href()).toBe("/#note=n2");
    act(() => current.goToNote("n2"));
    await isOpen("n2");
    expect(navigation.entries()).toEqual(["/#note=n1", "/#note=n2"]);
  });

  it("ignores the late response with nothing open, then opens the note again", async () => {
    const slow = holdFetch();
    await open("/#notebook=nb1");
    await slow.isRequested();
    act(() => current.cancelOpening());
    await act(async () => slow.resolve(server.n1!));
    expect(current.selectedNote).toBeNull();
    expect(current.lastNoteId).toBeNull();
    expect(navigation.entries()).toEqual(["/#notebook=nb1"]);
    act(() => current.goToNote("n1"));
    await isOpen("n1");
  });

  it.each(["note", "notebook"])("does not open a late %s", async (kind) => {
    await openFirst();
    const note = deferred<NoteDto>();
    const notebook = deferred<NotebookDto>();
    vi.mocked(createNote).mockImplementationOnce(() => note.promise);
    vi.mocked(createNotebook).mockImplementationOnce(() => notebook.promise);
    if (kind === "note") act(() => void current.createNote("nb1"));
    else {
      act(() => current.startNewNotebook());
      act(() => void current.createNotebook({ name: "Redes", color: "bic" }));
    }
    act(() => current.cancelOpening());
    await act(async () => {
      note.resolve(makeNote("n3", "nb1"));
      notebook.resolve(makeNotebook("new", []));
    });
    expect(navigation.entries()).toEqual(["/#note=n1"]);
    expect(current.selectedNote?.id).toBe("n1");
    expect(current.creatingNotebook).toBe(kind === "notebook");
  });

  it("offers another try when a late deletion leaves nothing open", async () => {
    await openFirst();
    const gate = holdDelete();
    act(() => void current.deleteNote("nb1", "n1"));
    act(() => current.cancelOpening());
    await act(async () => gate.resolve());
    expect(navigation.href()).toBe("/#note=n1");
    expect(current.selectedNote).toBeNull();
    expect(current.loadingNote).toBe(false);
    expect(current.noteFailed).toBe(true);
    vi.mocked(fetchNote).mockClear();
    await act(async () => current.retryNote());
    await isOpen("n2");
    expect(vi.mocked(fetchNote).mock.calls).toEqual([["n2"]]);
    expect(navigation.entries()).toEqual(["/#note=n2"]);
  });

  it("offers another try when the cancelled note is deleted", async () => {
    const slow = holdFetch();
    await open("/#note=n2");
    await slow.isRequested();
    act(() => current.cancelOpening());
    await act(() => current.deleteNote("nb1", "n2"));
    await act(async () => slow.resolve(server.n2!));
    expect(current.loadingNote).toBe(false);
    expect(current.noteFailed).toBe(true);
    expect(navigation.href()).toBe("/#note=n2");
    await act(async () => current.retryNote());
    await isOpen("n1");
  });

  it("still lets the person cancel the form", async () => {
    const slow = holdFetch();
    await open("/#note=n2");
    await slow.isRequested();
    act(() => current.startNewNotebook());
    act(() => current.cancelOpening());
    await act(async () => slow.resolve(server.n2!));
    expect(current.selectedNote).toBeNull();
    await act(async () => current.cancelNewNotebook());
    await isOpen("n2");
  });
});

describe("checking the session on each visit", () => {
  async function visitWithSlowCheck(href = "/") {
    await openFirst();
    await go("/revisar");
    const check = holdCheck();
    vi.mocked(fetchNote).mockClear();
    mountedDocs = [];
    await go(href);
    return check;
  }

  it("waits for the check before opening a note", async () => {
    const check = await visitWithSlowCheck();
    expect(current.loadingNote).toBe(true);
    expect(fetchNote).not.toHaveBeenCalled();
    expect(mountedDocs).toEqual([]);
    await act(async () => check.resolve(user));
    await isOpen("n1");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it.each(["no session", "a failed check"])("goes to sign in after %s", async (result) => {
    const check = await visitWithSlowCheck();
    await act(async () => {
      if (result === "no session") check.resolve(null);
      else check.reject(new Error("offline"));
    });
    expect(navigation.href()).toBe("/entrar");
    expect(fetchNote).not.toHaveBeenCalled();
    expect(mountedDocs).toEqual([]);
  });

  it("opens the last choice made during the check", async () => {
    const check = await visitWithSlowCheck();
    act(() => current.goToNote("n2"));
    act(() => current.goToNote("b1"));
    expect(fetchNote).not.toHaveBeenCalled();
    await act(async () => check.resolve(user));
    await isOpen("b1");
    expect(vi.mocked(fetchNote).mock.calls).toEqual([["b1"]]);
  });

  it("fetches a note created during the check", async () => {
    const check = await visitWithSlowCheck();
    server.n3 = makeNote("n3", "nb1", "server");
    vi.mocked(createNote).mockResolvedValue(makeNote("n3", "nb1", "created"));
    await act(() => current.createNote("nb1"));
    expect(current.selectedNote).toBeNull();
    await act(async () => check.resolve(user));
    await isOpen("n3");
    expect(mountedDocs).not.toContainEqual({ text: "created" });
  });

  it.each(["opens", "signs out"])("ignores an old check that %s", async (result) => {
    const old = await visitWithSlowCheck();
    await go("/revisar");
    const next = holdCheck();
    await go("/");
    await act(async () => old.resolve(result === "opens" ? user : null));
    expect(fetchNote).not.toHaveBeenCalled();
    expect(current.selectedNote).toBeNull();
    expect(navigation.href()).toBe("/");
    await act(async () => next.resolve(user));
    await isOpen("n1");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("does not open a note when the check ends after a link click", async () => {
    const check = await visitWithSlowCheck();
    act(() => current.cancelOpening());
    await act(async () => check.resolve(user));
    expect(fetchNote).not.toHaveBeenCalled();
    act(() => current.goToNote("n2"));
    await isOpen("n2");
  });

  it.each([
    ["succeeds", true],
    ["fails", false],
  ])("keeps the form open until the check %s", async (_name, succeeds) => {
    await openFirst();
    await go("/revisar");
    const check = holdCheck();
    await act(async () => current.startNewNotebook());
    expect(current.creatingNotebook).toBe(true);
    await act(async () => {
      if (succeeds) check.resolve(user);
      else check.reject(new Error("offline"));
    });
    expect(current.creatingNotebook).toBe(succeeds);
    expect(navigation.href()).toBe(succeeds ? "/" : "/entrar");
  });

  it("uses only the last Strict Mode check", async () => {
    const old = deferred<AuthUser | null>();
    const next = deferred<AuthUser | null>();
    vi.mocked(fetchCurrentUser)
      .mockResolvedValueOnce(user)
      .mockResolvedValueOnce(user)
      .mockImplementationOnce(() => old.promise)
      .mockImplementationOnce(() => next.promise);
    navigation.reset();
    render(
      <React.StrictMode>
        <WorkspaceProvider>
          <Screens />
        </WorkspaceProvider>
      </React.StrictMode>,
    );
    await waitFor(() => expect(fetchCurrentUser).toHaveBeenCalledTimes(4));
    await act(async () => old.resolve(null));
    expect(router.replace).not.toHaveBeenCalled();
    expect(fetchNote).not.toHaveBeenCalled();
    await act(async () => next.resolve(user));
    await isOpen("n1");
  });
});

describe("loading the workspace", () => {
  it("goes to sign in without a session", async () => {
    vi.mocked(fetchCurrentUser).mockResolvedValue(null);
    navigation.reset();
    renderWorkspace();
    await waitFor(() => expect(navigation.href()).toBe("/entrar"));
    expect(fetchNotebooks).not.toHaveBeenCalled();
  });

  it.each([
    ["the network fails", new Error("offline")],
    ["the server fails", new Error("Fetch user failed with status 500")],
  ])(
    "offers another try instead of sign in when %s during the user check",
    async (_name, error) => {
      vi.mocked(fetchCurrentUser).mockRejectedValueOnce(error);
      navigation.reset();
      renderWorkspace();
      await waitFor(() => expect(current.status).toBe("error"));
      expect(navigation.href()).toBe("/");
      expect(router.replace).not.toHaveBeenCalled();
      expect(fetchNotebooks).not.toHaveBeenCalled();
      act(() => void current.reload());
      await waitFor(() => expect(current.status).toBe("ready"));
      expect(router.replace).not.toHaveBeenCalled();
    },
  );

  it("goes to sign in when the session ends before the notebooks load", async () => {
    vi.mocked(fetchNotebooks).mockRejectedValueOnce(new ApiError("expired", 401));
    navigation.reset();
    renderWorkspace();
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
    act(() => void current.reload());
    await waitFor(() => expect(current.status).toBe("ready"));
  });

  it("does not keep one account's data for the next one", async () => {
    const first = await openFirst();
    current.noteScroll.save("n1", 300);
    first.unmount();
    vi.mocked(fetchNotebooks).mockResolvedValue([makeNotebook("other", [])]);
    await open();
    expect(current.notebooks.map((notebook) => notebook.id)).toEqual(["other"]);
    expect(current.lastNoteId).toBeNull();
    expect(current.noteScroll.read("n1")).toBe(0);
  });
});

describe("repeated note actions", () => {
  it("creates one note when creation is requested twice", async () => {
    await openFirst();
    const gate = deferred<NoteDto>();
    vi.mocked(createNote).mockReturnValueOnce(gate.promise);
    act(() => void current.createNote("nb1"));
    act(() => void current.createNote("nb1"));
    expect(createNote).toHaveBeenCalledOnce();
    expect(current.creatingNoteIn("nb1")).toBe(true);
    expect(current.creatingNoteIn("other")).toBe(false);
    await act(async () => gate.resolve(makeNote("n9", "nb1")));
    expect(current.creatingNoteIn("nb1")).toBe(false);
  });

  it("deletes one note when deletion is requested twice", async () => {
    await openFirst();
    const gate = holdDelete();
    act(() => void current.deleteNote("nb1", "n1"));
    act(() => void current.deleteNote("nb1", "n1"));
    expect(deleteNote).toHaveBeenCalledOnce();
    expect(current.deletingNote("n1")).toBe(true);
    expect(current.deletingNote("n2")).toBe(false);
    await act(async () => gate.resolve());
    expect(current.deletingNote("n1")).toBe(false);
  });
});
