import { describe, expect, it, vi } from "vitest";
import type { PrismaService } from "../prisma/prisma.service";
import { StudioNotebooksService } from "./studio-notebooks.service";
import { StudioOverviewService } from "./studio-overview.service";

const NOW = new Date("2026-12-02T12:00:00Z");

const NOTEBOOKS = [
  { id: "nb1", name: "Sistemas", ownerId: "user-a", deletedAt: null },
  { id: "nb2", name: "Vazio", ownerId: "user-a", deletedAt: null },
  { id: "nb3", name: "Apagado", ownerId: "user-a", deletedAt: NOW },
  { id: "nb4", name: "De outra pessoa", ownerId: "user-b", deletedAt: null },
];
const SOURCES = [
  {
    id: "s1",
    notebookId: "nb1",
    title: "Grande",
    type: "file",
    status: "ready",
    createdAt: NOW,
    deletedAt: null,
  },
  {
    id: "s2",
    notebookId: "nb1",
    title: "Pequena",
    type: "text",
    status: "ready",
    createdAt: NOW,
    deletedAt: null,
  },
  {
    id: "s3",
    notebookId: "nb1",
    title: "Sem itens",
    type: "link",
    status: "processing",
    createdAt: NOW,
    deletedAt: null,
  },
  {
    id: "s4",
    notebookId: "nb1",
    title: "Apagada",
    type: "text",
    status: "ready",
    createdAt: NOW,
    deletedAt: NOW,
  },
  {
    id: "s5",
    notebookId: "nb4",
    title: "Alheia",
    type: "text",
    status: "ready",
    createdAt: NOW,
    deletedAt: null,
  },
];
const PRACTICES = [
  { id: "p1", notebookId: "nb1", sourceId: "s1", kind: "quiz" },
  { id: "p2", notebookId: "nb1", sourceId: "s1", kind: "quiz" },
  { id: "p3", notebookId: "nb1", sourceId: "s1", kind: "cloze" },
  { id: "p4", notebookId: "nb1", sourceId: "s1", kind: "why" },
  { id: "p5", notebookId: "nb1", sourceId: "s2", kind: "quiz" },
  { id: "p6", notebookId: "nb1", sourceId: "s4", kind: "quiz" },
  { id: "p9", notebookId: "nb4", sourceId: "s5", kind: "quiz" },
];
const REVIEW_ITEMS = [
  { id: "r1", kind: "practice", refId: "p1" },
  { id: "r2", kind: "practice", refId: "p2" },
  { id: "r3", kind: "practice", refId: "p3" },
  { id: "r4", kind: "practice", refId: "p4" },
  { id: "r5", kind: "practice", refId: "p5" },
  { id: "r6", kind: "practice", refId: "p6" },
];
const RATINGS = [
  { reviewItemId: "r1", rating: "easy" },
  { reviewItemId: "r2", rating: "hard" },
  { reviewItemId: "r3", rating: "easy" },
  { reviewItemId: "r5", rating: "again" },
  { reviewItemId: "r6", rating: "easy" },
];

type Where = Record<string, unknown>;
const matchesIn = (value: unknown, filter: unknown) =>
  typeof filter === "object" && filter !== null && "in" in filter
    ? (filter as { in: unknown[] }).in.includes(value)
    : value === filter;

function setup() {
  const prisma = {
    notebook: {
      findMany: vi.fn(async ({ where }: { where: Where }) =>
        NOTEBOOKS.filter((nb) => nb.ownerId === where.ownerId && nb.deletedAt === null).map(
          ({ id }) => ({ id }),
        ),
      ),
      findFirst: vi.fn(async ({ where }: { where: Where }) => {
        const nb = NOTEBOOKS.find(
          (item) =>
            item.id === where.id && item.ownerId === where.ownerId && item.deletedAt === null,
        );
        return nb ? { id: nb.id, name: nb.name } : null;
      }),
    },
    source: {
      findMany: vi.fn(async ({ where }: { where: Where }) =>
        SOURCES.filter(
          (source) =>
            matchesIn(source.notebookId, where.notebookId) &&
            (where.deletedAt !== null || source.deletedAt === null),
        ),
      ),
    },
    practiceItem: {
      findMany: vi.fn(async ({ where }: { where: Where }) =>
        PRACTICES.filter(
          (p) => matchesIn(p.notebookId, where.notebookId) && matchesIn(p.sourceId, where.sourceId),
        ),
      ),
    },
    note: { findMany: vi.fn(async (_args: unknown) => []) },
    question: { findMany: vi.fn(async (_args: unknown) => []) },
    reviewItem: { findMany: vi.fn(async (_args: unknown) => REVIEW_ITEMS) },
    $queryRaw: vi.fn(async (..._args: unknown[]) => RATINGS),
  };
  const asPrisma = prisma as unknown as PrismaService;
  return {
    prisma,
    service: new StudioNotebooksService(asPrisma),
    overview: new StudioOverviewService(asPrisma),
  };
}

describe("StudioNotebooksService", () => {
  it("sums mastered and review items across sources instead of averaging percentages", async () => {
    const { service } = setup();
    const { notebooks } = await service.summary("user-a");
    expect(notebooks.find((nb) => nb.id === "nb1")).toEqual({
      id: "nb1",
      sources: 3,
      practices: 5,
      reviewItems: 5,
      mastered: 3,
      mastery: 60,
    });
  });

  it("returns a notebook without sources with zeros and no mastery", async () => {
    const { service } = setup();
    const { notebooks } = await service.summary("user-a");
    expect(notebooks.find((nb) => nb.id === "nb2")).toEqual({
      id: "nb2",
      sources: 0,
      practices: 0,
      reviewItems: 0,
      mastered: 0,
      mastery: null,
    });
  });

  it("never returns deleted notebooks or another person's notebooks", async () => {
    const { service, prisma } = setup();
    const { notebooks } = await service.summary("user-a");
    expect(notebooks.map((nb) => nb.id).sort()).toEqual(["nb1", "nb2"]);
    expect(prisma.notebook.findMany.mock.calls[0]![0]).toMatchObject({
      where: { ownerId: "user-a", deletedAt: null },
    });
    const other = await service.summary("user-b");
    expect(other.notebooks.map((nb) => nb.id)).toEqual(["nb4"]);
  });

  it("matches the sum of the sources in the notebook overview", async () => {
    const { service, overview } = setup();
    const { notebooks } = await service.summary("user-a");
    const { sources } = await overview.overview("user-a", "nb1");
    const summary = notebooks.find((nb) => nb.id === "nb1")!;
    expect(summary.sources).toBe(sources.length);
    expect(summary.reviewItems).toBe(sources.reduce((sum, s) => sum + s.reviewItems, 0));
    expect(summary.mastered).toBe(sources.reduce((sum, s) => sum + s.mastered, 0));
    expect(summary.practices).toBe(
      sources.reduce((sum, s) => sum + s.decks.reduce((n, d) => n + d.count, 0), 0),
    );
  });

  it("reads everything in batches, not one query per notebook", async () => {
    const { service, prisma } = setup();
    await service.summary("user-a");
    expect(prisma.source.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.practiceItem.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.reviewItem.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });
});
