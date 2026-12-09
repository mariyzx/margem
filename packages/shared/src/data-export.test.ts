import { describe, expect, it } from "vitest";
import { DATA_EXPORT_VERSION, dataExportFileName, dataExportSchema } from "./data-export";

const at = "2026-12-09T12:00:00.000Z";

function validExport() {
  return {
    version: DATA_EXPORT_VERSION,
    exportedAt: at,
    profile: { name: "Ana", email: "ana@margem.local", avatarUrl: null, createdAt: at },
    notebooks: [{ id: "nb-1", name: "Redes", color: "bic", createdAt: at, updatedAt: at }],
    notes: [
      {
        id: "note-1",
        notebookId: "nb-1",
        title: "TCP",
        doc: { type: "doc", content: [] },
        sourceId: null,
        materialOpenedAt: null,
        createdAt: at,
        updatedAt: at,
      },
    ],
    sources: [
      {
        id: "src-1",
        notebookId: "nb-1",
        type: "file",
        title: "Aula.pdf",
        status: "ready",
        failureReason: null,
        url: null,
        content: null,
        extractedText: [{ page: 1, text: "Texto da aula" }],
        file: { name: "Aula.pdf", sizeBytes: 2048, mimeType: "application/pdf" },
        createdAt: at,
        updatedAt: at,
      },
    ],
    anchors: [
      {
        id: "anc-1",
        noteId: "note-1",
        blockId: "b1",
        quote: "três vias",
        prefix: "",
        suffix: "",
        status: "active",
        createdAt: at,
        updatedAt: at,
      },
    ],
    clozes: [
      {
        id: "cz-1",
        noteId: "note-1",
        anchorId: "anc-1",
        active: true,
        createdAt: at,
        updatedAt: at,
      },
    ],
    questions: [
      {
        id: "q-1",
        noteId: "note-1",
        anchorId: null,
        authorType: "self",
        text: "Por quê?",
        answer: "Porque sim",
        status: "approved",
        createdAt: at,
        updatedAt: at,
      },
    ],
    practiceItems: [
      {
        id: "p-1",
        notebookId: "nb-1",
        sourceId: "src-1",
        kind: "quiz",
        prompt: "Pergunta",
        answer: "Resposta",
        createdBy: "ai",
        status: "approved",
        createdAt: at,
        updatedAt: at,
      },
    ],
    reviewItems: [
      {
        id: "r-1",
        kind: "question",
        refId: "q-1",
        due: at,
        stability: 1.5,
        difficulty: 4.2,
        scheduledDays: 1,
        learningSteps: 0,
        reps: 1,
        lapses: 0,
        state: 2,
        lastReview: at,
        archivedAt: null,
        createdAt: at,
        updatedAt: at,
        history: [{ rating: "easy", reviewedAt: at }],
      },
    ],
    ai: {
      enabled: true,
      promptTarget: "chatgpt",
      features: {
        suggestClozesQuestions: true,
        gradeAnswers: true,
        explainAfterError: true,
        askNotebook: true,
      },
      credentials: [{ provider: "groq", keyLast4: "AAAA", createdAt: at }],
      usage: [{ feature: "grade-answer", provider: "groq", calls: 3, tokensIn: 10, tokensOut: 5 }],
    },
  };
}

describe("dataExportSchema", () => {
  it("accepts a complete export", () => {
    expect(dataExportSchema.parse(validExport()).version).toBe(1);
  });

  it("rejects another version", () => {
    expect(dataExportSchema.safeParse({ ...validExport(), version: 2 }).success).toBe(false);
  });

  it("rejects secret fields on a credential", () => {
    const data = validExport();
    const credential = { ...data.ai.credentials[0]!, encryptedKey: "v1.iv.tag.secret" };
    const result = dataExportSchema.safeParse({
      ...data,
      ai: { ...data.ai, credentials: [credential] },
    });
    expect(result.success).toBe(false);
  });

  it("rejects the storage key of a file", () => {
    const data = validExport();
    const source = { ...data.sources[0]!, storageKey: "sources/nb-1/x.pdf" };
    expect(dataExportSchema.safeParse({ ...data, sources: [source] }).success).toBe(false);
  });

  it("rejects unknown top-level sections such as sessions", () => {
    expect(dataExportSchema.safeParse({ ...validExport(), sessions: [] }).success).toBe(false);
  });
});

describe("dataExportFileName", () => {
  it("uses the UTC date", () => {
    expect(dataExportFileName(new Date("2026-12-09T23:30:00-03:00"))).toBe(
      "margem-export-2026-12-10.json",
    );
  });
});
