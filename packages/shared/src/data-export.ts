import { z } from "zod";
import { aiCredentialProviderSchema, aiFeaturesSchema, aiPromptTargetSchema } from "./ai";
import { notebookColorSchema } from "./notebooks";
import { anchorStatusSchema, questionAuthorTypeSchema, questionStatusSchema } from "./questions";
import { reviewKindSchema, reviewRatingSchema } from "./reviews";
import { sourceStatusSchema, sourceTypeSchema } from "./sources";
import { practiceKindSchema, practiceStatusSchema } from "./studio";

export const DATA_EXPORT_VERSION = 1;

const timestamp = z.string();
const timestamps = { createdAt: timestamp, updatedAt: timestamp };

export const dataExportProfileSchema = z.strictObject({
  name: z.string().nullable(),
  email: z.string(),
  avatarUrl: z.string().nullable(),
  createdAt: timestamp,
});

export const dataExportNotebookSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  color: notebookColorSchema,
  ...timestamps,
});

export const dataExportNoteSchema = z.strictObject({
  id: z.string(),
  notebookId: z.string(),
  title: z.string(),
  doc: z.unknown(),
  sourceId: z.string().nullable(),
  materialOpenedAt: timestamp.nullable(),
  ...timestamps,
});

export const dataExportSourceSchema = z.strictObject({
  id: z.string(),
  notebookId: z.string(),
  type: sourceTypeSchema,
  title: z.string(),
  status: sourceStatusSchema,
  failureReason: z.string().nullable(),
  url: z.string().nullable(),
  content: z.string().nullable(),
  extractedText: z.array(z.strictObject({ page: z.number().int().nullable(), text: z.string() })),
  file: z
    .strictObject({
      name: z.string(),
      sizeBytes: z.number().int().nullable(),
      mimeType: z.string(),
    })
    .nullable(),
  ...timestamps,
});

export const dataExportAnchorSchema = z.strictObject({
  id: z.string(),
  noteId: z.string(),
  blockId: z.string(),
  quote: z.string(),
  prefix: z.string(),
  suffix: z.string(),
  status: anchorStatusSchema,
  ...timestamps,
});

export const dataExportClozeSchema = z.strictObject({
  id: z.string(),
  noteId: z.string(),
  anchorId: z.string(),
  active: z.boolean(),
  ...timestamps,
});

export const dataExportQuestionSchema = z.strictObject({
  id: z.string(),
  noteId: z.string(),
  anchorId: z.string().nullable(),
  authorType: questionAuthorTypeSchema,
  text: z.string(),
  answer: z.string(),
  status: questionStatusSchema,
  ...timestamps,
});

export const dataExportPracticeItemSchema = z.strictObject({
  id: z.string(),
  notebookId: z.string(),
  sourceId: z.string(),
  kind: practiceKindSchema,
  prompt: z.string(),
  answer: z.string(),
  createdBy: z.enum(["self", "ai"]),
  status: practiceStatusSchema,
  ...timestamps,
});

export const dataExportReviewItemSchema = z.strictObject({
  id: z.string(),
  kind: reviewKindSchema,
  refId: z.string(),
  due: timestamp,
  stability: z.number(),
  difficulty: z.number(),
  scheduledDays: z.number().int(),
  learningSteps: z.number().int(),
  reps: z.number().int(),
  lapses: z.number().int(),
  state: z.number().int(),
  lastReview: timestamp.nullable(),
  archivedAt: timestamp.nullable(),
  ...timestamps,
  history: z.array(z.strictObject({ rating: reviewRatingSchema, reviewedAt: timestamp })),
});

export const dataExportAiSchema = z.strictObject({
  enabled: z.boolean(),
  promptTarget: aiPromptTargetSchema,
  features: aiFeaturesSchema,
  credentials: z.array(
    z.strictObject({
      provider: aiCredentialProviderSchema,
      keyLast4: z.string(),
      createdAt: timestamp,
    }),
  ),
  usage: z.array(
    z.strictObject({
      feature: z.string(),
      provider: z.enum(["local", "openrouter", "groq"]),
      calls: z.number().int(),
      tokensIn: z.number().int(),
      tokensOut: z.number().int(),
    }),
  ),
});

export const dataExportSchema = z.strictObject({
  version: z.literal(DATA_EXPORT_VERSION),
  exportedAt: timestamp,
  profile: dataExportProfileSchema,
  notebooks: z.array(dataExportNotebookSchema),
  notes: z.array(dataExportNoteSchema),
  sources: z.array(dataExportSourceSchema),
  anchors: z.array(dataExportAnchorSchema),
  clozes: z.array(dataExportClozeSchema),
  questions: z.array(dataExportQuestionSchema),
  practiceItems: z.array(dataExportPracticeItemSchema),
  reviewItems: z.array(dataExportReviewItemSchema),
  ai: dataExportAiSchema,
});
export type DataExport = z.infer<typeof dataExportSchema>;

export function dataExportFileName(now: Date): string {
  return `margem-export-${now.toISOString().slice(0, 10)}.json`;
}
