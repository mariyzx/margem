import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import { Color } from "@tiptap/extension-color";
import { TextStyle } from "@tiptap/extension-text-style";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BlockId } from "./block-id";
import { Cloze } from "./cloze-mark";
import { getFlipOptions, SelectionToolbar } from "./selection-toolbar";

let editor: Editor | null = null;

afterEach(() => {
  cleanup();
  editor?.destroy();
  editor = null;
  document.body.innerHTML = "";
});

async function openToolbar() {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  const current = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [StarterKit, TextStyle, Color, Cloze, BlockId],
    content: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { blockId: "block" },
          content: [
            {
              type: "text",
              text: "O líder coordena o grupo",
              marks: [{ type: "textStyle", attrs: { color: "#059669" } }],
            },
          ],
        },
      ],
    },
  });
  editor = current;
  Object.defineProperty(current.view, "coordsAtPos", {
    value: () => ({ top: 100, bottom: 120, left: 20, right: 20 }),
  });
  current.commands.setTextSelection({ from: 3, to: 8 });
  const onCreateQuestion = vi.fn();
  render(<SelectionToolbar editor={current} onCreateQuestion={onCreateQuestion} />);
  const toolbar = await screen.findByRole("toolbar", {
    name: "Ações para o trecho selecionado",
  });
  return { current, toolbar, onCreateQuestion };
}

describe("getFlipOptions", () => {
  afterEach(() => {
    document.documentElement.style.removeProperty("--editor-header-height");
  });

  it("leaves room for the fixed header and the gap on mobile", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    expect(getFlipOptions()).toEqual({ padding: { top: 8, bottom: 8 } });
    document.documentElement.style.setProperty("--editor-header-height", "64px");
    expect(getFlipOptions()).toEqual({ padding: { top: 72, bottom: 8 } });
  });

  it("keeps the default position from 768 px", () => {
    const matchMedia = vi.fn(() => ({ matches: true }));
    vi.stubGlobal("matchMedia", matchMedia);
    document.documentElement.style.setProperty("--editor-header-height", "64px");
    expect(getFlipOptions()).toEqual({});
    expect(matchMedia).toHaveBeenCalledWith("(min-width: 768px)");
  });
});

describe("SelectionToolbar", () => {
  it("limits its width to the window from the first measurement on mobile", async () => {
    const { toolbar } = await openToolbar();
    expect(toolbar).toHaveClass("flex-wrap", "max-md:max-w-[calc(100vw-2rem)]");
    expect(toolbar.parentElement).toHaveClass("max-md:w-max");
  });

  it("has touch targets in the toolbar and the color popover on mobile", async () => {
    const { toolbar } = await openToolbar();
    const buttons = within(toolbar).getAllByRole("button");
    expect(buttons).toHaveLength(9);
    for (const button of buttons.slice(0, 7)) expect(button).toHaveClass("max-md:size-11");
    for (const button of buttons.slice(7)) expect(button).toHaveClass("max-md:min-h-11");

    fireEvent.click(within(toolbar).getByRole("button", { name: "Cor do texto" }));
    const colors = screen.getByRole("group", { name: "Cor do texto" });
    const swatch = within(colors).getByRole("button", { name: "Azul" });
    expect(swatch).toHaveClass("max-md:size-11");
    expect(swatch.parentElement).toHaveClass("grid-cols-6", "max-md:grid-cols-4");
    expect(colors.querySelector('input[type="color"]')).toHaveClass("max-md:size-11");
    expect(colors.querySelectorAll("button")[12]).toHaveClass("max-md:min-h-11");
  });

  it("keeps its commands and the selection", async () => {
    const { current, toolbar, onCreateQuestion } = await openToolbar();
    act(() => {
      fireEvent.click(within(toolbar).getByRole("button", { name: "Negrito" }));
    });
    expect(current.isActive("bold")).toBe(true);
    expect(current.state.selection).toMatchObject({ from: 3, to: 8 });
    fireEvent.click(within(toolbar).getByRole("button", { name: "Virar pergunta" }));
    expect(onCreateQuestion).toHaveBeenCalledWith(
      expect.objectContaining({ blockId: "block", quote: "líder" }),
    );
  });
});
