import type { NotebookDto } from "@margem/shared";
import { describe, expect, it } from "vitest";
import { changeNoteCount } from "./note-count";

const notebook: NotebookDto = {
  id: "nb",
  name: "Redes",
  color: "bic",
  createdAt: "2026-11-30T00:00:00.000Z",
  updatedAt: "2026-11-30T00:00:00.000Z",
};

describe("changeNoteCount", () => {
  it("updates a known count without going below zero", () => {
    expect(changeNoteCount({ ...notebook, noteCount: 2 }, 1).noteCount).toBe(3);
    expect(changeNoteCount({ ...notebook, noteCount: 0 }, -1).noteCount).toBe(0);
  });

  it("keeps an unknown count unknown", () => {
    expect(changeNoteCount(notebook, 1)).toBe(notebook);
  });
});
