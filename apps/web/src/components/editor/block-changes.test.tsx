import type { NoteOrigin } from "@margem/shared";
import { act, render, waitFor } from "@testing-library/react";
import { Editor, type Extensions, type JSONContent } from "@tiptap/core";
import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import { Color } from "@tiptap/extension-color";
import Image from "@tiptap/extension-image";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import { TextStyle } from "@tiptap/extension-text-style";
import Underline from "@tiptap/extension-underline";
import { undoDepth } from "@tiptap/pm/history";
import type { Transaction } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { common, createLowlight } from "lowlight";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BlockId } from "./block-id";
import { BlockOrigin } from "./block-origin";
import { Callout } from "./callout-node";
import { Cloze } from "./cloze-mark";
import { NoteEditor, type NoteEditorApi } from "./note-editor";
import { findQuoteRange } from "./quote-range";

const lowlight = createLowlight(common);

let editor: Editor | null = null;

afterEach(() => {
  editor?.destroy();
  editor = null;
  document.body.innerHTML = "";
});

function block(
  type: string,
  blockId: string,
  text = "",
  origin: NoteOrigin = "memory",
  marks?: JSONContent["marks"],
): JSONContent {
  return {
    type,
    attrs: { blockId, origin, ...(type === "heading" ? { level: 2 } : {}) },
    ...(text ? { content: [{ type: "text", text, ...(marks ? { marks } : {}) }] } : {}),
  };
}

function item(...content: JSONContent[]): JSONContent {
  return { type: "listItem", content };
}

function list(blockId: string, ...content: JSONContent[]): JSONContent {
  return { type: "bulletList", attrs: { blockId, origin: "memory" }, content };
}

function press(target: Editor, key: string, init: KeyboardEventInit = {}) {
  target.view.dom.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }),
  );
}

function textblocks(target: Editor) {
  const blocks: { type: string; text: string; id: string; origin: NoteOrigin }[] = [];
  target.state.doc.descendants((node) => {
    if (!node.isTextblock) return;
    blocks.push({
      type: node.type.name,
      text: node.textContent,
      id: node.attrs.blockId as string,
      origin: node.attrs.origin as NoteOrigin,
    });
  });
  return blocks;
}

function quoteText(target: Editor, blockId: string, quote: string) {
  const range = findQuoteRange(target.state.doc, blockId, quote);
  return range ? target.state.doc.textBetween(range.from, range.to) : null;
}

const NEW_ID = expect.stringMatching(/^[0-9a-f-]{36}$/);

describe.each([
  { order: "BlockId first", originFirst: false },
  { order: "BlockOrigin first", originFirst: true },
])("blocks created by Enter ($order)", ({ originFirst }) => {
  function open(content: JSONContent[], origin: NoteOrigin = "material") {
    const blockOrigin = BlockOrigin.configure({ getOrigin: () => origin });
    const extensions: Extensions = [
      StarterKit.configure({ codeBlock: false }),
      CodeBlockLowlight.configure({ lowlight }),
      Placeholder.configure({ placeholder: "" }),
      Underline,
      TextStyle,
      Color,
      Link.configure({ openOnClick: false, autolink: true }),
      Image,
      Callout,
      Cloze,
      ...(originFirst ? [blockOrigin, BlockId] : [BlockId, blockOrigin]),
    ];
    editor = new Editor({
      element: document.body.appendChild(document.createElement("div")),
      extensions,
      content: { type: "doc", content },
    });
    return editor;
  }

  it("runs the two plugins in the reverse order of the extensions", () => {
    const keys = open([block("paragraph", "a")]).state.plugins.map((plugin) =>
      String((plugin as unknown as { key: string }).key),
    );
    const idIndex = keys.findIndex((key) => key.startsWith("blockId$"));
    const originIndex = keys.findIndex((key) => key.startsWith("blockOrigin$"));
    expect(Math.min(idIndex, originIndex)).toBeGreaterThanOrEqual(0);
    expect(idIndex < originIndex).toBe(originFirst);
  });

  describe.each<{ current: NoteOrigin; existing: NoteOrigin }>([
    { current: "material", existing: "memory" },
    { current: "memory", existing: "material" },
    { current: "memory", existing: "memory" },
  ])("current origin $current, existing $existing", ({ current, existing }) => {
    it.each(["paragraph", "heading", "callout"])(
      "creates the block after the end of a %s",
      (type) => {
        const target = open(
          [block(type, "a", "abc", existing), block("paragraph", "z", "z")],
          current,
        );
        target.commands.setTextSelection(4);
        press(target, "Enter");

        expect(textblocks(target)).toEqual([
          { type, text: "abc", id: "a", origin: existing },
          { type: "paragraph", text: "", id: NEW_ID, origin: current },
          { type: "paragraph", text: "z", id: "z", origin: "memory" },
        ]);
        expect(target.state.selection.from).toBe(6);
        expect(quoteText(target, "a", "abc")).toBe("abc");
      },
    );

    it.each(["paragraph", "heading", "callout"])(
      "creates the block above the start of a %s",
      (type) => {
        const target = open(
          [block(type, "a", "abc", existing), block("paragraph", "z", "z")],
          current,
        );
        target.commands.setTextSelection(1);
        press(target, "Enter");

        expect(textblocks(target)).toEqual([
          { type: "paragraph", text: "", id: NEW_ID, origin: current },
          { type, text: "abc", id: "a", origin: existing },
          { type: "paragraph", text: "z", id: "z", origin: "memory" },
        ]);
        expect(target.state.selection.from).toBe(3);
        expect(quoteText(target, "a", "abc")).toBe("abc");
      },
    );

    it.each(["paragraph", "heading", "callout"])("keeps both halves of a %s", (type) => {
      const target = open(
        [block(type, "a", "abcd", existing), block("paragraph", "z", "z")],
        current,
      );
      target.commands.setTextSelection(3);
      press(target, "Enter");

      expect(textblocks(target).slice(0, 2)).toEqual([
        { type, text: "ab", id: "a", origin: existing },
        { type, text: "cd", id: "a", origin: existing },
      ]);
      expect(target.state.selection.from).toBe(5);
      expect(quoteText(target, "a", "ab")).toBe("ab");
      expect(quoteText(target, "a", "cd")).toBe("cd");
    });

    it.each(["paragraph", "heading", "callout"])(
      "treats the block with the cursor as new in an empty %s",
      (type) => {
        const target = open(
          [block(type, "a", "", existing), block("paragraph", "z", "z")],
          current,
        );
        target.commands.setTextSelection(1);
        press(target, "Enter");

        expect(textblocks(target).slice(0, 2)).toEqual([
          { type, text: "", id: "a", origin: existing },
          { type: "paragraph", text: "", id: NEW_ID, origin: current },
        ]);
        expect(target.state.selection.from).toBe(3);
      },
    );
  });

  it("gives each block of repeated Enters its own id", () => {
    const target = open([block("paragraph", "a", "abc")]);
    target.commands.setTextSelection(1);
    for (let index = 0; index < 3; index++) press(target, "Enter");

    const blocks = textblocks(target);
    expect(blocks.map(({ text, origin }) => [text, origin])).toEqual([
      ["", "material"],
      ["", "material"],
      ["", "material"],
      ["abc", "memory"],
    ]);
    expect(blocks[3]!.id).toBe("a");
    expect(new Set(blocks.map(({ id }) => id)).size).toBe(4);
  });

  it("applies the rules after deleting a selection", () => {
    const target = open([block("paragraph", "a", "abc"), block("paragraph", "b", "def")]);
    target.commands.setTextSelection({ from: 1, to: 3 });
    press(target, "Enter");
    expect(textblocks(target)).toEqual([
      { type: "paragraph", text: "", id: NEW_ID, origin: "material" },
      { type: "paragraph", text: "c", id: "a", origin: "memory" },
      { type: "paragraph", text: "def", id: "b", origin: "memory" },
    ]);
  });

  describe("list items", () => {
    it("handles the end, the start and the middle without touching the list", () => {
      const cases = [
        { at: 6, texts: ["abc", ""], created: 1 },
        { at: 3, texts: ["", "abc"], created: 0 },
        { at: 4, texts: ["a", "bc"], created: -1 },
      ];
      for (const { at, texts, created } of cases) {
        const target = open([
          list("list", item(block("paragraph", "a", "abc"))),
          block("paragraph", "z", "z"),
        ]);
        target.commands.setTextSelection(at);
        press(target, "Enter");

        expect(textblocks(target).slice(0, 2)).toEqual(
          texts.map((text, index) => ({
            type: "paragraph",
            text,
            id: index === created ? NEW_ID : "a",
            origin: index === created ? "material" : "memory",
          })),
        );
        expect(target.state.doc.firstChild!.childCount).toBe(2);
        expect(target.state.doc.firstChild!.attrs).toMatchObject({
          blockId: "list",
          origin: "memory",
        });
        for (const text of texts.filter(Boolean)) {
          expect(quoteText(target, "a", text)).toBe(text);
        }
        target.destroy();
      }
    });

    it("splits an item at the start of its second paragraph", () => {
      const target = open([
        list("list", item(block("paragraph", "a", "a"), block("paragraph", "b", "b"))),
        block("paragraph", "z", "z"),
      ]);
      target.commands.setTextSelection(6);
      press(target, "Enter");
      expect(textblocks(target).slice(0, 3)).toEqual([
        { type: "paragraph", text: "a", id: "a", origin: "memory" },
        { type: "paragraph", text: "", id: NEW_ID, origin: "material" },
        { type: "paragraph", text: "b", id: "b", origin: "memory" },
      ]);
    });

    it("treats the block with the cursor as new when an empty first paragraph is split", () => {
      const target = open([
        list("list", item(block("paragraph", "a"), block("paragraph", "b", "b"))),
        block("paragraph", "z", "z"),
      ]);
      target.commands.setTextSelection(3);
      press(target, "Enter");
      expect(textblocks(target).slice(0, 3)).toEqual([
        { type: "paragraph", text: "", id: "a", origin: "memory" },
        { type: "paragraph", text: "", id: NEW_ID, origin: "material" },
        { type: "paragraph", text: "b", id: "b", origin: "memory" },
      ]);
      expect(target.state.selection.from).toBe(7);
    });

    it("keeps an empty item that Enter only moves out of its list", () => {
      const top = open([
        list("list", item(block("paragraph", "a", "a")), item(block("paragraph", "b"))),
        block("paragraph", "z", "z"),
      ]);
      top.commands.setTextSelection(8);
      press(top, "Enter");
      expect(top.state.doc.child(1).attrs).toMatchObject({ blockId: "b", origin: "memory" });
      top.destroy();

      const nested = open([
        list(
          "list",
          item(block("paragraph", "a", "a"), list("inner", item(block("paragraph", "b")))),
        ),
        block("paragraph", "z", "z"),
      ]);
      nested.commands.setTextSelection(8);
      press(nested, "Enter");
      expect(nested.state.doc.firstChild!.childCount).toBe(2);
      expect(textblocks(nested)[1]).toEqual({
        type: "paragraph",
        text: "",
        id: "b",
        origin: "memory",
      });
    });
  });

  describe("existing blocks", () => {
    const oldBlocks = () => [
      block("paragraph", "same", "abc"),
      block("paragraph", "same", "def"),
      block("paragraph", "same"),
      block("paragraph", "same"),
      block("paragraph", "z", "z"),
    ];

    it("does not rewrite old duplicated or empty blocks when opening or typing", async () => {
      const target = open(oldBlocks());
      const updates: boolean[] = [];
      target.on("update", ({ transaction }) => {
        updates.push(Boolean(transaction.getMeta("margem:init")));
      });
      await new Promise<void>((resolve) => target.on("create", () => resolve()));
      expect(updates.filter((init) => !init)).toEqual([]);
      const before = textblocks(target);
      expect(before.map(({ id, origin }) => [id, origin])).toEqual([
        ["same", "memory"],
        ["same", "memory"],
        ["same", "memory"],
        ["same", "memory"],
        ["z", "memory"],
      ]);

      target.commands.insertContentAt(11, "x");
      target.commands.insertContentAt(2, "y");
      expect(textblocks(target).map(({ id, origin }) => [id, origin])).toEqual(
        before.map(({ id, origin }) => [id, origin]),
      );
    });

    it("does not change the origin when the block type changes", () => {
      const target = open(oldBlocks());
      target.commands.setTextSelection(2);
      target.commands.toggleHeading({ level: 2 });
      const [changed, ...others] = textblocks(target);
      expect(changed).toEqual({ type: "heading", text: "abc", id: "same", origin: "memory" });
      expect(others.map(({ id, origin }) => [id, origin])).toEqual([
        ["same", "memory"],
        ["same", "memory"],
        ["same", "memory"],
        ["z", "memory"],
      ]);
    });

    it("changes only the block created among old duplicates", () => {
      const target = open(oldBlocks());
      target.commands.setTextSelection(4);
      press(target, "Enter");
      expect(textblocks(target).map(({ text, id, origin }) => [text, id, origin])).toEqual([
        ["abc", "same", "memory"],
        ["", NEW_ID, "material"],
        ["def", "same", "memory"],
        ["", "same", "memory"],
        ["", "same", "memory"],
        ["z", "z", "memory"],
      ]);
    });

    it("keeps the block when the same change splits it and joins it back", () => {
      const target = open([block("paragraph", "a", "abc")]);
      target.commands.setTextSelection(4);
      target.chain().splitBlock().joinBackward().run();
      expect(textblocks(target)).toEqual([
        { type: "paragraph", text: "abc", id: "a", origin: "memory" },
      ]);
    });

    it("finds the created block after the same change moves it", () => {
      const target = open([block("paragraph", "a", "abc")]);
      target.commands.setTextSelection(4);
      target
        .chain()
        .splitBlock()
        .insertContentAt(0, block("paragraph", "top", "top"))
        .run();
      expect(textblocks(target)).toEqual([
        { type: "paragraph", text: "top", id: "top", origin: "memory" },
        { type: "paragraph", text: "abc", id: "a", origin: "memory" },
        { type: "paragraph", text: "", id: NEW_ID, origin: "material" },
      ]);
    });

    it("keeps the attributes that a pasted break brings", () => {
      const target = open([block("paragraph", "a", "abc"), block("paragraph", "z", "z")]);
      target.commands.setTextSelection(4);
      target.view.pasteHTML(
        '<p data-pm-slice="1 1 []" data-block-id="x" data-origin="memory"></p>' +
          '<p data-block-id="y" data-origin="memory"></p>',
        new Event("paste") as ClipboardEvent,
      );
      expect(textblocks(target).slice(0, 2)).toEqual([
        { type: "paragraph", text: "abc", id: "a", origin: "memory" },
        { type: "paragraph", text: "", id: "y", origin: "memory" },
      ]);
    });

    it("fills attributes that were never set", async () => {
      const target = open(
        [{ type: "paragraph", content: [{ type: "text", text: "abc" }] }],
        "memory",
      );
      await new Promise<void>((resolve) => target.on("create", () => resolve()));
      expect(textblocks(target)).toEqual([
        { type: "paragraph", text: "abc", id: NEW_ID, origin: "memory" },
      ]);
    });
  });

  describe("type changes", () => {
    const pair = (type: string) => [
      block(type, "a", "aaa"),
      block(type, "b", "bbb", "material"),
      block("paragraph", "z", "z"),
    ];
    const formats: [string, string, (target: Editor) => void][] = [
      ["Heading", "heading", (target) => target.commands.toggleHeading({ level: 2 })],
      ["Heading 3", "heading", (target) => target.commands.toggleHeading({ level: 3 })],
      ["Code", "codeBlock", (target) => target.commands.toggleCodeBlock()],
      ["Callout", "callout", (target) => target.commands.setNode("callout")],
      ["Mod-Alt-0", "paragraph", (target) => press(target, "0", { ctrlKey: true, altKey: true })],
      ["Mod-Alt-2", "heading", (target) => press(target, "2", { ctrlKey: true, altKey: true })],
      ["Mod-Alt-c", "codeBlock", (target) => press(target, "c", { ctrlKey: true, altKey: true })],
    ];
    const sources = ["paragraph", "heading", "codeBlock", "callout"];
    const values = (target: Editor) =>
      textblocks(target)
        .filter(({ text }) => text)
        .map(({ text, id, origin }) => [text, id, origin]);

    describe.each(formats)("%s", (_name, _type, run) => {
      it.each(sources)("keeps the values of each selected %s, turned on and off", (source) => {
        const target = open(pair(source));
        target.commands.setTextSelection({ from: 2, to: 8 });
        const expected = [
          ["aaa", "a", "memory"],
          ["bbb", "b", "material"],
          ["z", "z", "memory"],
        ];
        run(target);
        expect(values(target)).toEqual(expected);
        expect([target.state.selection.from, target.state.selection.to]).toEqual([2, 8]);
        run(target);
        expect(values(target)).toEqual(expected);
        expect(quoteText(target, "a", "aaa")).toBe("aaa");
        expect(quoteText(target, "b", "bbb")).toBe("bbb");
      });

      it.each(sources)("keeps the values of one %s with the cursor in it", (source) => {
        const target = open(pair(source));
        target.commands.setTextSelection(3);
        run(target);
        expect(values(target)[0]).toEqual(["aaa", "a", "memory"]);
        expect(target.state.selection.from).toBe(3);
      });

      it("keeps the values of everything after selecting all", () => {
        const target = open(pair("paragraph"));
        target.commands.selectAll();
        run(target);
        expect(values(target)).toEqual([
          ["aaa", "a", "memory"],
          ["bbb", "b", "material"],
          ["z", "z", "memory"],
        ]);
      });

      it("keeps the values of selected list items", () => {
        const target = open([
          list(
            "list",
            item(block("paragraph", "a", "aaa")),
            item(block("paragraph", "b", "bbb", "material")),
          ),
          block("paragraph", "z", "z"),
        ]);
        target.commands.setTextSelection({ from: 4, to: 12 });
        run(target);
        expect(values(target)).toEqual([
          ["aaa", "a", "memory"],
          ["bbb", "b", "material"],
          ["z", "z", "memory"],
        ]);
      });
    });

    it("converts the type while it keeps the values", () => {
      const target = open(pair("paragraph"));
      target.commands.setTextSelection({ from: 2, to: 8 });
      target.commands.toggleHeading({ level: 2 });
      expect(textblocks(target).map(({ type }) => type)).toEqual([
        "heading",
        "heading",
        "paragraph",
      ]);
      expect(target.state.doc.firstChild!.attrs.level).toBe(2);
    });

    it.each([
      ["toggleBulletList", "bulletList"],
      ["toggleOrderedList", "orderedList"],
    ] as const)("%s keeps the text values and creates a wrapper for them", (command, type) => {
      for (const source of sources) {
        const target = open(pair(source));
        target.commands.setTextSelection({ from: 2, to: 8 });
        target.commands[command]();
        expect(values(target)).toEqual([
          ["aaa", "a", "memory"],
          ["bbb", "b", "material"],
          ["z", "z", "memory"],
        ]);
        const wrapper = target.state.doc.firstChild!;
        expect(wrapper.type.name).toBe(type);
        expect(wrapper.attrs).toMatchObject({ blockId: NEW_ID, origin: "memory" });
        target.commands[command]();
        expect(values(target).slice(0, 2)).toEqual([
          ["aaa", "a", "memory"],
          ["bbb", "b", "material"],
        ]);
        target.destroy();
      }
    });

    it("keeps the values of a heading turned into a list inside a blockquote", () => {
      const target = open([
        { type: "blockquote", content: [block("heading", "a", "aaa")] },
        block("paragraph", "z", "z"),
      ]);
      target.commands.setTextSelection(3);
      target.commands.toggleBulletList();
      expect(values(target)[0]).toEqual(["aaa", "a", "memory"]);
    });

    it("keeps the values of text moved by blockquote, Tab and Shift-Tab", () => {
      const quote = open(pair("heading"));
      quote.commands.setTextSelection({ from: 2, to: 8 });
      quote.commands.toggleBlockquote();
      quote.commands.toggleBlockquote();
      expect(values(quote).slice(0, 2)).toEqual([
        ["aaa", "a", "memory"],
        ["bbb", "b", "material"],
      ]);
      quote.destroy();

      const nested = open([
        list("list", item(block("paragraph", "a", "aaa")), item(block("paragraph", "b", "bbb"))),
        block("paragraph", "z", "z"),
      ]);
      nested.commands.setTextSelection(12);
      press(nested, "Tab");
      expect(nested.state.doc.firstChild!.childCount).toBe(1);
      press(nested, "Tab", { shiftKey: true });
      expect(nested.state.doc.firstChild!.childCount).toBe(2);
      expect(values(nested).slice(0, 2)).toEqual([
        ["aaa", "a", "memory"],
        ["bbb", "b", "memory"],
      ]);
      expect(nested.state.doc.firstChild!.attrs).toMatchObject({
        blockId: "list",
        origin: "memory",
      });
    });

    it.each([
      ["# ", "heading"],
      ["## ", "heading"],
      ["``` ", "codeBlock"],
      ["~~~ ", "codeBlock"],
      ["- ", "paragraph"],
      ["1. ", "paragraph"],
      ["> ", "paragraph"],
    ])("keeps the values when the input rule %j runs", (typed, type) => {
      for (const text of ["aaa", ""]) {
        const target = open([block("paragraph", "a", text), block("paragraph", "z", "z")]);
        target.commands.setTextSelection(1);
        for (const character of typed) {
          const { from, to } = target.state.selection;
          const deflt = () => target.state.tr.insertText(character, from, to);
          const handled = target.view.someProp("handleTextInput", (handle) =>
            handle(target.view, from, to, character, deflt),
          );
          if (!handled) target.view.dispatch(deflt());
        }
        expect(textblocks(target)[0]).toEqual({ type, text, id: "a", origin: "memory" });
        press(target, "z", { ctrlKey: true });
        expect(textblocks(target)[0]!.id).toBe("a");
        target.destroy();
      }
    });

    it("keeps the values when Backspace clears a code block", () => {
      const target = open([block("codeBlock", "a", "aaa"), block("paragraph", "z", "z")]);
      target.commands.setTextSelection(1);
      press(target, "Backspace");
      expect(textblocks(target)[0]).toEqual({
        type: "paragraph",
        text: "aaa",
        id: "a",
        origin: "memory",
      });
    });

    it("keeps the values when hard breaks become line breaks", () => {
      const target = open([
        {
          type: "paragraph",
          attrs: { blockId: "a", origin: "memory" },
          content: [{ type: "hardBreak" }, { type: "text", text: "aaa" }],
        },
        block("paragraph", "b", "bbb"),
        block("paragraph", "z", "z"),
      ]);
      target.commands.setTextSelection({ from: 2, to: 8 });
      target.commands.toggleCodeBlock();
      expect(values(target).slice(0, 2)).toEqual([
        ["\naaa", "a", "memory"],
        ["bbb", "b", "memory"],
      ]);
    });

    it("keeps the list values when the list type changes, also when nested", () => {
      const target = open([
        list(
          "list",
          item(block("paragraph", "a", "aaa"), list("inner", item(block("paragraph", "b", "bbb")))),
        ),
        block("paragraph", "z", "z"),
      ]);
      target.commands.setTextSelection(10);
      target.commands.toggleOrderedList();
      const inner = target.state.doc.firstChild!.firstChild!.child(1);
      expect(inner.type.name).toBe("orderedList");
      expect(inner.attrs).toMatchObject({ blockId: "inner", origin: "memory" });

      target.commands.setTextSelection(4);
      target.commands.toggleOrderedList();
      expect(target.state.doc.firstChild!.type.name).toBe("orderedList");
      expect(target.state.doc.firstChild!.attrs).toMatchObject({
        blockId: "list",
        origin: "memory",
      });
    });

    it("keeps the values of both parts when a format splits a list", () => {
      const target = open([
        list(
          "list",
          item(block("paragraph", "x", "xxx")),
          item(block("paragraph", "a", "aaa")),
          item(block("paragraph", "y", "yyy")),
        ),
        block("paragraph", "z", "z"),
      ]);
      target.commands.setTextSelection(11);
      target.commands.toggleHeading({ level: 2 });
      expect(values(target)[1]).toEqual(["aaa", "a", "memory"]);
      for (const index of [0, 2]) {
        expect(target.state.doc.child(index).attrs).toMatchObject({
          blockId: "list",
          origin: "memory",
        });
      }
    });

    describe("merged blocks", () => {
      const listOf = (type: string, id: string, text: string, origin: NoteOrigin): JSONContent => ({
        type,
        attrs: { blockId: id, origin },
        content: [item(block("paragraph", text, text, origin))],
      });

      it("keeps an existing list that joins a new one", () => {
        const target = open([
          block("heading", "a", "aaa"),
          listOf("bulletList", "list", "x", "memory"),
          block("paragraph", "z", "z"),
        ]);
        target.commands.setTextSelection(2);
        target.commands.toggleBulletList();
        expect(target.state.doc.childCount).toBe(2);
        expect(target.state.doc.firstChild!.attrs).toMatchObject({
          blockId: "list",
          origin: "memory",
        });
        expect(values(target)[0]).toEqual(["aaa", "a", "memory"]);
      });

      it.each<[NoteOrigin, NoteOrigin, NoteOrigin, NoteOrigin]>([
        ["material", "memory", "material", "memory"],
        ["material", "material", "memory", "memory"],
        ["memory", "material", "material", "memory"],
        ["material", "material", "material", "material"],
      ])("joins lists %s, %s and %s as %s", (first, middle, last, expected) => {
        const target = open([
          listOf("bulletList", "first", "x", first),
          listOf("orderedList", "middle", "a", middle),
          listOf("bulletList", "last", "y", last),
          block("paragraph", "z", "z"),
        ]);
        target.commands.setTextSelection(10);
        target.commands.toggleBulletList();
        expect(target.state.doc.childCount).toBe(2);
        expect(target.state.doc.firstChild!.attrs).toMatchObject({
          blockId: "first",
          origin: expected,
        });
        expect(values(target).slice(0, 3)).toEqual([
          ["x", "x", first],
          ["a", "a", middle],
          ["y", "y", last],
        ]);
      });

      it.each(["paragraph", "heading"])(
        "keeps memory when Backspace or Delete joins a %s to material text",
        (type) => {
          for (const [key, at] of [
            ["Backspace", 6],
            ["Delete", 4],
          ] as const) {
            const target = open([
              block("paragraph", "a", "aaa", "material"),
              block(type, "b", "bbb", "memory"),
              block("paragraph", "z", "z"),
            ]);
            const before = target.getJSON();
            target.commands.setTextSelection(at);
            press(target, key);
            expect(values(target)[0]).toEqual(["aaabbb", "a", "memory"]);
            expect(undoDepth(target.state)).toBe(1);
            press(target, "z", { ctrlKey: true });
            expect(target.getJSON()).toEqual(before);
            target.destroy();
          }
        },
      );

      it("ignores the origin of an empty block in a join", () => {
        const target = open([
          block("paragraph", "a", "aaa", "material"),
          block("paragraph", "b"),
          block("paragraph", "z", "z"),
        ]);
        target.commands.setTextSelection(6);
        press(target, "Backspace");
        expect(values(target)[0]).toEqual(["aaa", "a", "material"]);
      });

      it("uses the joined values on both halves when the same change splits them", () => {
        const target = open([
          block("paragraph", "a", "aaa", "material"),
          block("paragraph", "b", "bbb", "memory"),
          block("paragraph", "z", "z"),
        ]);
        target.commands.setTextSelection({ from: 4, to: 6 });
        press(target, "Enter");
        expect(values(target).slice(0, 2)).toEqual([
          ["aaa", "a", "memory"],
          ["bbb", "a", "memory"],
        ]);
      });
    });

    it.each([
      ["Heading", (target: Editor) => target.commands.toggleHeading({ level: 2 })],
      ["Code", (target: Editor) => target.commands.toggleCodeBlock()],
      ["Bullet list", (target: Editor) => target.commands.toggleBulletList()],
      ["Ordered list", (target: Editor) => target.commands.toggleOrderedList()],
    ])("undoes and redoes %s in one step and saves once", (_name, run) => {
      const target = open(pair("callout"));
      const before = target.getJSON();
      target.commands.setTextSelection({ from: 2, to: 8 });
      const saved: JSONContent[] = [];
      target.on("update", ({ editor: current }) => {
        saved.push(current.getJSON());
      });
      run(target);
      const after = target.getJSON();
      expect(saved).toEqual([after]);
      expect(undoDepth(target.state)).toBe(1);

      const appended: Transaction[] = [];
      target.on("transaction", ({ appendedTransactions }) => {
        appended.push(...appendedTransactions.filter((tr) => tr.docChanged));
      });
      press(target, "z", { ctrlKey: true });
      expect(target.getJSON()).toEqual(before);
      press(target, "z", { ctrlKey: true, shiftKey: true });
      expect(target.getJSON()).toEqual(after);
      expect(appended).toEqual([]);
    });

    it("keeps the active formatting when the type changes", () => {
      const target = open(pair("heading"));
      target.commands.setTextSelection(4);
      target.chain().toggleBulletList().toggleBold().run();
      expect(values(target)[0]).toEqual(["aaa", "a", "memory"]);
      expect(target.state.storedMarks?.map((mark) => mark.type.name)).toEqual(["bold"]);
    });

    it("fills attributes that the changed blocks never had", () => {
      const target = open([
        { type: "paragraph", content: [{ type: "text", text: "aaa" }] },
        block("paragraph", "b", "bbb"),
        block("paragraph", "z", "z"),
      ]);
      target.commands.setTextSelection({ from: 2, to: 8 });
      target.commands.toggleHeading({ level: 2 });
      expect(values(target).slice(0, 2)).toEqual([
        ["aaa", NEW_ID, "material"],
        ["bbb", "b", "memory"],
      ]);
    });

    describe("wrapper origin", () => {
      const listOf = (id: string, origin: NoteOrigin, ...blocks: JSONContent[]): JSONContent => ({
        type: "bulletList",
        attrs: { blockId: id, origin },
        content: blocks.map((content) => item(content)),
      });
      const top = (target: Editor, index = 0) => {
        const element = target.view.dom.children[index]!;
        return {
          type: target.state.doc.child(index).type.name,
          id: target.state.doc.child(index).attrs.blockId as string,
          origin: target.state.doc.child(index).attrs.origin as NoteOrigin,
          shown: element.getAttribute("data-origin"),
        };
      };
      const type = (target: Editor, typed: string) => {
        for (const character of typed) {
          const { from, to } = target.state.selection;
          const insert = () => target.state.tr.insertText(character, from, to);
          const handled = target.view.someProp("handleTextInput", (handle) =>
            handle(target.view, from, to, character, insert),
          );
          if (!handled) target.view.dispatch(insert());
        }
      };
      const shortcut = (key: string) => (target: Editor) => {
        press(target, key, { ctrlKey: true, shiftKey: true });
      };
      const wrappers: [string, string, (target: Editor) => void][] = [
        ["toggleBulletList", "bulletList", (target) => target.commands.toggleBulletList()],
        ["toggleOrderedList", "orderedList", (target) => target.commands.toggleOrderedList()],
        ["Mod-Shift-8", "bulletList", shortcut("8")],
        ["Mod-Shift-7", "orderedList", shortcut("7")],
      ];
      const contents: [string, NoteOrigin[], string[], NoteOrigin | "current"][] = [
        ["memory text", ["memory", "memory"], ["aaa", "bbb"], "memory"],
        ["material text", ["material", "material"], ["aaa", "bbb"], "material"],
        ["both origins", ["material", "memory"], ["aaa", "bbb"], "memory"],
        ["empty blocks", ["memory", "material"], ["", ""], "current"],
        ["memory text and an empty block", ["memory", "material"], ["aaa", ""], "memory"],
        ["material text and an empty block", ["material", "memory"], ["aaa", ""], "material"],
      ];

      describe.each<NoteOrigin>(["memory", "material"])("current origin %s", (current) => {
        describe.each(wrappers)("%s", (_name, listType, run) => {
          it.each(contents)("around %s", (_case, origins, texts, expected) => {
            for (const source of ["paragraph", "heading"]) {
              const target = open(
                [
                  block(source, "a", texts[0], origins[0]),
                  block(source, "b", texts[1], origins[1]),
                  block("paragraph", "z", "z"),
                ],
                current,
              );
              const before = target.getJSON();
              const first = texts[0]!.length + 1;
              target.commands.setTextSelection({ from: 1, to: first + 2 });
              run(target);
              const origin = expected === "current" ? current : expected;
              expect(top(target)).toEqual({ type: listType, id: NEW_ID, origin, shown: origin });
              expect(textblocks(target).slice(0, 2)).toEqual(
                texts.map((text, index) => ({
                  type: "paragraph",
                  text,
                  id: ["a", "b"][index],
                  origin: origins[index],
                })),
              );
              const after = target.getJSON();
              expect(undoDepth(target.state)).toBe(1);
              press(target, "z", { ctrlKey: true });
              expect(target.getJSON()).toEqual(before);
              press(target, "z", { ctrlKey: true, shiftKey: true });
              expect(target.getJSON()).toEqual(after);
              expect(top(target).shown).toBe(origin);
              target.destroy();
            }
          });
        });

        it.each([
          ["- ", "bulletList"],
          ["1. ", "orderedList"],
        ])("the input rule %j uses the text, not the typed characters", (typed, listType) => {
          for (const existing of ["memory", "material"] as const) {
            for (const text of ["aaa", ""]) {
              const target = open(
                [block("paragraph", "a", text, existing), block("paragraph", "z", "z")],
                current,
              );
              target.commands.setTextSelection(1);
              type(target, typed);
              const origin = text ? existing : current;
              expect(top(target)).toEqual({ type: listType, id: NEW_ID, origin, shown: origin });
              target.destroy();
            }
          }
        });

        it("the nested list created by Tab uses its own text", () => {
          for (const existing of ["memory", "material"] as const) {
            for (const text of ["bbb", ""]) {
              const target = open(
                [
                  listOf(
                    "list",
                    "material",
                    block("paragraph", "a", "aaa", "material"),
                    block("paragraph", "b", text, existing),
                  ),
                  block("paragraph", "z", "z"),
                ],
                current,
              );
              target.commands.setTextSelection(10);
              press(target, "Tab");
              const nested = target.state.doc.firstChild!.firstChild!.child(1);
              expect(nested.type.name).toBe("bulletList");
              expect(nested.attrs).toMatchObject({
                blockId: NEW_ID,
                origin: text ? existing : current,
              });
              expect(top(target)).toMatchObject({ id: "list", origin: "material" });
              target.destroy();
            }
          }
        });

        it("replaces removed lists with one that uses their text", () => {
          for (const [origins, expected] of [
            [["memory", "material"], "memory"],
            [["material", "material"], "material"],
          ] as [NoteOrigin[], NoteOrigin][]) {
            const target = open(
              [
                listOf("one", "memory", block("paragraph", "a", "aaa", origins[0])),
                listOf("two", "material", block("paragraph", "b", "bbb", origins[1])),
              ],
              current,
            );
            target.commands.selectAll();
            target.commands.toggleOrderedList();
            expect(top(target)).toMatchObject({ id: NEW_ID, origin: expected, shown: expected });
            expect(
              textblocks(target)
                .slice(0, 2)
                .map(({ id, origin }) => [id, origin]),
            ).toEqual([
              ["a", origins[0]],
              ["b", origins[1]],
            ]);
            target.destroy();
          }
        });
      });

      it("uses the current origin when the text has none", () => {
        for (const current of ["memory", "material"] as const) {
          const target = open(
            [
              { type: "paragraph", content: [{ type: "text", text: "aaa" }] },
              block("paragraph", "z", "z"),
            ],
            current,
          );
          target.commands.setTextSelection(2);
          target.commands.toggleBulletList();
          expect(top(target)).toMatchObject({ id: NEW_ID, origin: current, shown: current });
          target.destroy();
        }
      });

      it("never shows text that becomes memory in the same change as material", () => {
        for (const current of ["memory", "material"] as const) {
          const target = open(
            [
              block("paragraph", "a", "aaa", "material"),
              { type: "paragraph", content: [{ type: "text", text: "bbb" }] },
              block("paragraph", "z", "z"),
            ],
            current,
          );
          target.commands.setTextSelection({ from: 2, to: 8 });
          target.commands.toggleBulletList();
          expect(textblocks(target)[1]).toMatchObject({ text: "bbb", origin: current });
          expect(top(target)).toMatchObject({ id: NEW_ID, origin: current, shown: current });
          target.destroy();
        }
      });

      it.each<[NoteOrigin, NoteOrigin, NoteOrigin]>([
        ["memory", "material", "memory"],
        ["material", "memory", "memory"],
        ["material", "material", "material"],
      ])("joins %s text to a %s list above or below as %s", (text, existing, expected) => {
        const oldList = () => listOf("list", existing, block("paragraph", "x", "xxx", existing));
        const paragraph = () => block("paragraph", "a", "aaa", text);
        for (const [content, at] of [
          [[oldList(), paragraph()], 12],
          [[paragraph(), oldList()], 2],
        ] as [JSONContent[], number][]) {
          const target = open([...content, block("paragraph", "z", "z")], "material");
          target.commands.setTextSelection(at);
          target.commands.toggleBulletList();
          expect(target.state.doc.childCount).toBe(2);
          expect(top(target)).toEqual({
            type: "bulletList",
            id: "list",
            origin: expected,
            shown: expected,
          });
          target.destroy();
        }
      });

      it("the input rule joins memory text to a material list as memory", () => {
        const target = open([
          listOf("list", "material", block("paragraph", "x", "xxx", "material")),
          block("paragraph", "a", "aaa"),
          block("paragraph", "z", "z"),
        ]);
        target.commands.setTextSelection(10);
        type(target, "- ");
        expect(target.state.doc.childCount).toBe(2);
        expect(top(target)).toMatchObject({ id: "list", origin: "memory", shown: "memory" });
      });

      it("ignores an empty new item when it joins a material list", () => {
        const target = open(
          [
            listOf("list", "material", block("paragraph", "x", "xxx", "material")),
            block("paragraph", "a"),
            block("paragraph", "z", "z"),
          ],
          "memory",
        );
        target.commands.setTextSelection(10);
        target.commands.toggleBulletList();
        expect(target.state.doc.childCount).toBe(2);
        expect(top(target)).toMatchObject({ id: "list", origin: "material" });
      });

      it("keeps memory when joined lists only have it in their text", () => {
        const target = open([
          listOf("one", "material", block("paragraph", "a", "aaa", "material")),
          {
            ...listOf("two", "material", block("paragraph", "b", "bbb", "memory")),
            type: "orderedList",
          },
          block("paragraph", "z", "z"),
        ]);
        target.commands.setTextSelection(12);
        target.commands.toggleBulletList();
        expect(target.state.doc.childCount).toBe(2);
        expect(top(target)).toMatchObject({ id: "one", origin: "memory", shown: "memory" });
      });

      it("never changes a list that a command did not create or join", () => {
        const mismatched = () => [
          listOf(
            "list",
            "material",
            block("paragraph", "a", "aaa"),
            block("paragraph", "b", "bbb"),
            block("paragraph", "c", "ccc"),
          ),
          block("paragraph", "z", "z"),
        ];
        const changes: [string, number, (target: Editor) => void][] = [
          ["typing", 4, (target) => target.commands.insertContent("x")],
          ["Enter at the end", 6, (target) => press(target, "Enter")],
          ["Enter in the middle", 4, (target) => press(target, "Enter")],
          ["Tab", 11, (target) => press(target, "Tab")],
          ["bold", 4, (target) => target.commands.toggleBold()],
          ["a list type change", 4, (target) => target.commands.toggleOrderedList()],
          ["lifting an item out", 11, (target) => press(target, "Tab", { shiftKey: true })],
          [
            "another block becoming a heading",
            24,
            (target) => target.commands.toggleHeading({ level: 2 }),
          ],
        ];
        for (const [name, at, change] of changes) {
          const target = open(mismatched(), "memory");
          target.commands.setTextSelection(at);
          const before = target.state.doc;
          change(target);
          expect(target.state.doc.eq(before) && name !== "bold", name).toBe(false);
          expect(top(target), name).toMatchObject({ id: "list", origin: "material" });
          target.destroy();
        }
      });

      it("keeps the values on both lists when an item is lifted from the middle", () => {
        const target = open([
          listOf(
            "list",
            "memory",
            block("paragraph", "a", "aaa"),
            block("paragraph", "b", "bbb"),
            block("paragraph", "c", "ccc", "material"),
          ),
          block("paragraph", "z", "z"),
        ]);
        target.commands.setTextSelection(11);
        target.commands.toggleBulletList();
        expect(top(target, 0)).toMatchObject({ id: "list", origin: "memory" });
        expect(top(target, 2)).toMatchObject({ id: "list", origin: "memory" });
      });

      it("creates the list from the final text when the same change retypes a block", () => {
        const target = open([
          block("codeBlock", "a", "aaa"),
          block("callout", "b", "bbb", "material"),
          block("paragraph", "z", "z"),
        ]);
        target.commands.setTextSelection({ from: 2, to: 8 });
        target.commands.toggleBulletList();
        expect(top(target)).toMatchObject({ id: NEW_ID, origin: "memory", shown: "memory" });
      });

      it("keeps the values of a nested list that a lift copies", () => {
        const target = open([
          listOf("list", "memory", block("paragraph", "x", "xxx")),
          block("paragraph", "z", "z"),
        ]);
        target.commands.setContent({
          type: "doc",
          content: [
            {
              ...listOf("list", "memory"),
              content: [
                item(
                  block("paragraph", "x", "xxx"),
                  listOf(
                    "inner",
                    "material",
                    block("paragraph", "a", "aaa"),
                    block("paragraph", "b", "bbb"),
                  ),
                ),
              ],
            },
            block("paragraph", "z", "z"),
          ],
        });
        target.commands.setTextSelection(11);
        press(target, "Tab", { shiftKey: true });
        const lifted = target.state.doc.firstChild!.child(1);
        expect(lifted.firstChild!.attrs).toMatchObject({ blockId: "a", origin: "memory" });
        expect(lifted.child(1).textContent).toBe("bbb");
        expect(lifted.child(1).attrs).toMatchObject({ blockId: "inner", origin: "material" });
      });

      it("does not treat an existing outer list without values as new", () => {
        const target = open([
          {
            type: "bulletList",
            content: [item(block("paragraph", "a", "aaa")), item(block("paragraph", "b", "bbb"))],
          },
          block("paragraph", "z", "z"),
        ]);
        target.commands.setTextSelection(10);
        press(target, "Tab");
        expect(target.state.doc.firstChild!.childCount).toBe(1);
        expect(top(target)).toMatchObject({ id: NEW_ID, origin: "material" });
        expect(target.state.doc.firstChild!.firstChild!.child(1).attrs).toMatchObject({
          blockId: NEW_ID,
          origin: "memory",
        });
      });

      it.each<[string, number, string, string]>([
        ["two items at the start", 1, "<ul><li><p>X</p></li><li><p>Y</p></li></ul>", "Yaaa"],
        ["two items in the middle", 2, "<ul><li><p>X</p></li><li><p>Y</p></li></ul>", "Yaa"],
        ["one item at the start", 1, "<ul><li><p>X</p></li></ul>", "Xaaa"],
      ])("keeps memory text moved into a pasted list with %s", (_case, at, html, moved) => {
        const target = open([block("paragraph", "a", "aaa"), block("paragraph", "z", "z")]);
        const before = target.getJSON();
        const steps: string[] = [];
        target.on("transaction", ({ transaction }) => {
          steps.push(...transaction.steps.map((step) => String(step.toJSON().stepType)));
        });
        target.commands.setTextSelection(at);
        target.view.pasteHTML(html, new Event("paste") as ClipboardEvent);
        expect(steps).toContain("replaceAround");
        expect(textblocks(target).find((entry) => entry.text === moved)?.origin).toBe("memory");
        const origins: NoteOrigin[] = [];
        target.state.doc.descendants((node) => {
          if (node.type.name === "bulletList") origins.push(node.attrs.origin as NoteOrigin);
        });
        expect(origins).toEqual(["memory"]);

        const after = target.getJSON();
        target.commands.undo();
        expect(target.getJSON()).toEqual(before);
        target.commands.redo();
        expect(target.getJSON()).toEqual(after);
      });

      it("keeps material when a list is pasted into material text", () => {
        const target = open([
          block("paragraph", "a", "aaa", "material"),
          block("paragraph", "z", "z"),
        ]);
        target.commands.setTextSelection(1);
        target.view.pasteHTML(
          "<ul><li><p>X</p></li><li><p>Y</p></li></ul>",
          new Event("paste") as ClipboardEvent,
        );
        expect(textblocks(target).find((entry) => entry.text === "Yaaa")?.origin).toBe("material");
        expect(target.state.doc.firstChild?.attrs.origin).toBe("material");
      });

      it.each<[string, JSONContent[]]>([
        [
          "out of a list",
          [
            block("paragraph", "a", "ttt", "material"),
            list("l", item(block("paragraph", "b", "mmm"))),
          ],
        ],
        [
          "into a list",
          [
            {
              type: "bulletList",
              attrs: { blockId: "l", origin: "material" },
              content: [item(block("paragraph", "a", "ttt", "material"))],
            },
            block("paragraph", "b", "mmm"),
          ],
        ],
      ])("keeps memory text moved %s by a deletion", (_case, content) => {
        const target = open([...content, block("paragraph", "z", "z")]);
        const before = target.getJSON();
        const positions: Record<string, number> = {};
        target.state.doc.descendants((node, pos) => {
          if (node.isText) positions[node.text!] = pos;
        });
        target.commands.setTextSelection({
          from: positions.ttt! + 1,
          to: positions.mmm! + 1,
        });
        press(target, "Backspace");
        expect(textblocks(target).find((entry) => entry.text === "tmm")?.origin).toBe("memory");

        const after = target.getJSON();
        target.commands.undo();
        expect(target.getJSON()).toEqual(before);
        target.commands.redo();
        expect(target.getJSON()).toEqual(after);
      });
    });

    it("keeps the value that a block has when only the other one is missing", () => {
      const target = open([
        { ...block("paragraph", "a", "aaa"), attrs: { origin: "memory" } },
        { ...block("paragraph", "b", "bbb"), attrs: { blockId: "b" } },
        block("paragraph", "z", "z"),
      ]);
      target.commands.setTextSelection({ from: 2, to: 8 });
      target.commands.toggleHeading({ level: 2 });
      expect(values(target).slice(0, 2)).toEqual([
        ["aaa", NEW_ID, "memory"],
        ["bbb", "b", "material"],
      ]);
    });

    it("never gives the values of a removed block to the next one", () => {
      const target = open([
        block("paragraph", "a", "aaa"),
        block("paragraph", "b", "bbb", "material"),
        block("paragraph", "z", "z"),
      ]);
      target.commands.setTextSelection(2);
      target.chain().toggleHeading({ level: 2 }).deleteRange({ from: 0, to: 5 }).run();
      expect(values(target)).toEqual([
        ["bbb", "b", "material"],
        ["z", "z", "memory"],
      ]);
    });

    it.each<[string, string, (target: Editor) => void]>([
      ["deleting", "aab", (target) => press(target, "Backspace")],
      ["typing over", "aaXb", (target) => target.commands.insertContent("X")],
    ])("keeps the memory text after %s a selection across blocks", (_name, text, change) => {
      const target = open([
        block("paragraph", "a", "aaa", "material"),
        block("paragraph", "b", "bbb", "memory"),
        block("paragraph", "z", "z"),
      ]);
      const before = target.getJSON();
      target.commands.setTextSelection({ from: 3, to: 8 });
      change(target);
      expect(values(target)[0]).toEqual([text, "a", "memory"]);

      const after = target.getJSON();
      expect(undoDepth(target.state)).toBe(1);
      target.commands.undo();
      expect(target.getJSON()).toEqual(before);
      target.commands.redo();
      expect(target.getJSON()).toEqual(after);
    });

    it("keeps the first block's origin when the remaining text is material", () => {
      const target = open([
        block("paragraph", "a", "aaa", "memory"),
        block("paragraph", "b", "bbb", "material"),
        block("paragraph", "z", "z"),
      ]);
      target.commands.setTextSelection({ from: 3, to: 8 });
      press(target, "Backspace");
      expect(values(target)[0]).toEqual(["aab", "a", "memory"]);
    });

    it("keeps material when no memory text remains after the deletion", () => {
      const target = open([
        block("paragraph", "a", "aaa", "material"),
        block("paragraph", "b", "bbb", "memory"),
        block("paragraph", "z", "z"),
      ]);
      target.commands.setTextSelection({ from: 3, to: 9 });
      press(target, "Backspace");
      expect(values(target)[0]).toEqual(["aa", "a", "material"]);
    });

    it.each<[string, (target: Editor) => void]>([
      ["everything", (target) => target.commands.selectAll()],
      ["all the text", (target) => target.commands.setTextSelection({ from: 1, to: 4 })],
    ])("still starts a new block after selecting %s and deleting it", (_name, select) => {
      const target = open([block("paragraph", "a", "aaa")]);
      select(target);
      press(target, "Delete");
      expect(textblocks(target)).toEqual([
        { type: "paragraph", text: "", id: NEW_ID, origin: "material" },
      ]);
    });

    it.each<[string, number, string, string]>([
      ["start", 1, "X", "Yaaa"],
      ["middle", 2, "aX", "Yaa"],
    ])("keeps the memory text after blocks pasted at the %s", (_place, at, first, second) => {
      const target = open([block("paragraph", "a", "aaa"), block("paragraph", "z", "z")]);
      const before = target.getJSON();
      target.commands.setTextSelection(at);
      target.view.pasteHTML("<p>X</p><p>Y</p>", new Event("paste") as ClipboardEvent);
      expect(values(target).slice(0, 2)).toEqual([
        [first, "a", "memory"],
        [second, NEW_ID, "memory"],
      ]);

      target.commands.undo();
      expect(target.getJSON()).toEqual(before);
    });

    it("gives the current origin to blocks pasted after the end of a block", () => {
      const target = open([block("paragraph", "a", "aaa"), block("paragraph", "z", "z")]);
      target.commands.setTextSelection(4);
      target.view.pasteHTML("<p>X</p><p>Y</p>", new Event("paste") as ClipboardEvent);
      expect(values(target).slice(0, 2)).toEqual([
        ["aaaX", "a", "memory"],
        ["Y", NEW_ID, "material"],
      ]);
    });
  });

  describe("history", () => {
    it.each([
      ["end", "paragraph", 4],
      ["start", "paragraph", 1],
      ["start", "heading", 1],
      ["middle", "paragraph", 2],
    ])("undoes and redoes Enter at the %s of a %s in one step", (_case, type, at) => {
      const target = open([block(type, "a", "abc"), block("paragraph", "z", "z")]);
      const before = target.getJSON();
      target.commands.setTextSelection(at);
      press(target, "Enter");
      const after = target.getJSON();
      expect(undoDepth(target.state)).toBe(1);

      const appended: Transaction[] = [];
      target.on("transaction", ({ appendedTransactions }) => {
        appended.push(...appendedTransactions.filter((tr) => tr.docChanged));
      });
      press(target, "z", { ctrlKey: true });
      expect(target.getJSON()).toEqual(before);
      expect(undoDepth(target.state)).toBe(0);
      press(target, "z", { ctrlKey: true, shiftKey: true });
      expect(target.getJSON()).toEqual(after);
      expect(undoDepth(target.state)).toBe(1);
      press(target, "z", { ctrlKey: true });
      expect(target.getJSON()).toEqual(before);
      expect(appended).toEqual([]);
    });

    it("restores an old empty duplicate when a join is undone", () => {
      const target = open([
        block("paragraph", "same", "abc"),
        block("paragraph", "same"),
        block("paragraph", "z", "z"),
      ]);
      const before = target.getJSON();
      target.commands.setTextSelection(6);
      press(target, "Backspace");
      expect(target.state.doc.childCount).toBe(2);
      press(target, "z", { ctrlKey: true });
      expect(target.getJSON()).toEqual(before);
    });
  });

  it.each([
    ["the end of a paragraph", "paragraph", 4],
    ["the start of a paragraph", "paragraph", 1],
    ["the end of a heading", "heading", 4],
    ["the start of a heading", "heading", 1],
  ])("keeps the active formatting at %s", (_case, type, at) => {
    const target = open([block(type, "a", "abc"), block("paragraph", "z", "z")]);
    target.commands.setTextSelection(at);
    target.commands.toggleBold();
    press(target, "Enter");
    expect(target.state.storedMarks?.map((mark) => mark.type.name)).toEqual(["bold"]);
    expect(target.isActive("bold")).toBe(true);
  });

  it("keeps the formatting of the previous line in a list item", () => {
    const target = open([
      list("list", item(block("paragraph", "a", "abc", "memory", [{ type: "bold" }]))),
      block("paragraph", "z", "z"),
    ]);
    target.commands.setTextSelection(6);
    press(target, "Enter");
    expect(target.state.storedMarks?.map((mark) => mark.type.name)).toEqual(["bold"]);
  });

  describe("browser caret", () => {
    function focusAt(target: Editor, position: number) {
      Object.defineProperty(target.view, "coordsAtPos", {
        value: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
      });
      target.view.focus();
      target.commands.setTextSelection(position);
      expect(target.view.hasFocus()).toBe(true);
      const selection = document.getSelection()!;
      return { selection, collapse: vi.spyOn(selection, "collapse") };
    }

    it.each(["paragraph", "heading"])(
      "sets the caret again when a block is created above a %s",
      (type) => {
        const target = open([block(type, "a", "abc"), block("paragraph", "z", "z")]);
        const { selection, collapse } = focusAt(target, 1);
        press(target, "Enter");
        const text = target.view.dom.children[1]!.firstChild!;
        expect(collapse).toHaveBeenLastCalledWith(text, 0);
        expect([selection.anchorNode, selection.anchorOffset]).toEqual([text, 0]);
      },
    );

    it("leaves the caret alone during a composition or away from a block start", () => {
      const target = open([block("paragraph", "a", "abc"), block("paragraph", "z", "z")]);
      const { collapse } = focusAt(target, 1);
      Object.defineProperty(target.view, "composing", { value: true, configurable: true });
      press(target, "Enter");
      expect(textblocks(target)[0]!.text).toBe("abc");
      target.commands.splitBlock();
      expect(textblocks(target)[0]!.text).toBe("");
      expect(collapse).not.toHaveBeenCalled();

      Object.defineProperty(target.view, "composing", { value: false, configurable: true });
      target.commands.setTextSelection(5);
      collapse.mockClear();
      target.commands.insertContentAt(9, "y", { updateSelection: false });
      expect(textblocks(target)[2]!.text).toBe("zy");
      expect(collapse).not.toHaveBeenCalled();
    });
  });

  it("updates once with the final attributes and leaves the next change alone", () => {
    const target = open([block("paragraph", "a", "abc")]);
    const saved: JSONContent[] = [];
    const appended: Transaction[][] = [];
    target.on("update", ({ editor: current }) => {
      saved.push(current.getJSON());
    });
    target.on("transaction", ({ transaction, appendedTransactions }) => {
      if (!transaction.docChanged) return;
      appended.push(appendedTransactions.filter((tr) => tr.docChanged));
    });
    target.commands.setTextSelection(4);
    press(target, "Enter");
    expect(saved).toHaveLength(1);
    expect(saved[0]).toEqual(target.getJSON());
    expect(saved[0]!.content![1]!.attrs).toMatchObject({ blockId: NEW_ID, origin: "material" });
    expect(appended).toHaveLength(1);
    expect(appended[0]).toHaveLength(2);

    const created = textblocks(target)[1]!;
    target.commands.insertContent("d");
    expect(appended).toHaveLength(2);
    expect(appended[1]).toEqual([]);
    expect(textblocks(target)[1]).toEqual({ ...created, text: "d" });
  });
});

describe("NoteEditor", () => {
  it("does not save on open and saves the final attributes after Enter", async () => {
    const onChangeDoc = vi.fn();
    let api: NoteEditorApi | null = null;
    const onReady = (next: NoteEditorApi | null) => {
      api = next;
    };
    render(
      <NoteEditor
        initialDoc={{
          type: "doc",
          content: [
            block("paragraph", "same", "abc"),
            block("paragraph", "same"),
            block("paragraph", "z", "z"),
          ],
        }}
        placeholder=""
        currentOrigin="material"
        onChangeDoc={onChangeDoc}
        onCreateQuestion={vi.fn()}
        onReady={onReady}
      />,
    );
    await waitFor(() => expect(api).not.toBeNull());
    const target = api!.editor;
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(onChangeDoc).not.toHaveBeenCalled();

    act(() => {
      target.commands.setTextSelection(4);
      press(target, "Enter");
    });
    expect(onChangeDoc).toHaveBeenCalledTimes(1);
    const doc = onChangeDoc.mock.calls[0]![0] as JSONContent;
    expect(doc.content!.map((node) => [node.attrs!.blockId, node.attrs!.origin])).toEqual([
      ["same", "memory"],
      [NEW_ID, "material"],
      ["same", "memory"],
      ["z", "memory"],
    ]);
  });
});
