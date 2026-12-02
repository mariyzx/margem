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
        className="relative inline-grid grid-cols-2 rounded-md bg-ground p-0.5"
      >
        <span
          aria-hidden="true"
          className={cn(
            "absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-md shadow-xs transition-[translate,background-color] duration-base ease-margem-out",
            props.mode === "study" ? "translate-x-full bg-marker-soft" : "bg-paper",
          )}
        />
        <button
          type="button"
          aria-pressed={props.mode === "write"}
          onClick={() => props.onModeChange("write")}
          className={cn(control, "relative hover:bg-transparent")}
        >
          {messages.study.writeMode}
        </button>
        <button
          type="button"
          aria-pressed={props.mode === "study"}
          onClick={() => props.onModeChange("study")}
          className={cn(control, "relative hover:bg-transparent")}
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
