import { z } from "zod";

export const anchorStatusSchema = z.enum(["active", "orphaned"]);
export type AnchorStatus = z.infer<typeof anchorStatusSchema>;

export const questionAuthorTypeSchema = z.enum(["self", "group", "ai"]);
export type QuestionAuthorType = z.infer<typeof questionAuthorTypeSchema>;

export const questionStatusSchema = z.enum(["pending", "approved", "discarded"]);
export type QuestionStatus = z.infer<typeof questionStatusSchema>;

export const anchorSchema = z.object({
  id: z.string(),
  noteId: z.string().nullable(),
  blockId: z.string(),
  quote: z.string(),
  prefix: z.string(),
  suffix: z.string(),
  status: anchorStatusSchema,
});
export type AnchorDto = z.infer<typeof anchorSchema>;

export const questionSchema = z.object({
  id: z.string(),
  noteId: z.string(),
  anchorId: z.string().nullable(),
  authorType: questionAuthorTypeSchema,
  authorId: z.string().nullable(),
  text: z.string(),
  answer: z.string(),
  status: questionStatusSchema,
  anchor: anchorSchema.nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type QuestionDto = z.infer<typeof questionSchema>;

export const createQuestionSchema = z.object({
  text: z.string().trim().min(1, "Escreva a pergunta").max(500, "Pergunta muito longa"),
  answer: z.string().trim().min(1, "Escreva a resposta").max(2000, "Resposta muito longa"),
  anchor: z
    .object({
      blockId: z.string().min(1),
      quote: z.string().trim().min(1),
      prefix: z.string().max(120).default(""),
      suffix: z.string().max(120).default(""),
    })
    .optional(),
});
export type CreateQuestionInput = z.infer<typeof createQuestionSchema>;

export const updateQuestionSchema = z.object({
  text: z.string().trim().min(1, "Escreva a pergunta").max(500, "Pergunta muito longa").optional(),
  answer: z
    .string()
    .trim()
    .min(1, "Escreva a resposta")
    .max(2000, "Resposta muito longa")
    .optional(),
});
export type UpdateQuestionInput = z.infer<typeof updateQuestionSchema>;

export const questionSuggestionsSchema = z.object({
  clozes: z.array(z.object({ blockId: z.string(), quote: z.string() })),
  questions: z.array(questionSchema),
});
export type QuestionSuggestionsDto = z.infer<typeof questionSuggestionsSchema>;

export const GRADE_ANSWERS_MAX_ITEMS = 20;

const writtenAnswerSchema = z
  .string()
  .trim()
  .min(1, "Escreva sua resposta antes")
  .max(2000, "Resposta muito longa");

export const gradeAnswersSchema = z.strictObject({
  items: z
    .array(z.strictObject({ questionId: z.string().min(1), answer: writtenAnswerSchema }))
    .min(1)
    .max(GRADE_ANSWERS_MAX_ITEMS)
    .refine((items) => new Set(items.map((item) => item.questionId)).size === items.length, {
      message: "Pergunta repetida",
    }),
});
export type GradeAnswersInput = z.infer<typeof gradeAnswersSchema>;

export const answerVerdictSchema = z.enum(["right", "partial", "wrong"]);
export type AnswerVerdict = z.infer<typeof answerVerdictSchema>;

export const gradedAnswerSchema = z.object({
  questionId: z.string(),
  verdict: answerVerdictSchema,
  missing: z.array(z.string()),
});
export type GradedAnswerDto = z.infer<typeof gradedAnswerSchema>;

export const explainAnswerSchema = z.strictObject({ answer: writtenAnswerSchema });
export type ExplainAnswerInput = z.infer<typeof explainAnswerSchema>;

export interface NoteBlockText {
  blockId: string;
  text: string;
}

export interface AnchorMatch {
  found: boolean;
  blockId: string;
}

export function textBlockSeparator(before: string, after: string): "" | " " {
  if (!before || !after) return "";
  return /\s/.test(before.charAt(before.length - 1)) || /\s/.test(after.charAt(0)) ? "" : " ";
}

function isTextNode(node: unknown): boolean {
  return !!node && typeof node === "object" && "text" in node && typeof node.text === "string";
}

function collectTexts(node: unknown, texts: string[]): void {
  if (!node || typeof node !== "object") return;
  const record = node as { text?: unknown; content?: unknown };
  if (typeof record.text === "string") {
    texts.push(record.text);
    return;
  }
  if (!Array.isArray(record.content)) return;
  for (const child of record.content) collectTexts(child, texts);
}

function extractGluedText(node: unknown): string {
  const texts: string[] = [];
  collectTexts(node, texts);
  return texts.join("");
}

function collectTextBlocks(node: unknown, textBlocks: string[]): void {
  if (!node || typeof node !== "object") return;
  const { content } = node as { content?: unknown };
  if (!Array.isArray(content) || content.some(isTextNode)) {
    const text = extractGluedText(node);
    if (text) textBlocks.push(text);
    return;
  }
  for (const child of content) collectTextBlocks(child, textBlocks);
}

function extractNodeText(node: unknown): string {
  const textBlocks: string[] = [];
  collectTextBlocks(node, textBlocks);
  return textBlocks
    .map((text, index) => textBlockSeparator(textBlocks[index - 1] ?? "", text) + text)
    .join("");
}

function collapseSpaces(text: string): string {
  return text.replace(/\s+/g, " ");
}

export function extractNoteBlocks(doc: Record<string, unknown>): NoteBlockText[] {
  const blocks = Array.isArray(doc.content) ? doc.content : [];
  const result: NoteBlockText[] = [];
  for (const rawBlock of blocks) {
    if (!rawBlock || typeof rawBlock !== "object") continue;
    const block = rawBlock as { attrs?: { blockId?: unknown } };
    const blockId = typeof block.attrs?.blockId === "string" ? block.attrs.blockId : "";
    const text = extractNodeText(block);
    if (blockId && text.trim()) result.push({ blockId, text });
  }
  return result;
}

function cachedTextReader(extractText: (node: unknown) => string): (block: object) => string {
  const texts = new Map<object, string>();
  return (block) => {
    let text = texts.get(block);
    if (text === undefined) {
      text = collapseSpaces(extractText(block));
      texts.set(block, text);
    }
    return text;
  };
}

type AnchorTarget = Pick<AnchorDto, "blockId" | "quote" | "prefix" | "suffix">;

export function createAnchorLocator(
  doc: Record<string, unknown>,
): (anchor: AnchorTarget) => AnchorMatch {
  const blocks = Array.isArray(doc.content) ? doc.content : [];
  const textReaders = [extractNodeText, extractGluedText].map(cachedTextReader);
  return (anchor) => locateAnchor(blocks, textReaders, anchor);
}

/**
 * Resolves a relative anchor against a TipTap JSON document.
 * Checks the original block first, then falls back to any block matching prefix + quote + suffix.
 */
export function resolveAnchorInDoc(
  doc: Record<string, unknown>,
  anchor: AnchorTarget,
): AnchorMatch {
  return createAnchorLocator(doc)(anchor);
}

function locateAnchor(
  blocks: unknown[],
  textReaders: ((block: object) => string)[],
  anchor: AnchorTarget,
): AnchorMatch {
  const quote = collapseSpaces(anchor.quote);
  const targetWithContext = collapseSpaces(`${anchor.prefix}${anchor.quote}${anchor.suffix}`);

  for (const rawBlock of blocks) {
    if (!rawBlock || typeof rawBlock !== "object") continue;
    const block = rawBlock as { attrs?: { blockId?: unknown } };
    const blockId = typeof block.attrs?.blockId === "string" ? block.attrs.blockId : "";
    if (blockId !== anchor.blockId) continue;

    for (const readText of textReaders) {
      const text = readText(block);
      if (text.includes(targetWithContext) || text.includes(quote)) {
        return { found: true, blockId };
      }
    }
  }

  for (const readText of textReaders) {
    for (const rawBlock of blocks) {
      if (!rawBlock || typeof rawBlock !== "object") continue;
      const block = rawBlock as { attrs?: { blockId?: unknown } };
      const blockId = typeof block.attrs?.blockId === "string" ? block.attrs.blockId : "";
      const text = readText(block);
      if (targetWithContext.length > quote.length && text.includes(targetWithContext)) {
        return { found: true, blockId };
      }
      if (text.includes(quote)) {
        return { found: true, blockId };
      }
    }
  }

  return { found: false, blockId: anchor.blockId };
}
