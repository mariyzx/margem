"use client";

import { MOTION_DURATIONS, MOTION_EASINGS } from "@margem/config/motion";
import { Button } from "@margem/ui";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import * as React from "react";
import { NoteWorkspace } from "../../components/note-workspace";
import { ScreenHeading, ScreenMain, ScreenTitle } from "../../components/screen-title";
import { useShell } from "../../components/shell-context";
import { useNotesScreen, useWorkspace } from "../../lib/use-workspace";
import { messages } from "../../messages/pt-br";

const EASE = [...MOTION_EASINGS.out] as [number, number, number, number];

export default function HomePage() {
  useNotesScreen();
  const [opened, setOpened] = React.useState(false);
  React.useLayoutEffect(() => setOpened(true), []);
  const workspace = useWorkspace();
  const { notebooks, currentNotebookId, selectedNote, creatingNotebook } = workspace;
  const { layout, updateLayout, topbarSlot, toolbarSlot } = useShell();
  const reduceMotion = useReducedMotion();
  const selectedNotebook = notebooks.find((notebook) => notebook.id === currentNotebookId) ?? null;
  const notebookName = selectedNotebook?.name ?? messages.appName;
  const contentKey =
    selectedNote?.id ?? (creatingNotebook ? "new-notebook" : (currentNotebookId ?? "empty"));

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
            key={contentKey}
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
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
              key={contentKey}
              notebooks={notebooks}
              selectedNotebook={selectedNotebook}
              selectedNote={selectedNote}
              loadingNote={workspace.loadingNote || !opened}
              creatingNotebook={creatingNotebook}
              onCancelCreateNotebook={workspace.cancelNewNotebook}
              onCreateNotebook={workspace.createNotebook}
              onCreateNote={workspace.createNote}
              creatingNoteIn={workspace.creatingNoteIn}
              onError={workspace.setError}
              onSaveNote={workspace.saveNote}
              layout={layout}
              onLayoutChange={updateLayout}
              topbarSlot={topbarSlot}
              toolbarSlot={toolbarSlot}
              noteScroll={workspace.noteScroll}
            />
          </m.div>
        </AnimatePresence>
      )}
    </ScreenMain>
  );
}
