import type { Editor } from "@tiptap/core";
import type { QuestionAnchorDraft } from "./selection-toolbar";
import "./cloze-mark";
import { findQuoteRange } from "./quote-range";

export function hasUsableSelection(editor: Editor): boolean {
  const { from, to, empty } = editor.state.selection;
  if (empty || editor.isActive("codeBlock")) return false;
  return editor.state.doc.textBetween(from, to, " ").trim().length > 0;
}

export function getQuestionDraft(editor: Editor): QuestionAnchorDraft | null {
  if (!hasUsableSelection(editor)) return null;
  const { from, to, $from } = editor.state.selection;
  const blockId = $from.parent.attrs.blockId;
  if (typeof blockId !== "string" || !blockId) return null;

  const blockStart = $from.start();
  const blockEnd = $from.end();
  return {
    blockId,
    quote: editor.state.doc.textBetween(from, to, " ").trim(),
    prefix: editor.state.doc.textBetween(Math.max(blockStart, from - 40), from, " ").slice(-40),
    suffix: editor.state.doc
      .textBetween(to, Math.max(to, Math.min(blockEnd, to + 40)), " ")
      .slice(0, 40),
  };
}

export function toggleCloze(editor: Editor): boolean {
  return hasUsableSelection(editor) && editor.chain().focus().toggleCloze().run();
}

function readFiniteTop(read: () => number | undefined): number | null {
  try {
    const top = read();
    return typeof top === "number" && Number.isFinite(top) ? top : null;
  } catch {
    return null;
  }
}

export function getAnchorTop(
  editor: Editor,
  anchor: { blockId: string; quote: string },
): number | null {
  const quoteTop = readFiniteTop(() => {
    const range = findQuoteRange(editor.state.doc, anchor.blockId, anchor.quote);
    return range ? editor.view.coordsAtPos(range.from).top : undefined;
  });
  if (quoteTop !== null) return quoteTop;
  return readFiniteTop(
    () =>
      editor.view.dom
        .querySelector(`[data-block-id="${CSS.escape(anchor.blockId)}"]`)
        ?.getBoundingClientRect().top,
  );
}
