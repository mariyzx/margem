import { Injectable, NotFoundException } from "@nestjs/common";
import { aiFeaturesSchema, DATA_EXPORT_VERSION, type DataExport } from "@margem/shared";
import { withSpan } from "../observability/tracing";
import { PrismaService } from "../prisma/prisma.service";

const UPLOADED_FILE_MIME_TYPE = "application/pdf";
const BY_CREATION = { createdAt: "asc" } as const;

const iso = (date: Date) => date.toISOString();
const isoOrNull = (date: Date | null) => (date ? date.toISOString() : null);
const stamps = (row: { createdAt: Date; updatedAt: Date }) => ({
  createdAt: iso(row.createdAt),
  updatedAt: iso(row.updatedAt),
});

@Injectable()
export class AccountExportService {
  constructor(private readonly prisma: PrismaService) {}

  async build(userId: string): Promise<DataExport> {
    return withSpan("account.export", {}, async (span) => {
      const data = await this.collect(userId);
      span.setAttribute("export.notes", data.notes.length);
      span.setAttribute("export.sources", data.sources.length);
      return data;
    });
  }

  private async collect(userId: string): Promise<DataExport> {
    const ownNotebook = { ownerId: userId, deletedAt: null };
    const ownNote = { authorId: userId, deletedAt: null, notebook: ownNotebook };

    const user = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      select: { name: true, email: true, avatarUrl: true, createdAt: true },
    });
    if (!user) throw new NotFoundException("Resource not found");

    const [
      notebooks,
      notes,
      sources,
      anchors,
      clozes,
      questions,
      practiceItems,
      reviewItems,
      aiSettings,
      aiCredentials,
      aiUsage,
    ] = await Promise.all([
      this.prisma.notebook.findMany({ where: ownNotebook, orderBy: BY_CREATION }),
      this.prisma.note.findMany({ where: ownNote, orderBy: BY_CREATION }),
      this.prisma.source.findMany({
        where: { deletedAt: null, notebook: ownNotebook },
        orderBy: BY_CREATION,
        include: {
          chunks: { select: { page: true, text: true }, orderBy: { ord: "asc" } },
        },
      }),
      this.prisma.anchor.findMany({
        where: { deletedAt: null, note: ownNote },
        orderBy: BY_CREATION,
      }),
      this.prisma.cloze.findMany({
        where: { deletedAt: null, note: ownNote },
        orderBy: BY_CREATION,
      }),
      this.prisma.question.findMany({
        where: { deletedAt: null, note: ownNote },
        orderBy: BY_CREATION,
      }),
      this.prisma.practiceItem.findMany({
        where: { deletedAt: null, notebook: ownNotebook, source: { deletedAt: null } },
        orderBy: BY_CREATION,
      }),
      this.prisma.reviewItem.findMany({
        where: { userId, deletedAt: null },
        orderBy: BY_CREATION,
        include: {
          logs: { select: { rating: true, reviewedAt: true }, orderBy: { reviewedAt: "asc" } },
        },
      }),
      this.prisma.aiSettings.findUnique({
        where: { userId },
        select: { enabled: true, promptTarget: true, features: true },
      }),
      this.prisma.aiCredential.findMany({
        where: { userId },
        select: { provider: true, keyLast4: true, createdAt: true },
        orderBy: BY_CREATION,
      }),
      this.prisma.aiUsage.groupBy({
        by: ["feature", "provider"],
        where: { userId },
        _count: { _all: true },
        _sum: { tokensIn: true, tokensOut: true },
        orderBy: [{ feature: "asc" }, { provider: "asc" }],
      }),
    ]);

    const exportedRefs = new Set([
      ...clozes.map((cloze) => `cloze:${cloze.id}`),
      ...questions.map((question) => `question:${question.id}`),
      ...practiceItems.map((item) => `practice:${item.id}`),
    ]);
    const reviewedItems = reviewItems.filter((item) =>
      exportedRefs.has(`${item.kind}:${item.refId}`),
    );

    return {
      version: DATA_EXPORT_VERSION,
      exportedAt: iso(new Date()),
      profile: {
        name: user.name,
        email: user.email,
        avatarUrl: user.avatarUrl,
        createdAt: iso(user.createdAt),
      },
      notebooks: notebooks.map((notebook) => ({
        id: notebook.id,
        name: notebook.name,
        color: notebook.color,
        ...stamps(notebook),
      })),
      notes: notes.map((note) => ({
        id: note.id,
        notebookId: note.notebookId,
        title: note.title,
        doc: note.doc,
        sourceId: note.sourceId,
        materialOpenedAt: isoOrNull(note.materialOpenedAt),
        ...stamps(note),
      })),
      sources: sources.map((source) => ({
        id: source.id,
        notebookId: source.notebookId,
        type: source.type,
        title: source.title,
        status: source.status,
        failureReason: source.failureReason,
        url: source.url,
        content: source.content,
        extractedText: source.chunks.map((chunk) => ({ page: chunk.page, text: chunk.text })),
        file:
          source.type === "file"
            ? { name: source.title, sizeBytes: source.sizeBytes, mimeType: UPLOADED_FILE_MIME_TYPE }
            : null,
        ...stamps(source),
      })),
      anchors: anchors.flatMap((anchor) =>
        anchor.noteId
          ? [
              {
                id: anchor.id,
                noteId: anchor.noteId,
                blockId: anchor.blockId,
                quote: anchor.quote,
                prefix: anchor.prefix,
                suffix: anchor.suffix,
                status: anchor.status,
                ...stamps(anchor),
              },
            ]
          : [],
      ),
      clozes: clozes.map((cloze) => ({
        id: cloze.id,
        noteId: cloze.noteId,
        anchorId: cloze.anchorId,
        active: cloze.active,
        ...stamps(cloze),
      })),
      questions: questions.map((question) => ({
        id: question.id,
        noteId: question.noteId,
        anchorId: question.anchorId,
        authorType: question.authorType,
        text: question.text,
        answer: question.answer,
        status: question.status,
        ...stamps(question),
      })),
      practiceItems: practiceItems.map((item) => ({
        id: item.id,
        notebookId: item.notebookId,
        sourceId: item.sourceId,
        kind: item.kind,
        prompt: item.prompt,
        answer: item.answer,
        createdBy: item.createdBy,
        status: item.status,
        ...stamps(item),
      })),
      reviewItems: reviewedItems.map((item) => ({
        id: item.id,
        kind: item.kind,
        refId: item.refId,
        due: iso(item.due),
        stability: item.stability,
        difficulty: item.difficulty,
        scheduledDays: item.scheduledDays,
        learningSteps: item.learningSteps,
        reps: item.reps,
        lapses: item.lapses,
        state: item.state,
        lastReview: isoOrNull(item.lastReview),
        archivedAt: isoOrNull(item.archivedAt),
        ...stamps(item),
        history: item.logs.map((log) => ({ rating: log.rating, reviewedAt: iso(log.reviewedAt) })),
      })),
      ai: {
        enabled: aiSettings?.enabled ?? true,
        promptTarget: aiSettings?.promptTarget ?? "chatgpt",
        features: aiFeaturesSchema.parse(aiSettings?.features ?? {}),
        credentials: aiCredentials.map((credential) => ({
          provider: credential.provider,
          keyLast4: credential.keyLast4,
          createdAt: iso(credential.createdAt),
        })),
        usage: aiUsage.map((group) => ({
          feature: group.feature,
          provider: group.provider,
          calls: group._count?._all ?? 0,
          tokensIn: group._sum?.tokensIn ?? 0,
          tokensOut: group._sum?.tokensOut ?? 0,
        })),
      },
    };
  }
}
