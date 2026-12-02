import { describe, expect, it, vi } from "vitest";
import type { PrismaService } from "../prisma/prisma.service";
import { lastRatings } from "./last-ratings";

describe("lastRatings", () => {
  it("sends the review item ids as one array value", async () => {
    const ids = Array.from({ length: 40_000 }, (_, index) => `r${index}`);
    const queryRaw = vi.fn(async (..._args: unknown[]) => [
      { reviewItemId: "r1", rating: "easy" },
    ]);
    const prisma = { $queryRaw: queryRaw } as unknown as PrismaService;
    const ratings = await lastRatings(prisma, ids);
    const [sql, ...values] = queryRaw.mock.calls[0]!;
    expect((sql as string[]).join("?")).toContain("ANY(");
    expect(values).toHaveLength(1);
    expect(values[0]).toHaveLength(40_000);
    expect(ratings.get("r1")).toBe("easy");
  });

  it("skips the query when there are no ids", async () => {
    const queryRaw = vi.fn();
    const prisma = { $queryRaw: queryRaw } as unknown as PrismaService;
    expect((await lastRatings(prisma, [])).size).toBe(0);
    expect(queryRaw).not.toHaveBeenCalled();
  });
});
