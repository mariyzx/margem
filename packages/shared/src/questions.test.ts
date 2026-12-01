import {
  createAnchorLocator,
  explainAnswerSchema,
  extractNoteBlocks,
  gradeAnswersSchema,
  resolveAnchorInDoc,
} from "./questions";
import { describe, expect, it } from "vitest";

function paragraph(...texts: string[]) {
  return { type: "paragraph", content: texts.map((text) => ({ type: "text", text })) };
}

function listItem(...content: unknown[]) {
  return { type: "listItem", content };
}

function bulletList(...items: unknown[]) {
  return { type: "bulletList", content: items };
}

function docWithList(...items: unknown[]) {
  return {
    type: "doc",
    content: [{ ...bulletList(...items), attrs: { blockId: "list" } }],
  };
}

describe("resolveAnchorInDoc", () => {
  const doc = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        attrs: { blockId: "b1" },
        content: [{ type: "text", text: "TCP garante entrega ordenada dos pacotes na rede." }],
      },
    ],
  };

  it("finds quote inside original block", () => {
    const res = resolveAnchorInDoc(doc, {
      blockId: "b1",
      quote: "entrega ordenada",
      prefix: "TCP garante ",
      suffix: " dos pacotes",
    });
    expect(res).toEqual({ found: true, blockId: "b1" });
  });

  it("returns found: false when quote was removed", () => {
    const res = resolveAnchorInDoc(doc, {
      blockId: "b1",
      quote: "trecho apagado",
      prefix: "",
      suffix: "",
    });
    expect(res.found).toBe(false);
  });

  describe("across list items", () => {
    const listDoc = docWithList(
      listItem(paragraph("Precisamos ter schema antes de escrever")),
      listItem(paragraph("ACID:", "Atomicity")),
      listItem(paragraph("Tudo ou nada")),
    );

    it.each([
      {
        name: "new anchor",
        anchor: { blockId: "list", quote: "escrever ACID:Atomicity", prefix: "", suffix: "" },
      },
      {
        name: "new anchor by its quote when context is saved too",
        anchor: {
          blockId: "list",
          quote: "escrever ACID:Atomicity",
          prefix: "antes de ",
          suffix: " Tudo ou nada",
        },
      },
      {
        name: "old glued anchor",
        anchor: { blockId: "list", quote: "escreverACID:Atomicity", prefix: "", suffix: "" },
      },
      {
        name: "old glued anchor by its quote when glued context is saved too",
        anchor: {
          blockId: "list",
          quote: "escreverACID:Atomicity",
          prefix: "antes de ",
          suffix: "Tudo ou nada",
        },
      },
      {
        name: "quote inside one item regardless of its old glued context",
        anchor: {
          blockId: "list",
          quote: "ACID:Atomicity",
          prefix: "antes de escrever",
          suffix: "Tudo ou nada",
        },
      },
      {
        name: "new anchor whose block id changed",
        anchor: { blockId: "gone", quote: "escrever ACID:Atomicity", prefix: "", suffix: "" },
      },
      {
        name: "old glued anchor whose block id changed",
        anchor: {
          blockId: "gone",
          quote: "escreverACID:Atomicity",
          prefix: "antes de ",
          suffix: "Tudo ou nada",
        },
      },
    ])("finds a $name", ({ anchor }) => {
      expect(resolveAnchorInDoc(listDoc, anchor)).toEqual({ found: true, blockId: "list" });
    });

    it.each(["escrever ACID:Atomicity", "escreverACID:Atomicity"])(
      "does not find %j after one of the items was deleted",
      (quote) => {
        const edited = docWithList(
          listItem(paragraph("Precisamos ter schema antes de escrever")),
          listItem(paragraph("Tudo ou nada")),
        );
        expect(
          resolveAnchorInDoc(edited, {
            blockId: "list",
            quote,
            prefix: "antes de ",
            suffix: "Tudo ou nada",
          }).found,
        ).toBe(false);
      },
    );

    it("finds an editor anchor that has extra spaces between the items", () => {
      const spaced = docWithList(
        listItem(paragraph("janela ")),
        listItem(paragraph()),
        listItem(paragraph("deslizante")),
      );
      expect(
        resolveAnchorInDoc(spaced, {
          blockId: "inner-paragraph",
          quote: "janela   deslizante",
          prefix: "",
          suffix: "",
        }),
      ).toEqual({ found: true, blockId: "list" });
    });

    it("prefers the separated text of another block over a glued match", () => {
      const doc = {
        type: "doc",
        content: [
          {
            ...bulletList(listItem(paragraph("a")), listItem(paragraph("b"))),
            attrs: { blockId: "glued" },
          },
          { ...paragraph("ab"), attrs: { blockId: "exact" } },
        ],
      };
      expect(
        resolveAnchorInDoc(doc, { blockId: "gone", quote: "ab", prefix: "", suffix: "" }),
      ).toEqual({ found: true, blockId: "exact" });
    });
  });
});

describe("createAnchorLocator", () => {
  it("gives the same result as resolveAnchorInDoc when reused", () => {
    const doc = {
      type: "doc",
      content: [
        { ...paragraph("TCP garante entrega"), attrs: { blockId: "intro" } },
        {
          ...bulletList(listItem(paragraph("antes de escrever")), listItem(paragraph("ACID"))),
          attrs: { blockId: "list" },
        },
      ],
    };
    const anchors = [
      { blockId: "list", quote: "escreverACID", prefix: "", suffix: "" },
      { blockId: "list", quote: "escrever ACID", prefix: "", suffix: "" },
      { blockId: "list", quote: "apagado", prefix: "antes ", suffix: "" },
      { blockId: "list", quote: "entrega", prefix: "garante ", suffix: "" },
      { blockId: "gone", quote: "escreverACID", prefix: "", suffix: "" },
      { blockId: "intro", quote: "TCP", prefix: "", suffix: "" },
    ];
    const locate = createAnchorLocator(doc);
    const expected = [
      { found: true, blockId: "list" },
      { found: true, blockId: "list" },
      { found: false, blockId: "list" },
      { found: true, blockId: "intro" },
      { found: true, blockId: "list" },
      { found: true, blockId: "intro" },
    ];

    expect(anchors.map(locate)).toEqual(expected);
    expect(anchors.map((anchor) => resolveAnchorInDoc(doc, anchor))).toEqual(expected);
  });
});

describe("extractNoteBlocks", () => {
  it("keeps the exact text of a large list", () => {
    const words = Array.from({ length: 3000 }, (_, index) => `item${index}`);
    const doc = docWithList(...words.map((word) => listItem(paragraph(word))));
    expect(extractNoteBlocks(doc)).toEqual([{ blockId: "list", text: words.join(" ") }]);
  });

  it.each([
    {
      name: "separates list items",
      items: [listItem(paragraph("um")), listItem(paragraph("dois"))],
      text: "um dois",
    },
    {
      name: "separates nested lists",
      items: [
        listItem(
          paragraph("um"),
          bulletList(listItem(paragraph("um ponto um")), listItem(paragraph("um ponto dois"))),
        ),
        listItem(paragraph("dois")),
      ],
      text: "um um ponto um um ponto dois dois",
    },
    {
      name: "separates paragraphs inside the same item",
      items: [listItem(paragraph("primeiro"), paragraph("segundo"))],
      text: "primeiro segundo",
    },
    {
      name: "keeps marks in the middle of a word together",
      items: [listItem(paragraph("anti", "corpo", "s")), listItem(paragraph("B"))],
      text: "anticorpos B",
    },
    {
      name: "adds no space around empty items",
      items: [
        listItem(paragraph()),
        listItem(paragraph("um")),
        listItem(paragraph()),
        listItem(paragraph("dois")),
        listItem(paragraph()),
      ],
      text: "um dois",
    },
    {
      name: "adds no second space when the text already has one",
      items: [
        listItem(paragraph("um ")),
        listItem(paragraph("dois")),
        listItem(paragraph(" três")),
      ],
      text: "um dois três",
    },
  ])("$name", ({ items, text }) => {
    expect(extractNoteBlocks(docWithList(...items))).toEqual([{ blockId: "list", text }]);
  });

  it("separates paragraphs inside a blockquote", () => {
    const doc = {
      type: "doc",
      content: [
        {
          type: "blockquote",
          attrs: { blockId: "quote" },
          content: [paragraph("primeiro"), paragraph("segundo")],
        },
      ],
    };
    expect(extractNoteBlocks(doc)).toEqual([{ blockId: "quote", text: "primeiro segundo" }]);
  });

  it("returns top-level blocks with an id and some text, nested text joined", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "paragraph", attrs: { blockId: "b1" }, content: [{ type: "text", text: "TCP" }] },
        { type: "paragraph", attrs: { blockId: "b2" }, content: [] },
        { type: "paragraph", content: [{ type: "text", text: "sem id" }] },
        {
          type: "bulletList",
          attrs: { blockId: "b3" },
          content: [
            { type: "listItem", content: [{ type: "text", text: "um " }] },
            { type: "listItem", content: [{ type: "text", text: "dois" }] },
          ],
        },
      ],
    };
    expect(extractNoteBlocks(doc)).toEqual([
      { blockId: "b1", text: "TCP" },
      { blockId: "b3", text: "um dois" },
    ]);
  });
});

describe("gradeAnswersSchema", () => {
  it("accepts 1 to 20 written answers and trims them", () => {
    expect(
      gradeAnswersSchema.parse({ items: [{ questionId: "q1", answer: "  porque sim  " }] }),
    ).toEqual({ items: [{ questionId: "q1", answer: "porque sim" }] });
  });

  it.each([
    { items: [] },
    { items: [{ questionId: "q1", answer: "   " }] },
    {
      items: [
        { questionId: "q1", answer: "a" },
        { questionId: "q1", answer: "b" },
      ],
    },
    { items: Array.from({ length: 21 }, (_, i) => ({ questionId: `q${i}`, answer: "a" })) },
  ])("rejects %j", (body) => {
    expect(gradeAnswersSchema.safeParse(body).success).toBe(false);
  });
});

describe("explainAnswerSchema", () => {
  it("requires the person's attempt", () => {
    expect(explainAnswerSchema.safeParse({}).success).toBe(false);
    expect(explainAnswerSchema.safeParse({ answer: " " }).success).toBe(false);
    expect(explainAnswerSchema.safeParse({ answer: "TCP confirma" }).success).toBe(true);
  });
});
