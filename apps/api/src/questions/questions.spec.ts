import { NotFoundException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { PolicyService } from "../policies/policy.service";
import type { PrismaService } from "../prisma/prisma.service";
import { QuestionsService } from "./questions.service";

describe("QuestionsService", () => {
  it("returns 404 when another user accesses or mutates a note question", async () => {
    const prisma = {
      note: {
        findUnique: vi.fn(async () => ({ id: "note-1", authorId: "user-1", deletedAt: null })),
      },
      question: {
        findUnique: vi.fn(async () => ({
          id: "q-1",
          noteId: "note-1",
          anchorId: "a-1",
          deletedAt: null,
          note: { authorId: "user-1", deletedAt: null },
        })),
      },
    } as unknown as PrismaService;

    const service = new QuestionsService(prisma, new PolicyService());

    await expect(service.listForNote("user-2", "note-1", { limit: 50 })).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.create("user-2", "note-1", { text: "P?", answer: "R." })).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.update("user-2", "q-1", { text: "Edit" })).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.remove("user-2", "q-1")).rejects.toThrow(NotFoundException);
  });

  describe("listForNote", () => {
    const NOW = new Date("2026-11-30T12:00:00Z");

    function makeListing(quotes: string[]) {
      const items = ["antes de escrever", "ACID"].map((text) => ({
        type: "listItem",
        content: [{ type: "paragraph", content: [{ type: "text", text }] }],
      }));
      const readContent = vi.fn(() => items);
      const list = { type: "bulletList", attrs: { blockId: "list" } };
      Object.defineProperty(list, "content", { get: readContent });
      const prisma = {
        note: {
          findUnique: vi.fn(async () => ({
            id: "note-1",
            authorId: "user-1",
            deletedAt: null,
            doc: { type: "doc", content: [list] },
          })),
        },
        question: {
          findMany: vi.fn(async () =>
            quotes.map((quote, index) => ({
              id: `q-${index}`,
              noteId: "note-1",
              anchorId: `a-${index}`,
              authorType: "self",
              authorId: "user-1",
              text: "P?",
              answer: "R.",
              status: "approved",
              createdAt: NOW,
              updatedAt: NOW,
              deletedAt: null,
              anchor: {
                id: `a-${index}`,
                noteId: "note-1",
                blockId: "list",
                quote,
                prefix: "",
                suffix: "",
                status: "active",
                deletedAt: null,
              },
            })),
          ),
        },
      } as unknown as PrismaService;
      return { service: new QuestionsService(prisma, new PolicyService()), readContent };
    }

    it("marks each anchor as active or orphaned", async () => {
      const { service } = makeListing(["escrever ACID", "escreverACID", "trecho apagado"]);

      const { questions } = await service.listForNote("user-1", "note-1", { limit: 50 });

      expect(questions.map((question) => question.anchor?.status)).toEqual([
        "active",
        "active",
        "orphaned",
      ]);
    });

    it("prepares the note text once no matter how many anchors it has", async () => {
      const one = makeListing(["sumiu 0"]);
      const many = makeListing(["sumiu 0", "sumiu 1", "sumiu 2"]);

      await one.service.listForNote("user-1", "note-1", { limit: 50 });
      await many.service.listForNote("user-1", "note-1", { limit: 50 });

      expect(one.readContent).toHaveBeenCalled();
      expect(many.readContent.mock.calls.length).toBe(one.readContent.mock.calls.length);
    });
  });
});
