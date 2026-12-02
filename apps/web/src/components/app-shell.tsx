"use client";

import type { NotebookDto } from "@margem/shared";
import { Button, Skeleton, Toast, ToastClose, ToastTitle } from "@margem/ui";
import { Menu } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";
import { flushSync } from "react-dom";
import { logout, logoutAll } from "../lib/api";
import { useEditorLayout } from "../lib/use-editor-layout";
import { useHeaderHeight } from "../lib/use-header-height";
import { useMediaQuery } from "../lib/use-media-query";
import { useSingleFlight } from "../lib/use-single-flight";
import { useWorkspace, type Workspace } from "../lib/use-workspace";
import { messages } from "../messages/pt-br";
import { APP_SHELL_ID } from "./editor/material-panel";
import { NotebookSidebar, SIDEBAR_ID } from "./notebook-sidebar";
import { OpenSidebarButton } from "./open-sidebar-button";
import { ScreenSkeleton } from "./screen-skeleton";
import { screenFromPath, ShellContext, type ScreenName } from "./shell-context";

const PENDING_SCREEN_LIMIT_MS = 15_000;
const EDITABLE = 'input, textarea, select, [contenteditable="true"]';
const IGNORED_KEYS = new Set([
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
]);

interface FocusRequest {
  place: string | null;
  loading: boolean;
  onlyFromBody: boolean;
}

interface PendingScreen {
  screen: ScreenName;
  from: string;
}

interface NoteCreation {
  request: FocusRequest;
  notebookId: string;
  knownIds: Set<string>;
}

function screenPath(
  screen: Exclude<ScreenName, "notes">,
  currentNotebookId: string | null,
): string {
  if (screen === "review") return "/revisar";
  if (screen === "assistant") return "/configuracoes/ia";
  return `/estudio/${encodeURIComponent(currentNotebookId ?? "")}`;
}

const notePlace = (noteId: string) => `note:${noteId}`;

function notebookPlace(notebook: NotebookDto | undefined): string {
  const first = notebook?.notes?.[0];
  return first ? notePlace(first.id) : `notebook:${notebook?.id ?? ""}`;
}

function currentPlace(pathname: string, workspace: Workspace): string {
  if (screenFromPath(pathname) !== "notes") return pathname;
  if (workspace.creatingNotebook) return "form";
  if (workspace.selectedNote) return notePlace(workspace.selectedNote.id);
  if (workspace.noteFailed) return "failed";
  if (workspace.loadingNote) return "loading";
  return `notebook:${workspace.currentNotebookId ?? ""}`;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const accountFlight = useSingleFlight();
  const pathname = usePathname();
  const screen = screenFromPath(pathname);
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
  const place = currentPlace(pathname, workspace);
  const placeRef = React.useRef(place);
  const headingRef = React.useRef<{ element: HTMLElement; place: string } | null>(null);
  const focusRequestRef = React.useRef<FocusRequest | null>(null);
  const [creation, setCreation] = React.useState<NoteCreation | null>(null);
  const [pendingScreen, setPendingScreen] = React.useState<PendingScreen | null>(null);
  const pending = pendingScreen?.from === pathname ? pendingScreen : null;
  useHeaderHeight(topbar, toolbarSlot);

  React.useInsertionEffect(() => {
    placeRef.current = place;
  }, [place]);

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
    const cancel = () => {
      focusRequestRef.current = null;
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!event.repeat && !IGNORED_KEYS.has(event.key)) cancel();
    };
    const handleFocusIn = (event: FocusEvent) => {
      if (event.target instanceof Element && event.target.closest(EDITABLE)) cancel();
    };
    document.addEventListener("pointerdown", cancel, true);
    document.addEventListener("keydown", handleKeyDown, true);
    document.addEventListener("input", cancel, true);
    document.addEventListener("focusin", handleFocusIn, true);
    window.addEventListener("popstate", cancel);
    return () => {
      document.removeEventListener("pointerdown", cancel, true);
      document.removeEventListener("keydown", handleKeyDown, true);
      document.removeEventListener("input", cancel, true);
      document.removeEventListener("focusin", handleFocusIn, true);
      window.removeEventListener("popstate", cancel);
    };
  }, []);

  React.useEffect(() => {
    if (!pendingScreen) return;
    const clear = () => setPendingScreen(null);
    if (pendingScreen.from !== pathname) {
      clear();
      return;
    }
    const timer = window.setTimeout(clear, PENDING_SCREEN_LIMIT_MS);
    window.addEventListener("popstate", clear);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("popstate", clear);
    };
  }, [pathname, pendingScreen]);

  const focusRequestedHeading = React.useCallback(() => {
    const request = focusRequestRef.current;
    const heading = headingRef.current;
    if (!request || request.place !== placeRef.current) return;
    if (!heading || heading.place !== request.place) return;
    focusRequestRef.current = null;
    if (!request.onlyFromBody || document.activeElement === document.body) {
      heading.element.focus({ preventScroll: true });
    }
  }, []);

  React.useLayoutEffect(() => {
    const request = focusRequestRef.current;
    if (!request) return;
    if (creation?.request === request && request.place === null) {
      const notebook = workspace.notebooks.find((item) => item.id === creation.notebookId);
      const first = notebook?.notes?.[0];
      if (first && !creation.knownIds.has(first.id)) {
        request.place = notePlace(first.id);
        request.loading = screen === "notes";
      } else {
        request.place = workspace.loadingNote ? "loading" : place;
        request.onlyFromBody = true;
        request.loading = true;
      }
    }
    if (screen === "notes" && request.place !== null && !request.place.startsWith("/")) {
      if (workspace.loadingNote) request.loading = true;
      else if (request.loading && request.place !== place) {
        request.place = place;
        request.onlyFromBody = true;
      }
    }
    focusRequestedHeading();
  }, [creation, focusRequestedHeading, place, screen, workspace]);

  const registerHeading = React.useCallback(
    (element: HTMLElement) => {
      headingRef.current = { element, place: placeRef.current };
      focusRequestedHeading();
      return () => {
        if (headingRef.current?.element === element) headingRef.current = null;
      };
    },
    [focusRequestedHeading],
  );

  const { cancelOpening } = workspace;
  const shell = React.useMemo(
    () => ({
      layout,
      updateLayout,
      topbarSlot,
      toolbarSlot,
      screenPending: Boolean(pending),
      registerHeading,
      cancelOpening,
    }),
    [cancelOpening, layout, pending, registerHeading, toolbarSlot, topbarSlot, updateLayout],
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
        <h1 className="sr-only">{messages.appName}</h1>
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

  function moveTo(target: string | null): FocusRequest {
    if (menuOpen) flushSync(() => setMenuRequested(false));
    const request = { place: target, loading: false, onlyFromBody: false };
    focusRequestRef.current = request;
    focusRequestedHeading();
    return request;
  }

  function leaveForNotes() {
    setPendingScreen(screen === "notes" ? null : { screen: "notes", from: pathname });
  }

  function handleNavigate(target: ScreenName) {
    if (target !== "notes") {
      const path = screenPath(target, workspace.currentNotebookId);
      moveTo(path);
      workspace.cancelOpening();
      setPendingScreen(path === pathname ? null : { screen: target, from: pathname });
      return;
    }
    leaveForNotes();
    const { lastNoteId, notebooks } = workspace;
    moveTo(lastNoteId ? notePlace(lastNoteId) : notebookPlace(notebooks[0]));
    workspace.goToLastNote();
  }

  async function handleCreateNote(notebookId: string) {
    if (workspace.creatingNoteIn(notebookId)) return;
    const notes = workspace.notebooks.find((item) => item.id === notebookId)?.notes ?? [];
    const knownIds = new Set(notes.map((note) => note.id));
    const request = moveTo(null);
    await workspace.createNote(notebookId);
    setCreation({ request, notebookId, knownIds });
  }

  async function handleLogout(all: boolean) {
    await accountFlight.run("logout", async () => {
      try {
        await (all ? logoutAll() : logout());
      } catch {
        workspace.setError(messages.auth.logoutError);
        return;
      }
      router.replace("/entrar");
    });
  }

  return (
    <ShellContext.Provider value={shell}>
      <div id={APP_SHELL_ID} className="flex min-h-screen bg-ground">
        <NotebookSidebar
          user={workspace.user}
          notebooks={workspace.notebooks}
          screen={pending?.screen ?? screen}
          screenPending={Boolean(pending)}
          selectedNotebookId={workspace.currentNotebookId}
          selectedNoteId={selectedNoteId}
          lastNoteId={workspace.lastNoteId}
          desktopOpen={layout.sidebarOpen}
          collapseRef={collapseRef}
          closeMobileRef={closeMobileRef}
          onCollapse={() => updateLayout({ sidebarOpen: false })}
          onNavigate={handleNavigate}
          onSelectNotebook={(notebookId) => {
            leaveForNotes();
            moveTo(notebookPlace(workspace.notebooks.find((item) => item.id === notebookId)));
            workspace.goToNotebook(notebookId);
          }}
          onSelectNote={(_notebookId, noteId) => {
            leaveForNotes();
            moveTo(notePlace(noteId));
            workspace.goToNote(noteId);
          }}
          onStartNewNotebook={() => {
            leaveForNotes();
            moveTo("form");
            workspace.startNewNotebook();
          }}
          onCreateNote={(notebookId) => void handleCreateNote(notebookId)}
          onLoadMoreNotes={workspace.loadMoreNotes}
          onDeleteNote={workspace.deleteNote}
          onLogout={() => void handleLogout(false)}
          onLogoutAll={() => void handleLogout(true)}
          creatingNoteIn={workspace.creatingNoteIn}
          deletingNote={workspace.deletingNote}
          loggingOut={accountFlight.isBusy("logout")}
          mobileOpen={menuOpen}
          onCloseMobile={dismissMenu}
        />
        {menuOpen ? (
          <div
            data-testid="menu-backdrop"
            aria-hidden="true"
            onClick={dismissMenu}
            className="fixed inset-0 z-25 bg-(--shade-pop) md:hidden"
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
            <div
              ref={setTopbarSlot}
              data-topbar-title
              hidden={Boolean(pending)}
              className="min-w-0 flex-1"
            />
          </header>
          <div
            ref={setToolbarSlot}
            hidden={Boolean(pending)}
            className="md:sticky md:top-(--editor-topbar-height) md:z-10"
          />
          {pending ? (
            <main className="flex min-w-0 flex-1 flex-col px-4 py-8 md:px-6">
              <ScreenSkeleton />
            </main>
          ) : null}
          <div
            data-pending-screen={pending ? "" : undefined}
            hidden={Boolean(pending)}
            inert={Boolean(pending)}
            className="contents"
          >
            {children}
          </div>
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
