import { act, fireEvent, render, screen } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BlockId } from "./block-id";
import { Cloze } from "./cloze-mark";
import { getAnchorTop, getQuestionDraft, hasUsableSelection, toggleCloze } from "./editor-actions";
import { EditorToolbar } from "./editor-toolbar";

let editor: Editor | null = null;

function createEditor() {
  editor = new Editor({
    element: document.createElement("div"),
    extensions: [StarterKit, Cloze, BlockId],
    content: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { blockId: "block" },
          content: [{ type: "text", text: "O líder coordena o grupo" }],
        },
      ],
    },
  });
  return editor;
}

afterEach(() => {
  editor?.destroy();
  editor = null;
});

describe("editor actions", () => {
  it("prepares a question and toggles a cloze from the same selection", () => {
    const current = createEditor();
    current.commands.setTextSelection({ from: 3, to: 8 });
    expect(hasUsableSelection(current)).toBe(true);
    expect(getQuestionDraft(current)).toEqual({
      blockId: "block",
      quote: "líder",
      prefix: "O ",
      suffix: " coordena o grupo",
    });
    expect(toggleCloze(current)).toBe(true);
    expect(current.isActive("cloze")).toBe(true);
  });

  it("does nothing without a selection", () => {
    const current = createEditor();
    current.commands.setTextSelection(1);
    expect(hasUsableSelection(current)).toBe(false);
    expect(getQuestionDraft(current)).toBeNull();
    expect(toggleCloze(current)).toBe(false);
  });
});

describe("getAnchorTop", () => {
  it("reads the quote position without changing the document or selection", () => {
    const current = createEditor();
    current.commands.setTextSelection({ from: 3, to: 8 });
    const coordsAtPos = vi.fn(() => ({ top: 120, bottom: 140, left: 0, right: 0 }));
    Object.defineProperty(current.view, "coordsAtPos", { value: coordsAtPos });
    const before = current.getJSON();
    const selection = current.state.selection.toJSON();

    expect(getAnchorTop(current, { blockId: "block", quote: "coordena" })).toBe(120);
    expect(coordsAtPos).toHaveBeenCalledWith(9);
    expect(current.getJSON()).toEqual(before);
    expect(current.state.selection.toJSON()).toEqual(selection);
  });

  it("falls back to the block and returns null when nothing can be measured", () => {
    const current = createEditor();
    const element = current.view.dom.querySelector('[data-block-id="block"]') as HTMLElement;
    element.getBoundingClientRect = () => ({ top: 64 }) as DOMRect;

    expect(getAnchorTop(current, { blockId: "block", quote: "sumiu" })).toBe(64);
    expect(getAnchorTop(current, { blockId: "missing", quote: "sumiu" })).toBeNull();
  });

  it.each([
    [
      "throws",
      () => {
        throw new Error("no layout");
      },
    ],
    ["is not finite", () => ({ top: Number.NaN, bottom: 0, left: 0, right: 0 })],
  ])("uses the block when the quote position %s", (_case, coordsAtPos) => {
    const current = createEditor();
    Object.defineProperty(current.view, "coordsAtPos", { value: coordsAtPos });
    const element = current.view.dom.querySelector('[data-block-id="block"]') as HTMLElement;

    element.getBoundingClientRect = () => ({ top: 64 }) as DOMRect;
    expect(getAnchorTop(current, { blockId: "block", quote: "líder" })).toBe(64);

    element.getBoundingClientRect = () => ({ top: Number.NaN }) as DOMRect;
    expect(getAnchorTop(current, { blockId: "block", quote: "líder" })).toBeNull();

    element.getBoundingClientRect = () => {
      throw new Error("no layout");
    };
    expect(getAnchorTop(current, { blockId: "block", quote: "líder" })).toBeNull();
  });
});

describe("EditorToolbar", () => {
  it("enables study actions only for a selection and creates a question", () => {
    const current = createEditor();
    const onCreateQuestion = vi.fn();
    render(<EditorToolbar editor={current} onCreateQuestion={onCreateQuestion} />);
    const question = screen.getByRole("button", { name: "Pergunta" });
    const cloze = screen.getByRole("button", { name: "Lacuna" });
    expect(question).toBeDisabled();
    expect(cloze).toBeDisabled();
    const hint = "Selecione um trecho pra usar Lacuna ou Pergunta.";
    expect(screen.getByText(hint)).toBeInTheDocument();
    expect(question).toHaveAccessibleDescription(hint);
    expect(cloze).toHaveAccessibleDescription(hint);

    act(() => {
      current.commands.setTextSelection({ from: 3, to: 8 });
    });
    expect(question).toBeEnabled();
    expect(cloze).toBeEnabled();
    expect(screen.queryByText(hint)).toBeNull();
    expect(fireEvent.mouseDown(question)).toBe(false);
    fireEvent.click(question);
    expect(onCreateQuestion).toHaveBeenCalledWith(
      expect.objectContaining({ blockId: "block", quote: "líder" }),
    );
  });

  it("applies a cloze from the toolbar and reflects it as pressed", () => {
    const current = createEditor();
    render(<EditorToolbar editor={current} onCreateQuestion={vi.fn()} />);
    act(() => {
      current.commands.setTextSelection({ from: 3, to: 8 });
    });
    const cloze = screen.getByRole("button", { name: "Lacuna" });
    expect(cloze).toHaveAttribute("aria-pressed", "false");
    act(() => {
      fireEvent.click(cloze);
    });
    expect(current.isActive("cloze")).toBe(true);
    expect(screen.getByRole("button", { name: "Lacuna" })).toHaveAttribute("aria-pressed", "true");
  });

  it("shows when a format is active", () => {
    const current = createEditor();
    render(<EditorToolbar editor={current} onCreateQuestion={vi.fn()} />);
    act(() => {
      current.commands.setTextSelection({ from: 3, to: 8 });
      current.commands.toggleBold();
    });
    expect(screen.getByRole("button", { name: "Negrito" })).toHaveAttribute("aria-pressed", "true");
  });
});
