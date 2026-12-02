"use client";

import type { AuthUser, NotebookColor, NotebookDto, NoteDto } from "@margem/shared";
import { usePathname, useRouter } from "next/navigation";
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
import { addressHref, readNoteAddress, type NoteAddress } from "./note-address";
import { changeNoteCount } from "./note-count";
import { createNoteScroll } from "./note-scroll";
import { replacePage } from "./replace-page";
import { useSingleFlight } from "./use-single-flight";

export interface NoteChanges {
  title?: string;
  doc?: Record<string, unknown>;
  sourceId?: string;
  materialOpenedAt?: string;
}

const noteSaves = new Map<string, Promise<void>>();
let allSaves: Promise<void> = Promise.resolve();

function readLocation(): NoteAddress {
  const { hash, search } = window.location;
  const address = readNoteAddress(new URLSearchParams(hash.slice(1)));
  return address.kind === "last" ? readNoteAddress(new URLSearchParams(search)) : address;
}

function isSameAddress(first: NoteAddress, second: NoteAddress): boolean {
  return addressHref(first) === addressHref(second);
}

function isNote(address: NoteAddress, noteId: string): boolean {
  return address.kind === "note" && address.noteId === noteId;
}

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

  const flight = useSingleFlight();
  const loadIdRef = React.useRef(0);
  const requestIdRef = React.useRef(0);
  const visitRef = React.useRef(0);
  const onNotesRef = React.useRef(false);
  const screenVisitRef = React.useRef(0);
  const sessionCheckedRef = React.useRef(false);
  const oldAddressRef = React.useRef(false);
  const leavingRef = React.useRef<"link" | "history" | null>(null);
  const addressRef = React.useRef<NoteAddress>({ kind: "last" });
  const targetRef = React.useRef<NoteAddress>({ kind: "last" });
  const deletedNoteIdsRef = React.useRef(new Set<string>());
  const missingNoteIdsRef = React.useRef(new Set<string>());

  const load = React.useCallback(async () => {
    const loadId = ++loadIdRef.current;
    const isCurrent = () => loadIdRef.current === loadId;
    setStatus("loading");
    let loadedUser: AuthUser | null;
    try {
      loadedUser = await fetchCurrentUser();
    } catch {
      if (isCurrent()) setStatus("error");
      return;
    }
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

  React.useLayoutEffect(() => {
    if (pathname !== "/") updateCreating(() => false);
    return () => {
      visitRef.current++;
    };
  }, [pathname, updateCreating]);

  const stopLoading = React.useCallback(() => {
    requestIdRef.current++;
    setLoadingNote(false);
  }, []);

  const dropDeletedNote = React.useCallback(() => {
    updateSelectedNote((previous) =>
      previous && deletedNoteIdsRef.current.has(previous.id) ? null : previous,
    );
  }, [updateSelectedNote]);

  const closeForm = React.useCallback(() => {
    dropDeletedNote();
    updateCreating(() => false);
  }, [dropDeletedNote, updateCreating]);

  const showNote = React.useCallback(
    (note: NoteDto) => {
      updateSelectedNote(() => note);
      updateLastNoteId(() => note.id);
      setOpenedNotebookId(note.notebookId);
      setNoteFailed(false);
    },
    [updateLastNoteId, updateSelectedNote],
  );

  const replaceAddress = React.useCallback((address: NoteAddress) => {
    const { pathname: path, search, hash } = window.location;
    if (path !== "/") return;
    const href = addressHref(address);
    addressRef.current = address;
    if (`${path}${search}${hash}` !== href) window.history.replaceState(null, "", href);
  }, []);

  const forgetNote = React.useCallback(
    (noteId: string) => {
      missingNoteIdsRef.current.add(noteId);
      if (isNote(targetRef.current, noteId)) targetRef.current = { kind: "last" };
      noteScroll.forget(noteId);
      updateLastNoteId((previous) => (previous === noteId ? null : previous));
      if (!creatingRef.current) dropDeletedNote();
      updateNotebooks((previous) =>
        previous.map((notebook) =>
          notebook.notes?.some((note) => note.id === noteId)
            ? { ...notebook, notes: notebook.notes.filter((note) => note.id !== noteId) }
            : notebook,
        ),
      );
    },
    [creatingRef, dropDeletedNote, noteScroll, updateLastNoteId, updateNotebooks],
  );

  const replaceOldAddress = React.useCallback(async () => {
    const requestId = requestIdRef.current;
    let saves: Promise<void>;
    do {
      saves = allSaves;
      await saves;
      if (requestIdRef.current !== requestId) return;
    } while (saves !== allSaves);
    if (window.location.pathname === "/") replacePage(addressHref(targetRef.current));
  }, []);

  const resolveAddress = React.useCallback(
    (address: NoteAddress) => {
      const openDefault = () => {
        const lastId = lastNoteIdRef.current;
        if (lastId) {
          void openNote(lastId);
          return;
        }
        const first = notebooksRef.current[0];
        if (first) openNotebook(first, { kind: "last" });
        else showEmpty(null, { kind: "last" });
      };

      const showEmpty = (notebookId: string | null, emptyAddress: NoteAddress) => {
        stopLoading();
        targetRef.current = emptyAddress;
        updateSelectedNote(() => null);
        setOpenedNotebookId(notebookId);
        setNoteFailed(false);
        replaceAddress(emptyAddress);
      };

      const openNotebook = (notebook: NotebookDto, emptyAddress: NoteAddress) => {
        const first = notebook.notes?.[0];
        if (first) void openNote(first.id);
        else showEmpty(notebook.id, emptyAddress);
      };

      const openNote = async (noteId: string) => {
        stopLoading();
        setNoteFailed(false);
        targetRef.current = { kind: "note", noteId };
        const open = selectedNoteRef.current;
        if (open?.id === noteId) {
          showNote(open);
          replaceAddress(targetRef.current);
          return;
        }
        const requestId = requestIdRef.current;
        const isCurrent = () => requestIdRef.current === requestId;
        const stopIfDeleted = () => {
          if (deletedNoteIdsRef.current.has(noteId)) throw new ApiError("Note deleted", 404);
        };
        setLoadingNote(true);
        try {
          while (isCurrent()) {
            const saves = noteSaves.get(noteId);
            await saves;
            if (!isCurrent()) return;
            stopIfDeleted();
            const note = await fetchNote(noteId);
            if (!isCurrent()) return;
            stopIfDeleted();
            if (noteSaves.get(noteId) === saves) {
              stopLoading();
              missingNoteIdsRef.current.delete(noteId);
              showNote(note);
              replaceAddress({ kind: "note", noteId: note.id });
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
          if (stillOpen) {
            targetRef.current = { kind: "note", noteId: stillOpen.id };
            replaceAddress(targetRef.current);
          } else setNoteFailed(true);
        }
      };

      stopLoading();
      setNoteFailed(false);
      dropDeletedNote();
      targetRef.current = address;
      if (oldAddressRef.current || !sessionCheckedRef.current) {
        setLoadingNote(true);
        if (oldAddressRef.current) void replaceOldAddress();
        return;
      }
      if (address.kind === "note") {
        void openNote(address.noteId);
        return;
      }
      const notebook =
        address.kind === "notebook"
          ? notebooksRef.current.find((item) => item.id === address.notebookId)
          : undefined;
      if (notebook) openNotebook(notebook, address);
      else openDefault();
    },
    [
      dropDeletedNote,
      forgetNote,
      lastNoteIdRef,
      notebooksRef,
      replaceAddress,
      replaceOldAddress,
      selectedNoteRef,
      showNote,
      stopLoading,
      updateSelectedNote,
    ],
  );

  const resumeTarget = React.useCallback(() => {
    leavingRef.current = null;
    const target = targetRef.current;
    const isMissing = target.kind === "note" && missingNoteIdsRef.current.has(target.noteId);
    resolveAddress(isMissing ? { kind: "last" } : target);
  }, [resolveAddress]);

  const chooseAddress = React.useCallback(
    (address: NoteAddress) => {
      visitRef.current++;
      leavingRef.current = null;
      addressRef.current = address;
      closeForm();
      resolveAddress(address);
    },
    [closeForm, resolveAddress],
  );

  const openAddress = React.useCallback(
    (address: NoteAddress) => {
      if (onNotesRef.current) {
        if (!isSameAddress(address, addressRef.current)) chooseAddress(address);
        return;
      }
      const screenVisit = ++screenVisitRef.current;
      onNotesRef.current = true;
      leavingRef.current = null;
      sessionCheckedRef.current = false;
      oldAddressRef.current = window.location.search !== "";
      addressRef.current = address;
      targetRef.current = address;
      if (!creatingRef.current) resolveAddress(address);
      if (oldAddressRef.current) return;
      void fetchCurrentUser()
        .catch(() => null)
        .then((sessionUser) => {
          if (screenVisitRef.current !== screenVisit) return;
          if (!sessionUser) {
            router.replace("/entrar");
            return;
          }
          sessionCheckedRef.current = true;
          if (!creatingRef.current && !leavingRef.current) resolveAddress(targetRef.current);
        });
    },
    [chooseAddress, creatingRef, resolveAddress, router],
  );

  const leaveNotes = React.useCallback(() => {
    screenVisitRef.current++;
    onNotesRef.current = false;
    leavingRef.current = null;
    stopLoading();
    updateSelectedNote(() => null);
    setNoteFailed(false);
  }, [stopLoading, updateSelectedNote]);

  const cancelOpening = React.useCallback(() => {
    visitRef.current++;
    if (!onNotesRef.current) {
      updateCreating(() => false);
      return;
    }
    if (leavingRef.current !== "history") leavingRef.current = "link";
    requestIdRef.current++;
    if (selectedNoteRef.current) setLoadingNote(false);
  }, [selectedNoteRef, updateCreating]);

  React.useEffect(() => {
    const followLocation = () => {
      if (!onNotesRef.current) {
        visitRef.current++;
        return;
      }
      if (window.location.pathname !== "/") {
        cancelOpening();
        leavingRef.current = "history";
        return;
      }
      const address = readLocation();
      const hasQuery = window.location.search !== "";
      if (oldAddressRef.current && !hasQuery) {
        leaveNotes();
        openAddress(address);
        return;
      }
      if (hasQuery && !oldAddressRef.current) {
        window.history.replaceState(null, "", addressHref(address));
      }
      if (leavingRef.current === "history" && isSameAddress(address, addressRef.current)) {
        if (creatingRef.current) leavingRef.current = null;
        else resumeTarget();
        return;
      }
      openAddress(address);
    };
    window.addEventListener("popstate", followLocation);
    window.addEventListener("hashchange", followLocation);
    return () => {
      window.removeEventListener("popstate", followLocation);
      window.removeEventListener("hashchange", followLocation);
    };
  }, [cancelOpening, creatingRef, leaveNotes, openAddress, resumeTarget]);

  const retryNote = React.useCallback(() => {
    visitRef.current++;
    if (onNotesRef.current) resumeTarget();
  }, [resumeTarget]);

  const goTo = React.useCallback(
    (address: NoteAddress) => {
      const href = addressHref(address);
      if (!onNotesRef.current) {
        visitRef.current++;
        updateCreating(() => false);
        router.push(href, { scroll: false });
        return;
      }
      if (window.location.pathname !== "/") router.push(href, { scroll: false });
      else if (!oldAddressRef.current && !isSameAddress(readLocation(), address)) {
        window.history.pushState(null, "", href);
      }
      chooseAddress(address);
    },
    [chooseAddress, router, updateCreating],
  );

  const goToNote = React.useCallback((noteId: string) => goTo({ kind: "note", noteId }), [goTo]);
  const goToNotebook = React.useCallback(
    (notebookId: string) => goTo({ kind: "notebook", notebookId }),
    [goTo],
  );
  const goToLastNote = React.useCallback(() => {
    const noteId = lastNoteIdRef.current;
    goTo(noteId ? { kind: "note", noteId } : { kind: "last" });
  }, [goTo, lastNoteIdRef]);

  const visitNotebook = React.useCallback(
    (notebookId: string) => {
      if (notebooksRef.current.some((notebook) => notebook.id === notebookId)) {
        setOpenedNotebookId(notebookId);
      }
    },
    [notebooksRef],
  );

  const startNewNotebook = React.useCallback(() => {
    visitRef.current++;
    leavingRef.current = null;
    updateCreating(() => true);
    if (onNotesRef.current) stopLoading();
    else router.push("/", { scroll: false });
  }, [router, stopLoading, updateCreating]);

  const cancelNewNotebook = React.useCallback(() => {
    closeForm();
    if (onNotesRef.current) resumeTarget();
  }, [closeForm, resumeTarget]);

  const createNotebook = React.useCallback(
    async (values: { name: string; color: NotebookColor }) => {
      const visit = ++visitRef.current;
      try {
        const created = await createNotebookRequest(values);
        updateNotebooks((previous) => [created, ...previous]);
        if (visitRef.current === visit) goTo({ kind: "notebook", notebookId: created.id });
      } catch (createError) {
        setError(createErrorMessage(createError, messages.notes.saveError));
      }
    },
    [goTo, updateNotebooks],
  );

  const createNote = React.useCallback(
    (notebookId: string, sourceId?: string) =>
      flight.run(`create:${notebookId}`, async () => {
        const visit = ++visitRef.current;
        if (creatingRef.current) cancelNewNotebook();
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
        if (onNotesRef.current && sessionCheckedRef.current) showNote(created);
        goTo({ kind: "note", noteId: created.id });
      }),
    [cancelNewNotebook, creatingRef, flight, goTo, showNote, updateNotebooks],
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
        const finished = request.then(
          () => undefined,
          () => undefined,
        );
        noteSaves.set(
          noteId,
          Promise.allSettled([noteSaves.get(noteId), finished]).then(() => undefined),
        );
        allSaves = Promise.allSettled([allSaves, finished]).then(() => undefined);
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
    (notebookId: string, noteId: string) =>
      flight.run(`delete:${noteId}`, async () => {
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
        const next = remaining[Math.min(Math.max(index, 0), remaining.length - 1)];
        const nextAddress: NoteAddress = next
          ? { kind: "note", noteId: next.id }
          : { kind: "notebook", notebookId };
        const openId = selectedNoteRef.current?.id;
        const openWasDeleted = openId !== undefined && deletedNoteIdsRef.current.has(openId);
        const wasTarget = isNote(targetRef.current, noteId);
        forgetNote(noteId);
        if (openWasDeleted && wasTarget) targetRef.current = nextAddress;
        updateNotebooks((previous) =>
          previous.map((notebook) =>
            notebook.id === notebookId ? changeNoteCount(notebook, -1) : notebook,
          ),
        );
        if (!onNotesRef.current || creatingRef.current) return;
        if (!leavingRef.current) {
          if (openWasDeleted && wasTarget) resolveAddress(nextAddress);
        } else if ((openWasDeleted || wasTarget) && !selectedNoteRef.current) {
          stopLoading();
          setNoteFailed(true);
        }
      }),
    [
      creatingRef,
      flight,
      forgetNote,
      notebooksRef,
      resolveAddress,
      selectedNoteRef,
      stopLoading,
      updateNotebooks,
    ],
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
    cancelOpening,
    retryNote,
    leaveNotes,
    goToNote,
    goToNotebook,
    goToLastNote,
    visitNotebook,
    startNewNotebook,
    cancelNewNotebook,
    createNotebook,
    createNote,
    creatingNoteIn: (notebookId: string) => flight.isBusy(`create:${notebookId}`),
    deletingNote: (noteId: string) => flight.isBusy(`delete:${noteId}`),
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
  const { leaveNotes, openAddress } = useWorkspace();

  React.useLayoutEffect(() => {
    openAddress(readLocation());
    return leaveNotes;
  }, [leaveNotes, openAddress]);
}
