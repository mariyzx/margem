import { Injectable, NotFoundException } from "@nestjs/common";
import type { PracticeKind, StudioOverviewDto, StudioSourceDto } from "@margem/shared";
import { practiceKindSchema } from "@margem/shared";
import { PrismaService } from "../prisma/prisma.service";
import { byWeakestFirst, masteryOf } from "./mastery";
import { sourceRatings } from "./source-ratings";

const KIND_ORDER: PracticeKind[] = practiceKindSchema.options;

@Injectable()
export class StudioOverviewService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(userId: string, notebookId: string): Promise<StudioOverviewDto> {
    const notebook = await this.prisma.notebook.findFirst({
      where: { id: notebookId, ownerId: userId, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!notebook) throw new NotFoundException("Resource not found");

    const sources = await this.prisma.source.findMany({
      where: { notebookId, deletedAt: null },
      select: { id: true, title: true, type: true, status: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });
    if (sources.length === 0) return { notebook, sources: [] };
    const sourceIds = sources.map((source) => source.id);

    const { practices, ratingsBySource } = await sourceRatings(
      this.prisma,
      userId,
      [notebookId],
      sourceIds,
    );

    const result: StudioSourceDto[] = sources.map((source) => ({
      id: source.id,
      title: source.title,
      type: source.type,
      status: source.status,
      createdAt: source.createdAt.toISOString(),
      ...masteryOf(ratingsBySource.get(source.id) ?? []),
      decks: decksOf(practices.filter((practice) => practice.sourceId === source.id)),
    }));
    return { notebook, sources: result.sort(byWeakestFirst) };
  }
}

function decksOf(practices: Array<{ kind: PracticeKind }>): StudioSourceDto["decks"] {
  return KIND_ORDER.map((kind) => ({
    kind,
    count: practices.filter((practice) => practice.kind === kind).length,
  })).filter((deck) => deck.count > 0);
}
