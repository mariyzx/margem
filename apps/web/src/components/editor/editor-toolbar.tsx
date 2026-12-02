"use client";

import { cn } from "@margem/config/cn";
import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { Bold, Code, Heading2, Highlighter, Italic, List, MessageSquarePlus } from "lucide-react";
import * as React from "react";
import { messages } from "../../messages/pt-br";
import { getQuestionDraft, hasUsableSelection, toggleCloze } from "./editor-actions";
import type { QuestionAnchorDraft } from "./selection-toolbar";

interface EditorToolbarProps {
  editor: Editor;
  onCreateQuestion: (draft: QuestionAnchorDraft) => void;
}

interface ToolProps {
  label: string;
  active?: boolean;
  disabled?: boolean;
  describedBy?: string;
  onClick: () => void;
  children: React.ReactNode;
}

function Tool({ label, active, disabled, describedBy, onClick, children }: ToolProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-describedby={describedBy}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-11 items-center gap-2 rounded-sm px-2.5 text-xs font-medium text-ink transition-colors duration-fast ease-margem-out hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-bic disabled:cursor-not-allowed disabled:text-ink-muted disabled:hover:bg-transparent md:min-h-9",
        active && "bg-selected",
      )}
    >
      {children}
      <span>{label}</span>
    </button>
  );
}

export function EditorToolbar({ editor, onCreateQuestion }: EditorToolbarProps) {
  const hintId = React.useId();
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      heading: current.isActive("heading", { level: 2 }),
      list: current.isActive("bulletList"),
      code: current.isActive("codeBlock"),
      cloze: current.isActive("cloze"),
      selection: hasUsableSelection(current),
      question: getQuestionDraft(current) !== null,
    }),
  });
  const icon = "h-4 w-4";

  return (
    <div
      role="group"
      aria-label={messages.editor.formattingLabel}
      className="flex flex-wrap items-center gap-0.5 border-b border-line bg-paper px-4 py-1.5"
    >
      <Tool
        label={messages.editor.bold}
        active={state.bold}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <Bold className={icon} strokeWidth={1.5} aria-hidden="true" />
      </Tool>
      <Tool
        label={messages.editor.italic}
        active={state.italic}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <Italic className={icon} strokeWidth={1.5} aria-hidden="true" />
      </Tool>
      <Tool
        label={messages.editor.blocks.h2.label}
        active={state.heading}
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
      >
        <Heading2 className={icon} strokeWidth={1.5} aria-hidden="true" />
      </Tool>
      <Tool
        label={messages.editor.blocks.bullet.label}
        active={state.list}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <List className={icon} strokeWidth={1.5} aria-hidden="true" />
      </Tool>
      <Tool
        label={messages.editor.blocks.code.label}
        active={state.code}
        onClick={() => editor.chain().focus().toggleCodeBlock().run()}
      >
        <Code className={icon} strokeWidth={1.5} aria-hidden="true" />
      </Tool>
      <span aria-hidden="true" className="mx-2 h-5 w-px bg-line" />
      <Tool
        label={messages.editor.clozeAction}
        active={state.cloze}
        disabled={!state.selection}
        describedBy={state.selection ? undefined : hintId}
        onClick={() => toggleCloze(editor)}
      >
        <Highlighter className={icon} strokeWidth={1.5} aria-hidden="true" />
      </Tool>
      <Tool
        label={messages.editor.questionAction}
        disabled={!state.question}
        describedBy={state.question ? undefined : hintId}
        onClick={() => {
          const draft = getQuestionDraft(editor);
          if (draft) onCreateQuestion(draft);
        }}
      >
        <MessageSquarePlus className={icon} strokeWidth={1.5} aria-hidden="true" />
      </Tool>
      {!state.selection || !state.question ? (
        <span id={hintId} className="text-xs text-ink-muted md:ml-auto">
          {messages.editor.selectionHint}
        </span>
      ) : null}
    </div>
  );
}
