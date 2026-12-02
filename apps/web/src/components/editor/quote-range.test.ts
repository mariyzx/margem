import { extractNoteBlocks } from "@margem/shared";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { BlockId } from "./block-id";
import { Cloze } from "./cloze-mark";
import { findQuoteRange } from "./quote-range";

const schema = getSchema([StarterKit, Cloze, BlockId]);

const doc = schema.nodeFromJSON({
  type: "doc",
  content: [
    {
      type: "paragraph",
      attrs: { blockId: "b1" },
      content: [{ type: "text", text: "O UDP não garante entrega." }],
    },
    {
      type: "paragraph",
      attrs: { blockId: "b2" },
      content: [
        { type: "text", text: "O TCP faz o " },
        { type: "text", text: "three-way", marks: [{ type: "bold" }] },
        { type: "text", text: " handshake antes de enviar." },
      ],
    },
    {
      type: "bulletList",
      attrs: { blockId: "b3" },
      content: [
        {
          type: "listItem",
          content: [{ type: "paragraph", content: [{ type: "text", text: "janela " }] }],
        },
        {
          type: "listItem",
          content: [{ type: "paragraph", content: [{ type: "text", text: "deslizante" }] }],
        },
      ],
    },
  ],
});

function textAt(range: { from: number; to: number } | null) {
  return range ? doc.textBetween(range.from, range.to) : null;
}

describe("findQuoteRange", () => {
  it("finds a quote inside the right block", () => {
    expect(textAt(findQuoteRange(doc, "b1", "não garante"))).toBe("não garante");
  });

  it("crosses formatting marks inside the block", () => {
    expect(textAt(findQuoteRange(doc, "b2", "three-way handshake"))).toBe("three-way handshake");
  });

  it("searches top-level blocks like the API does, across list items", () => {
    expect(textAt(findQuoteRange(doc, "b3", "janela deslizante"))).toBe("janela deslizante");
  });

  it("finds a quote by the id of a paragraph inside a list", () => {
    const nested = schema.nodeFromJSON({
      type: "doc",
      content: [
        {
          type: "bulletList",
          attrs: { blockId: "list" },
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  attrs: { blockId: "item" },
                  content: [{ type: "text", text: "Atomicity: tudo ou nada" }],
                },
              ],
            },
          ],
        },
      ],
    });
    const range = findQuoteRange(nested, "item", "tudo ou nada");
    expect(range ? nested.textBetween(range.from, range.to) : null).toBe("tudo ou nada");
    const top = findQuoteRange(nested, "list", "tudo ou nada");
    expect(top ? nested.textBetween(top.from, top.to) : null).toBe("tudo ou nada");
  });

  it("keeps searching later blocks that share the id when the first one lacks the quote", () => {
    const dup = schema.nodeFromJSON({
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { blockId: "same" },
          content: [{ type: "text", text: "primeiro" }],
        },
        {
          type: "paragraph",
          attrs: { blockId: "same" },
          content: [{ type: "text", text: "segundo trecho" }],
        },
      ],
    });
    const range = findQuoteRange(dup, "same", "segundo");
    expect(range ? dup.textBetween(range.from, range.to) : null).toBe("segundo");
  });

  it("returns null when the text is not in that block anymore", () => {
    expect(findQuoteRange(doc, "b1", "three-way")).toBeNull();
    expect(findQuoteRange(doc, "b9", "UDP")).toBeNull();
    expect(findQuoteRange(doc, "b1", "   ")).toBeNull();
  });

  describe("with separated list items", () => {
    const paragraph = (...content: object[]) => ({ type: "paragraph", content });
    const text = (value: string, bold = false) => ({
      type: "text",
      text: value,
      ...(bold ? { marks: [{ type: "bold" }] } : {}),
    });
    const item = (...content: object[]) => ({ type: "listItem", content });
    const listDoc = schema.nodeFromJSON({
      type: "doc",
      content: [
        { type: "paragraph", attrs: { blockId: "intro" }, content: [text("Bancos")] },
        {
          type: "bulletList",
          attrs: { blockId: "list" },
          content: [
            item(paragraph(text("antes de escrever"))),
            item(paragraph(text("ACID", true), text(":Atomi"), text("city", true)), {
              type: "bulletList",
              content: [item(paragraph(text("Tudo ou nada")))],
            }),
            item(paragraph()),
            item(paragraph(text("com espaço "))),
            item(paragraph(text("fim"))),
          ],
        },
      ],
    });

    function selected(quote: string) {
      const range = findQuoteRange(listDoc, "list", quote);
      return range ? listDoc.textBetween(range.from, range.to, "|") : null;
    }

    it.each([
      ["escrever ACID:Atomicity", "escrever|ACID:Atomicity"],
      ["Atomicity Tudo ou nada com", "Atomicity|Tudo ou nada||com"],
      ["ACID:Atomicity", "ACID:Atomicity"],
      ["Tudo ou nada", "Tudo ou nada"],
      ["espaço fim", "espaço |fim"],
      ["fim", "fim"],
    ])("selects exactly %j", (quote, expected) => {
      expect(selected(quote)).toBe(expected);
    });

    it("returns null when the text across the items is gone", () => {
      expect(selected("escrever Tudo ou nada")).toBeNull();
    });

    it.each(["escreverACID:Atomicity", "AtomicityTudo ou nadacom"])(
      "does not match the glued quote %j",
      (quote) => {
        expect(selected(quote)).toBeNull();
      },
    );

    it("does not build a word from the end of one item and the start of the next", () => {
      const wordsDoc = schema.nodeFromJSON({
        type: "doc",
        content: [
          {
            type: "bulletList",
            attrs: { blockId: "words" },
            content: [item(paragraph(text("marca"))), item(paragraph(text("saldo")))],
          },
        ],
      });
      expect(findQuoteRange(wordsDoc, "words", "casa")).toBeNull();
    });

    it("returns exact positions at the end of a large list", () => {
      const words = Array.from({ length: 3000 }, (_, index) => `item${index}`);
      const largeDoc = schema.nodeFromJSON({
        type: "doc",
        content: [
          {
            type: "bulletList",
            attrs: { blockId: "large" },
            content: words.map((word) => item(paragraph(text(word)))),
          },
        ],
      });
      const end = largeDoc.content.size - 3;
      expect(findQuoteRange(largeDoc, "large", "item2998 item2999")).toEqual({
        from: end - "item2998item2999".length - 4,
        to: end,
      });
      expect(findQuoteRange(largeDoc, "large", words.join(" "))).toEqual({ from: 3, to: end });
    });

    it("finds the whole text the API reads from each block", () => {
      const blocks = extractNoteBlocks(listDoc.toJSON() as Record<string, unknown>);
      expect(blocks).toEqual([
        { blockId: "intro", text: "Bancos" },
        {
          blockId: "list",
          text: "antes de escrever ACID:Atomicity Tudo ou nada com espaço fim",
        },
      ]);
      const selections = blocks.map((block) => {
        const range = findQuoteRange(listDoc, block.blockId, block.text);
        return range ? listDoc.textBetween(range.from, range.to, "|") : null;
      });
      expect(selections).toEqual([
        "Bancos",
        "antes de escrever|ACID:Atomicity|Tudo ou nada||com espaço |fim",
      ]);
    });
  });
});
