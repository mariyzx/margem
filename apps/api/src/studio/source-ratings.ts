import type { PracticeKind } from "@margem/shared";
import type { ReviewKind, ReviewRating } from "@prisma/client";
import type { PrismaService } from "../prisma/prisma.service";
import { lastRatings } from "./last-ratings";

export interface SourcePractice {
  id: string;
  sourceId: string;
  kind: PracticeKind;
}

export interface SourceRatings {
  practices: SourcePractice[];
  ratingsBySource: Map<string, Array<ReviewRating | undefined>>;
}

export async function sourceRatings(
  prisma: PrismaService,
  userId: string,
  notebookIds: string[],
  sourceIds: string[],
): Promise<SourceRatings> {
  if (notebookIds.length === 0 || sourceIds.length === 0) {
    return { practices: [], ratingsBySource: new Map() };
  }
  const [practices, notes] = await Promise.all([
    prisma.practiceItem.findMany({
      where: {
        notebookId: { in: notebookIds },
        sourceId: { in: sourceIds },
        status: "approved",
        deletedAt: null,
      },
      select: { id: true, sourceId: true, kind: true },
    }),
    prisma.note.findMany({
      where: {
        notebookId: { in: notebookIds },
        authorId: userId,
        deletedAt: null,
        sourceId: { in: sourceIds },
      },
      select: { id: true, sourceId: true },
    }),
  ]);
  const questions =
    notes.length === 0
      ? []
      : await prisma.question.findMany({
          where: {
            noteId: { in: notes.map((note) => note.id) },
            status: "approved",
            deletedAt: null,
          },
          select: { id: true, noteId: true },
        });

  const sourceByNote = new Map(notes.map((note) => [note.id, note.sourceId!]));
  const sourceByRef = new Map<string, string>();
  for (const practice of practices)
    sourceByRef.set(refKey("practice", practice.id), practice.sourceId);
  for (const question of questions) {
    const sourceId = sourceByNote.get(question.noteId);
    if (sourceId) sourceByRef.set(refKey("question", question.id), sourceId);
  }

  const byKind: Array<{ kind: ReviewKind; refId: { in: string[] } }> = [];
  if (practices.length > 0)
    byKind.push({ kind: "practice", refId: { in: practices.map((p) => p.id) } });
  if (questions.length > 0)
    byKind.push({ kind: "question", refId: { in: questions.map((q) => q.id) } });
  if (byKind.length === 0) return { practices, ratingsBySource: new Map() };

  const items = await prisma.reviewItem.findMany({
    where: { userId, deletedAt: null, archivedAt: null, OR: byKind },
    select: { id: true, kind: true, refId: true },
  });
  const lastRatingByItem = await lastRatings(
    prisma,
    items.map((item) => item.id),
  );

  const ratingsBySource = new Map<string, Array<ReviewRating | undefined>>();
  for (const item of items) {
    const sourceId = sourceByRef.get(refKey(item.kind, item.refId));
    if (!sourceId) continue;
    const ratings = ratingsBySource.get(sourceId) ?? [];
    ratings.push(lastRatingByItem.get(item.id));
    ratingsBySource.set(sourceId, ratings);
  }
  return { practices, ratingsBySource };
}

function refKey(kind: ReviewKind, refId: string): string {
  return `${kind}:${refId}`;
}
