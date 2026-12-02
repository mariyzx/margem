"use client";

import {
  extractNoteBlocks,
  type EditorLayout,
  type NotebookColor,
  type NotebookDto,
  type NoteDto,
  type QuestionDto,
  type SourceDto,
} from "@margem/shared";
import { Button, Skeleton } from "@margem/ui";
import { AnimatePresence } from "motion/react";
import * as React from "react";
import { createPortal } from "react-dom";
import {
  createQuestion,
  createLinkSource,
  createTextSource,
  deleteQuestion,
  deleteSource,
  enqueueStudyErrors,
  fetchQuestions,
  fetchSource,
  uploadFileSource,
} from "../lib/api";
import { useNoteScroll, type NoteScroll } from "../lib/note-scroll";
import type { EditorLayoutPatch } from "../lib/use-editor-layout";
import { useQuestionReview } from "../lib/use-question-review";
import { messages } from "../messages/pt-br";
import { NoteEditor, type NoteEditorApi } from "./editor/note-editor";
import { AiReviewPanel } from "./editor/ai-review-panel";
import { EditorToolbar } from "./editor/editor-toolbar";
import { MaterialPanel } from "./editor/material-panel";
import { NoteMargin } from "./editor/note-margin";
import { NoteSheet } from "./editor/note-sheet";
import type { QuestionAnchorDraft } from "./editor/selection-toolbar";
import { SourcePanel } from "./editor/source-panel";
import { NotebookForm } from "./notebook-form";
import { NoteTopbar } from "./note-topbar";
import { Reveal } from "./reveal";
import { ScreenHeading } from "./screen-title";
import { useShell } from "./shell-context";
import { windowTitle } from "../lib/window-title";

interface NoteWorkspaceProps {
  notebooks: NotebookDto[];
  selectedNotebook: NotebookDto | null;
  selectedNote: NoteDto | null;
  loadingNote: boolean;
  creatingNotebook: boolean;
  onCancelCreateNotebook: () => void;
  onCreateNotebook: (values: { name: string; color: NotebookColor }) => Promise<void>;
  onCreateNote: (notebookId: string, sourceId?: string) => Promise<void>;
  creatingNoteIn: (notebookId: string) => boolean;
  onError: (message: string) => void;
  onSaveNote: (
    noteId: string,
    values: {
      title?: string;
      doc?: Record<string, unknown>;
      sourceId?: string;
      materialOpenedAt?: string;
    },
  ) => Promise<boolean>;
  layout: EditorLayout;
  onLayoutChange: (patch: EditorLayoutPatch) => void;
  topbarSlot: HTMLElement | null;
  toolbarSlot: HTMLElement | null;
  noteScroll: NoteScroll;
}

export function NoteWorkspace({
  notebooks,
  selectedNotebook,
  selectedNote,
  loadingNote,
  creatingNotebook,
  onCancelCreateNotebook,
  onCreateNotebook,
  onCreateNote,
  creatingNoteIn,
  onError,
  onSaveNote,
  layout,
  onLayoutChange,
  topbarSlot,
  toolbarSlot,
  noteScroll,
}: NoteWorkspaceProps) {
  const selectedNoteId = selectedNote?.id;

  const [title, setTitle] = React.useState(selectedNote?.title ?? "");
  const titleRef = React.useRef(title);
  titleRef.current = title;

  React.useEffect(() => {
    document.title = windowTitle(selectedNoteId ? title : null);
  }, [selectedNoteId, title]);

  React.useEffect(
    () => () => {
      document.title = windowTitle(null);
    },
    [],
  );
  const [saving, setSaving] = React.useState(false);
  const [mode, setMode] = React.useState<"write" | "study">("write");
  const [clozeStats, setClozeStats] = React.useState({ revealed: 0, total: 0 });
  const [studyResults, setStudyResults] = React.useState<Record<string, "correct" | "missed">>({});
  const [sendingErrors, setSendingErrors] = React.useState(false);
  const [errorsSentNotice, setErrorsSentNotice] = React.useState(false);
  const [questions, setQuestions] = React.useState<QuestionDto[]>([]);
  const [suggestingQuestions, setSuggestingQuestions] = React.useState(false);
  const review = useQuestionReview({
    onApproved: (approved) =>
      setQuestions((previous) =>
        previous.map((question) => (question.id === approved.id ? approved : question)),
      ),
    onDiscarded: (id) =>
      setQuestions((previous) => previous.filter((question) => question.id !== id)),
  });
  const [editorApi, setEditorApi] = React.useState<NoteEditorApi | null>(null);
  const handleEditorReady = React.useCallback((api: NoteEditorApi | null) => {
    setEditorApi(api);
  }, []);
  const { screenPending } = useShell();
  useNoteScroll(selectedNoteId, editorApi !== null, noteScroll, creatingNotebook || screenPending);
  const [materialPanelOpen, setMaterialPanelOpen] = React.useState(false);
  const materialButtonRef = React.useRef<HTMLButtonElement>(null);
  const approvedQuestions = React.useMemo(
    () => questions.filter((question) => question.status === "approved"),
    [questions],
  );
  const pendingQuestions = React.useMemo(
    () => questions.filter((question) => question.status === "pending"),
    [questions],
  );
  const [questionDraft, setQuestionDraft] = React.useState<QuestionAnchorDraft | null>(null);
  const [materialOpened, setMaterialOpened] = React.useState(
    Boolean(selectedNote?.materialOpenedAt),
  );
  const [source, setSource] = React.useState<SourceDto | null>(null);

  const docRef = React.useRef<Record<string, unknown>>(selectedNote?.doc ?? {});
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = React.useRef<{
    noteId: string;
    title: string;
    doc: Record<string, unknown>;
  } | null>(null);
  const onSaveRef = React.useRef(onSaveNote);
  onSaveRef.current = onSaveNote;

  const flushPending = React.useCallback(async () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const pending = pendingRef.current;
    if (!pending) return;
    pendingRef.current = null;
    setSaving(true);
    try {
      const saved = await onSaveRef.current(pending.noteId, {
        title: pending.title,
        doc: pending.doc,
      });
      const isLatest = pending.title === titleRef.current && pending.doc === docRef.current;
      if (!saved && !pendingRef.current && isLatest) pendingRef.current = pending;
    } finally {
      setSaving(false);
    }
  }, []);

  React.useLayoutEffect(() => {
    docRef.current = selectedNote?.doc ?? {};
    return () => {
      void flushPending();
    };
  }, [selectedNoteId, flushPending]);

  React.useEffect(() => {
    if (!selectedNoteId) return;
    let active = true;

    fetchQuestions(selectedNoteId)
      .then((result) => {
        if (active) setQuestions(result);
      })
      .catch(() => {
        if (active) setQuestions([]);
      });

    return () => {
      active = false;
    };
  }, [selectedNoteId]);

  const selectedSourceId = selectedNote?.sourceId ?? null;
  React.useEffect(() => {
    if (!selectedSourceId || !materialOpened) return;
    let active = true;

    fetchSource(selectedSourceId)
      .then((loaded) => {
        if (active) setSource(loaded);
      })
      .catch(() => {
        if (active) setSource(null);
      });

    return () => {
      active = false;
    };
  }, [selectedSourceId, materialOpened]);

  const sourceStatus = source?.status;
  React.useEffect(() => {
    if (!selectedSourceId || !materialOpened) return;
    if (sourceStatus !== "queued" && sourceStatus !== "processing") return;

    let active = true;
    const timer = setInterval(() => {
      fetchSource(selectedSourceId)
        .then((loaded) => {
          if (active) setSource(loaded);
        })
        .catch(() => undefined);
    }, 2000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [selectedSourceId, materialOpened, sourceStatus]);

  function scheduleSave(nextTitle: string, nextDoc: Record<string, unknown>) {
    if (!selectedNote) return;
    pendingRef.current = { noteId: selectedNote.id, title: nextTitle, doc: nextDoc };
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => void flushPending(), 800);
  }

  function flushTitle(nextTitle: string) {
    if (!selectedNote || nextTitle === selectedNote.title) return;
    pendingRef.current = { noteId: selectedNote.id, title: nextTitle, doc: docRef.current };
    void flushPending();
  }

  function handleHighlightBlock(blockId: string) {
    const el = document.querySelector(`[data-block-id="${CSS.escape(blockId)}"]`);
    if (!(el instanceof HTMLElement)) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
    el.classList.add("ring-2", "ring-bic/40", "rounded-sm");
    setTimeout(() => el.classList.remove("ring-2", "ring-bic/40", "rounded-sm"), 1200);
  }

  async function handleSwitchMode(nextMode: "write" | "study") {
    if (nextMode === mode) return;
    if (nextMode === "study") {
      await flushPending();
      setStudyResults({});
      setErrorsSentNotice(false);
      setQuestionDraft(null);
    }
    review.clearNotice();
    setMode(nextMode);
  }

  const wrongQuestionIds = Object.entries(studyResults)
    .filter(([, result]) => result === "missed")
    .map(([id]) => id);
  const answeredCount = Object.keys(studyResults).length;

  async function handleSendErrorsToReview() {
    if (!selectedNote || wrongQuestionIds.length === 0) return;
    setSendingErrors(true);
    try {
      await enqueueStudyErrors(selectedNote.id, wrongQuestionIds);
      setErrorsSentNotice(true);
    } catch {
      setErrorsSentNotice(false);
    } finally {
      setSendingErrors(false);
    }
  }

  async function handleOpenMaterial() {
    if (!selectedNote || !selectedNote.sourceId) return;
    await flushPending();
    await onSaveNote(selectedNote.id, {
      materialOpenedAt: new Date().toISOString(),
    });
    const loaded = await fetchSource(selectedNote.sourceId);
    setSource(loaded);
    setMaterialOpened(true);
  }

  async function handleCreateNoteWithMaterial(input: {
    notebookId: string;
    title: string;
    content: string;
  }) {
    if (!selectedNote) return;
    await flushPending();
    const createdSource = await createTextSource(input);
    await onSaveNote(selectedNote.id, { sourceId: createdSource.id });
  }

  async function handleAttachPdfSource(input: { notebookId: string; file: File }) {
    if (!selectedNote) return;
    await flushPending();
    const createdSource = await uploadFileSource(input);
    await onSaveNote(selectedNote.id, { sourceId: createdSource.id });
  }

  async function handleAttachLinkSource(input: {
    notebookId: string;
    url: string;
    title?: string;
  }) {
    if (!selectedNote) return;
    await flushPending();
    const createdSource = await createLinkSource(input);
    await onSaveNote(selectedNote.id, { sourceId: createdSource.id });
  }

  async function handleRemoveSource(targetSourceId: string) {
    if (!selectedNote) return;
    await flushPending();
    await deleteSource(targetSourceId);
    setSource(null);
    await onSaveNote(selectedNote.id, {});
  }

  React.useEffect(() => {
    if (creatingNotebook) setMaterialPanelOpen(false);
  }, [creatingNotebook]);

  const { clearNotice } = review;
  React.useLayoutEffect(() => {
    clearNotice();
  }, [clearNotice, creatingNotebook]);

  function closeMaterialPanel() {
    setMaterialPanelOpen(false);
    requestAnimationFrame(() => materialButtonRef.current?.focus());
  }

  function openQuestionDraft(draft: QuestionAnchorDraft) {
    setMaterialPanelOpen(false);
    onLayoutChange({ marginOpen: true });
    setQuestionDraft(draft);
  }

  if (creatingNotebook || notebooks.length === 0) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col justify-center py-12">
        <div className="rounded-lg border border-margin-rule bg-paper p-8 shadow-sm">
          <ScreenHeading className="text-2xl">
            {notebooks.length > 0 ? messages.notebooks.newNotebook : messages.notebooks.emptyTitle}
          </ScreenHeading>
          <p className="mt-2 mb-6 text-sm text-ink-muted">{messages.notebooks.emptyDescription}</p>
          <NotebookForm
            onSubmit={onCreateNotebook}
            onCancel={notebooks.length > 0 ? onCancelCreateNotebook : undefined}
          />
        </div>
      </div>
    );
  }

  if (loadingNote && !selectedNote) {
    return (
      <div className="mx-auto flex w-full max-w-[680px] flex-col gap-4 py-12">
        <h1 className="sr-only">{messages.notes.loading}</h1>
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-5/6" />
      </div>
    );
  }

  if (!selectedNote && selectedNotebook) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col items-start justify-center py-16">
        <div className="w-full rounded-lg border border-margin-rule bg-paper p-8 shadow-sm">
          <ScreenHeading className="text-2xl">{selectedNotebook.name}</ScreenHeading>
          <p className="mt-2 text-sm text-ink-muted">{messages.notebooks.emptyNotebookTitle}</p>
          <p className="mt-1 mb-6 text-sm text-ink-muted">
            {messages.notebooks.emptyNotebookDescription}
          </p>
          <Button
            type="button"
            loading={creatingNoteIn(selectedNotebook.id)}
            onClick={() => onCreateNote(selectedNotebook.id)}
          >
            {messages.notebooks.writeFirstNote}
          </Button>
        </div>
      </div>
    );
  }

  if (!selectedNote) {
    return null;
  }

  const questionCount = approvedQuestions.length + (mode === "write" ? pendingQuestions.length : 0);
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
            {errorsSentNotice ? messages.study.errorsSentToast : messages.study.sendErrorsButton}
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
      {toolbarSlot && editorApi
        ? createPortal(
            <AnimatePresence initial={false}>
              {mode === "write" ? (
                <Reveal key="toolbar">
                  <EditorToolbar editor={editorApi.editor} onCreateQuestion={openQuestionDraft} />
                </Reveal>
              ) : null}
            </AnimatePresence>,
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
            pendingQuestions={pendingQuestions}
            review={review}
            editorApi={editorApi}
            open={layout.marginOpen}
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
              try {
                await deleteQuestion(id);
                setQuestions((prev) => prev.filter((q) => q.id !== id));
              } catch {
                onError(messages.margin.deleteError);
              }
            }}
            onHighlightBlock={handleHighlightBlock}
            pendingLocked={suggestingQuestions}
            aiReview={
              <AiReviewPanel
                noteId={selectedNote.id}
                hasPendingQuestions={pendingQuestions.length > 0}
                review={review}
                suggestionPending={suggestingQuestions}
                onSuggestingChange={setSuggestingQuestions}
                onPendingReplaced={(pending) =>
                  setQuestions((prev) => [
                    ...prev.filter((question) => question.status !== "pending"),
                    ...pending,
                  ])
                }
                onApplyCloze={(blockId, quote) => editorApi?.applyCloze(blockId, quote) ?? false}
                onHighlightBlock={handleHighlightBlock}
                getNoteText={() => extractNoteBlocks(docRef.current).map((block) => block.text)}
              />
            }
          />
        }
      >
        <ScreenHeading className="sr-only">
          {title.trim() || messages.notebooks.untitledNote}
        </ScreenHeading>
        <input
          type="text"
          aria-label={messages.notes.titlePlaceholder}
          placeholder={messages.notes.titlePlaceholder}
          value={title}
          readOnly={mode === "study"}
          onChange={(e) => {
            setTitle(e.target.value);
            scheduleSave(e.target.value, docRef.current);
          }}
          onBlur={() => flushTitle(title)}
          className="mb-5 min-h-11 w-full rounded-sm bg-transparent font-serif text-note-title-compact font-semibold text-ink placeholder:text-ink-muted/50 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-bic md:min-h-0 md:text-note-title"
        />
        <NoteEditor
          mode={mode}
          initialDoc={docRef.current}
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
}
