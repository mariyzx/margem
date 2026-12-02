import { Injectable } from "@nestjs/common";
import type { StudioNotebooksDto } from "@margem/shared";
import { PrismaService } from "../prisma/prisma.service";
import { masteryOf } from "./mastery";
import { sourceRatings } from "./source-ratings";

@Injectable()
export class StudioNotebooksService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(userId: string): Promise<StudioNotebooksDto> {
    const notebooks = await this.prisma.notebook.findMany({
      where: { ownerId: userId, deletedAt: null },
      select: { id: true },
    });
    if (notebooks.length === 0) return { notebooks: [] };
    const notebookIds = notebooks.map((notebook) => notebook.id);

    const sources = await this.prisma.source.findMany({
      where: { notebookId: { in: notebookIds }, deletedAt: null },
      select: { id: true, notebookId: true },
    });
    const { practices, ratingsBySource } = await sourceRatings(
      this.prisma,
      userId,
      notebookIds,
      sources.map((source) => source.id),
    );

    return {
      notebooks: notebooks.map(({ id }) => {
        const sourceIds = new Set(
          sources.filter((source) => source.notebookId === id).map((source) => source.id),
        );
        const ratings = [...sourceIds].flatMap((sourceId) => ratingsBySource.get(sourceId) ?? []);
        return {
          id,
          sources: sourceIds.size,
          practices: practices.filter((practice) => sourceIds.has(practice.sourceId)).length,
          ...masteryOf(ratings),
        };
      }),
    };
  }
}
