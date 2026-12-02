"use client";

import { cn } from "@margem/config/cn";
import type { AuthUser, NotebookColor, NotebookDto } from "@margem/shared";
import { Button, Popover, PopoverContent, PopoverTrigger, SidebarItem } from "@margem/ui";
import {
  BookOpen,
  ChevronRight,
  ChevronsLeft,
  Clock,
  FileText,
  Loader2,
  LogOut,
  Plus,
  Sparkles,
  Trash2,
  X,
  LibraryBig,
} from "lucide-react";
import { MOTION_DURATIONS, MOTION_EASINGS } from "@margem/config/motion";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import * as React from "react";
import { noteHref } from "../lib/note-address";
import { useHasChanged } from "../lib/use-has-changed";
import { useMediaQuery } from "../lib/use-media-query";
import { messages } from "../messages/pt-br";
import { ModalFocusScope } from "./modal-focus-scope";
import { NotebookSearch } from "./notebook-search";
import { Reveal } from "./reveal";
import type { ScreenName } from "./shell-context";
import { ThemeToggle } from "./theme-toggle";
import { Wordmark } from "./wordmark";

export const SIDEBAR_ID = "notebook-sidebar";

const EASE = [...MOTION_EASINGS.out] as [number, number, number, number];

const COLOR_DOT_CLASSES: Record<NotebookColor, string> = {
  bic: "bg-bic",
  correct: "bg-correct",
  turma: "bg-turma",
  marker: "bg-marker",
  ink: "bg-ink",
};

interface ScreenLinkProps {
  href: string;
  current: boolean;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  detail?: string;
  onNavigate: () => void;
  children: React.ReactNode;
}

function ScreenLinkIcon({ icon: Icon }: { icon: ScreenLinkProps["icon"] }) {
  const { pending } = useLinkStatus();
  return pending ? (
    <span aria-busy="true" className="inline-flex">
      <Loader2
        className="h-4 w-4 shrink-0 motion-safe:animate-spin"
        strokeWidth={1.5}
        aria-hidden="true"
      />
    </span>
  ) : (
    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} />
  );
}

function ScreenLink({ href, current, icon: Icon, detail, onNavigate, children }: ScreenLinkProps) {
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
      <ScreenLinkIcon icon={Icon} />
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

interface NotebookSidebarProps {
  user: AuthUser;
  notebooks: NotebookDto[];
  screen: ScreenName;
  selectedNotebookId: string | null;
  selectedNoteId: string | null;
  lastNoteId: string | null;
  desktopOpen: boolean;
  collapseRef: React.RefObject<HTMLButtonElement | null>;
  closeMobileRef: React.RefObject<HTMLButtonElement | null>;
  onNavigate: (screen: ScreenName) => void;
  onCollapse: () => void;
  onSelectNotebook: (notebookId: string) => void;
  onSelectNote: (notebookId: string, noteId: string) => void;
  onStartNewNotebook: () => void;
  onCreateNote: (notebookId: string) => void;
  /** Loads the next page of a notebook's notes (only shown when `hasMoreNotes`). */
  onLoadMoreNotes: (notebookId: string) => Promise<void>;
  onDeleteNote: (notebookId: string, noteId: string) => Promise<void>;
  onLogout: () => void;
  onLogoutAll: () => void;
  creatingNoteIn: (notebookId: string) => boolean;
  deletingNote: (noteId: string) => boolean;
  loggingOut: boolean;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export function NotebookSidebar({
  user,
  notebooks,
  screen,
  selectedNotebookId,
  selectedNoteId,
  lastNoteId,
  desktopOpen,
  collapseRef,
  closeMobileRef,
  onNavigate,
  onCollapse,
  onSelectNotebook,
  onSelectNote,
  onStartNewNotebook,
  onCreateNote,
  onLoadMoreNotes,
  onDeleteNote,
  onLogout,
  onLogoutAll,
  creatingNoteIn,
  deletingNote,
  loggingOut,
  mobileOpen = false,
  onCloseMobile,
}: NotebookSidebarProps) {
  const asideRef = React.useRef<HTMLElement>(null);
  const columnRef = React.useRef<HTMLDivElement>(null);
  const keyDownRef = React.useRef<React.KeyboardEventHandler<HTMLElement>>(null);
  const [expandedIds, setExpandedIds] = React.useState<Set<string>>(() => new Set());
  const reduceMotion = useReducedMotion();
  const itemVariants = {
    hidden: { opacity: 0, x: -6 },
    visible: {
      opacity: 1,
      x: 0,
      transition: { duration: reduceMotion ? 0 : MOTION_DURATIONS.base, ease: EASE },
    },
  };
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const menuOpen = !isDesktop && mobileOpen;
  const currentNotebook = notebooks.find((item) => item.id === selectedNotebookId);
  const currentNoteId = screen === "notes" ? selectedNoteId : null;
  const pathname = usePathname();
  const studioHref = currentNotebook ? `/estudio/${encodeURIComponent(currentNotebook.id)}` : "";
  const toggled = useHasChanged(desktopOpen);
  const [confirmingNoteId, setConfirmingNoteId] = React.useState<string | null>(null);
  const [loadingMoreIds, setLoadingMoreIds] = React.useState<Set<string>>(() => new Set());

  async function handleLoadMore(notebookId: string) {
    setLoadingMoreIds((prev) => new Set(prev).add(notebookId));
    try {
      await onLoadMoreNotes(notebookId);
    } finally {
      setLoadingMoreIds((prev) => {
        const next = new Set(prev);
        next.delete(notebookId);
        return next;
      });
    }
  }

  React.useLayoutEffect(() => {
    if (menuOpen && columnRef.current) columnRef.current.scrollTop = 0;
  }, [menuOpen]);

  React.useEffect(() => {
    if (selectedNotebookId) {
      setExpandedIds((prev) =>
        prev.has(selectedNotebookId) ? prev : new Set(prev).add(selectedNotebookId),
      );
    }
  }, [selectedNotebookId]);

  function toggleNotebook(notebookId: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(notebookId)) next.add(notebookId);
      return next;
    });
  }

  function expandNotebook(notebookId: string) {
    setExpandedIds((prev) => (prev.has(notebookId) ? prev : new Set(prev).add(notebookId)));
  }

  return (
    <>
      <aside
        ref={asideRef}
        tabIndex={-1}
        id={SIDEBAR_ID}
        aria-label={messages.notebooks.sectionTitle}
        inert={isDesktop ? !desktopOpen : !mobileOpen}
        onKeyDown={(event) => {
          keyDownRef.current?.(event);
          if (!menuOpen || event.key !== "Escape" || event.defaultPrevented) return;
          event.preventDefault();
          onCloseMobile?.();
        }}
        className={cn(
          "fixed inset-y-0 left-0 z-30 flex w-72 bg-sidebar duration-slow ease-margem-out md:visible md:sticky md:top-0 md:h-dvh md:shrink-0 md:translate-x-0 md:overflow-hidden",
          mobileOpen
            ? "translate-x-0 transition-[translate]"
            : "invisible -translate-x-full transition-[translate,visibility]",
          desktopOpen
            ? "md:w-sidebar md:opacity-100 md:transition-[width,opacity]"
            : "md:hidden md:w-0 md:opacity-0 md:transition-[width,opacity,display] md:transition-discrete",
          toggled && "md:starting:w-0 md:starting:opacity-0",
        )}
      >
        <div
          ref={columnRef}
          className="flex w-full flex-col border-r border-line md:w-sidebar md:shrink-0 [@media(max-height:600px)]:overflow-y-auto"
        >
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <Link
              href={lastNoteId ? noteHref(lastNoteId) : "/"}
              scroll={false}
              onNavigate={(event) => {
                event.preventDefault();
                onNavigate("notes");
              }}
              aria-label={messages.layout.homeLink}
              className="inline-flex min-h-11 shrink-0 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic"
            >
              <Wordmark />
            </Link>
            <div className="flex items-center gap-1">
              <button
                ref={collapseRef}
                type="button"
                onClick={onCollapse}
                aria-expanded={true}
                aria-controls={SIDEBAR_ID}
                aria-label={messages.notebooks.closeSidebar}
                title={messages.notebooks.closeSidebar}
                className="hidden rounded-md p-1.5 text-ink-muted transition-colors duration-fast hover:bg-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic md:inline-flex"
              >
                <ChevronsLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
              {onCloseMobile ? (
                <button
                  ref={closeMobileRef}
                  type="button"
                  onClick={onCloseMobile}
                  aria-label={messages.notebooks.closeMenu}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md p-1.5 text-ink-muted hover:bg-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic md:hidden"
                >
                  <X className="h-4 w-4" strokeWidth={1.5} />
                </button>
              ) : null}
            </div>
          </div>

          <div className="px-3 pt-3">
            {selectedNotebookId ? (
              <NotebookSearch
                notebookId={selectedNotebookId}
                onSelectNote={(noteId) => onSelectNote(selectedNotebookId, noteId)}
              />
            ) : null}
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
                  href={studioHref}
                  current={screen === "studio" && pathname === studioHref}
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
          </div>

          <div className="flex items-center justify-between px-4 pt-4 pb-2">
            <span className="text-xs font-medium tracking-wide text-ink-muted uppercase">
              {messages.notebooks.sectionTitle}
            </span>
          </div>
          <nav
            className="flex-1 overflow-y-auto px-2 pb-4 [@media(max-height:600px)]:flex-none [@media(max-height:600px)]:overflow-y-visible"
            aria-label={messages.notebooks.sectionTitle}
          >
            <ul className="flex flex-col gap-3">
              {notebooks.map((notebook) => {
                const isSelectedNotebook = notebook.id === selectedNotebookId;
                const notes = notebook.notes ?? [];
                const expanded = expandedIds.has(notebook.id);
                const highlighted =
                  screen === "notes" && isSelectedNotebook && (!currentNoteId || !expanded);
                const notesListId = `notebook-notes-${notebook.id}`;
                return (
                  <li key={notebook.id} className="flex flex-col gap-1">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleNotebook(notebook.id)}
                        aria-expanded={expanded}
                        aria-controls={notesListId}
                        aria-label={`${expanded ? messages.notebooks.collapseNotebook : messages.notebooks.expandNotebook}: ${notebook.name}`}
                        className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md p-1.5 text-ink-muted transition-colors duration-fast hover:bg-hover hover:text-ink md:min-h-0 md:min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic"
                      >
                        <ChevronRight
                          className={cn(
                            "h-4 w-4 transition-transform duration-fast ease-margem-out motion-reduce:transition-none",
                            expanded && "rotate-90",
                          )}
                          strokeWidth={1.5}
                        />
                      </button>
                      <SidebarItem
                        active={highlighted}
                        onClick={() => {
                          toggleNotebook(notebook.id);
                          if (notes.length === 0) onSelectNotebook(notebook.id);
                        }}
                        aria-expanded={expanded}
                        aria-controls={notesListId}
                        className={cn("min-w-0 flex-1", !highlighted && "hover:bg-transparent")}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            "h-2.5 w-2.5 shrink-0 rounded-full",
                            COLOR_DOT_CLASSES[notebook.color],
                          )}
                        />
                        <BookOpen className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                        <span className="truncate" title={notebook.name}>
                          {notebook.name}
                        </span>
                        {notebook.noteCount !== undefined ? (
                          <span className="ml-auto shrink-0 text-xs text-ink-muted">
                            <span aria-hidden="true">{notebook.noteCount}</span>
                            <span className="sr-only">
                              {messages.notebooks.noteCount(notebook.noteCount)}
                            </span>
                          </span>
                        ) : null}
                      </SidebarItem>
                      <button
                        type="button"
                        onClick={() => {
                          if (creatingNoteIn(notebook.id)) return;
                          expandNotebook(notebook.id);
                          onCreateNote(notebook.id);
                        }}
                        aria-disabled={creatingNoteIn(notebook.id) || undefined}
                        aria-busy={creatingNoteIn(notebook.id) || undefined}
                        aria-label={`${messages.notebooks.newNote} em ${notebook.name}`}
                        className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md p-1.5 text-ink-muted transition-colors duration-fast hover:bg-hover hover:text-ink aria-disabled:cursor-progress aria-disabled:opacity-50 md:min-h-0 md:min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic"
                      >
                        {creatingNoteIn(notebook.id) ? (
                          <Loader2
                            className="h-4 w-4 motion-safe:animate-spin"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        ) : (
                          <Plus className="h-4 w-4" strokeWidth={1.5} />
                        )}
                      </button>
                    </div>

                    <AnimatePresence initial={false}>
                      {expanded ? (
                        <Reveal key="notes">
                          <m.ul
                            id={notesListId}
                            initial="hidden"
                            animate="visible"
                            variants={{
                              visible: {
                                transition: {
                                  staggerChildren: reduceMotion ? 0 : 0.035,
                                  delayChildren: reduceMotion ? 0 : 0.05,
                                },
                              },
                            }}
                            className="mt-1 ml-4 flex flex-col gap-0.5 border-l border-line py-0.5 pr-1 pl-2"
                          >
                            {notes.map((note) => (
                              <m.li
                                key={note.id}
                                variants={itemVariants}
                                className="group/note relative"
                              >
                                <SidebarItem
                                  active={note.id === currentNoteId}
                                  onClick={() => onSelectNote(notebook.id, note.id)}
                                  className="pr-12 md:pr-8"
                                >
                                  <FileText className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                                  <span className="min-w-0">
                                    <span className="block truncate">
                                      {note.title.trim() || messages.notebooks.untitledNote}
                                    </span>
                                    {note.id === lastNoteId && note.id !== currentNoteId ? (
                                      <span className="block text-xs font-normal text-ink-muted">
                                        {" "}
                                        {messages.notebooks.lastNote}
                                      </span>
                                    ) : null}
                                  </span>
                                </SidebarItem>
                                <Popover
                                  open={confirmingNoteId === note.id}
                                  onOpenChange={(open) =>
                                    setConfirmingNoteId(open ? note.id : null)
                                  }
                                >
                                  <PopoverTrigger asChild>
                                    <button
                                      type="button"
                                      onClick={(event) => {
                                        if (deletingNote(note.id)) event.preventDefault();
                                      }}
                                      aria-disabled={deletingNote(note.id) || undefined}
                                      aria-busy={deletingNote(note.id) || undefined}
                                      aria-label={`${messages.notebooks.deleteNote}: ${note.title.trim() || messages.notebooks.untitledNote}`}
                                      className={cn(
                                        "absolute top-1/2 right-1 inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-md p-1 text-ink-muted md:min-h-0 md:min-w-0 transition-opacity duration-fast hover:bg-hover hover:text-danger aria-disabled:cursor-progress aria-disabled:opacity-50 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic",
                                        confirmingNoteId === note.id
                                          ? "opacity-100"
                                          : "opacity-0 group-hover/note:opacity-100 [@media(hover:none)]:opacity-100",
                                      )}
                                    >
                                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                                    </button>
                                  </PopoverTrigger>
                                  <PopoverContent align="end" className="w-64">
                                    <p className="font-medium">
                                      {messages.notebooks.deleteNoteTitle}
                                    </p>
                                    <p className="mt-1 text-xs text-ink-muted">
                                      {messages.notebooks.deleteNoteDescription}
                                    </p>
                                    <div className="mt-3 flex justify-end gap-2">
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        className="min-h-11 md:min-h-0"
                                        onClick={() => setConfirmingNoteId(null)}
                                      >
                                        {messages.notebooks.cancelButton}
                                      </Button>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="danger"
                                        className="min-h-11 md:min-h-0"
                                        onClick={() => {
                                          setConfirmingNoteId(null);
                                          void onDeleteNote(notebook.id, note.id);
                                        }}
                                      >
                                        {messages.notebooks.deleteNoteConfirm}
                                      </Button>
                                    </div>
                                  </PopoverContent>
                                </Popover>
                              </m.li>
                            ))}
                            {notebook.hasMoreNotes ? (
                              <m.li variants={itemVariants}>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="min-h-11 md:min-h-0"
                                  disabled={loadingMoreIds.has(notebook.id)}
                                  onClick={() => void handleLoadMore(notebook.id)}
                                >
                                  {loadingMoreIds.has(notebook.id)
                                    ? messages.notebooks.loadingMoreNotes
                                    : messages.notebooks.loadMoreNotes}
                                </Button>
                              </m.li>
                            ) : null}
                            {notes.length === 0 ? (
                              <m.li
                                variants={itemVariants}
                                className="px-2.5 py-1.5 text-xs text-ink-muted"
                              >
                                {messages.notebooks.emptyNotebookHint}
                              </m.li>
                            ) : null}
                          </m.ul>
                        </Reveal>
                      ) : null}
                    </AnimatePresence>
                  </li>
                );
              })}
            </ul>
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
          </nav>

          <div className="flex flex-col gap-2 border-t border-line p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="min-w-0 truncate text-xs text-ink-muted" title={user.email}>
                {user.email}
              </p>
              <ThemeToggle />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="min-h-11 md:min-h-0"
                disabled={loggingOut}
                onClick={onLogout}
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>{messages.auth.logout}</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11 md:min-h-0"
                disabled={loggingOut}
                onClick={onLogoutAll}
              >
                {messages.auth.logoutAll}
              </Button>
            </div>
          </div>
        </div>
      </aside>
      {menuOpen ? (
        <ModalFocusScope
          targetRef={asideRef}
          keyDownRef={keyDownRef}
          initialFocusRef={closeMobileRef}
        />
      ) : null}
    </>
  );
}
