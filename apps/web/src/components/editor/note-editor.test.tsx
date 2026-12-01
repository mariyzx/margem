import type { NoteOrigin } from "@margem/shared";
import { act, render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NoteEditor, type NoteEditorApi } from "./note-editor";

const initialDoc = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      attrs: { blockId: "first", origin: "memory" },
      content: [{ type: "text", text: "Primeiro" }],
    },
  ],
};

describe("NoteEditor origin", () => {
  it("uses the new origin for blocks created after it changes", async () => {
    let api: NoteEditorApi | null = null;
    const onReady = (next: NoteEditorApi | null) => {
      api = next;
    };
    const onChangeDoc = vi.fn();
    const onCreateQuestion = vi.fn();
    const editorWith = (origin: NoteOrigin) => (
      <NoteEditor
        initialDoc={initialDoc}
        placeholder=""
        currentOrigin={origin}
        onChangeDoc={onChangeDoc}
        onCreateQuestion={onCreateQuestion}
        onReady={onReady}
      />
    );
    const view = render(editorWith("memory"));
    await waitFor(() => expect(api).not.toBeNull());
    const { editor } = api as unknown as NoteEditorApi;

    view.rerender(editorWith("material"));
    act(() => {
      editor.chain().setTextSelection(9).splitBlock().insertContent("Segundo").run();
    });

    const blocks: [string, NoteOrigin][] = [];
    editor.state.doc.forEach((node) => {
      blocks.push([node.textContent, node.attrs.origin as NoteOrigin]);
    });
    expect(blocks).toEqual([
      ["Primeiro", "memory"],
      ["Segundo", "material"],
    ]);
  });
});
