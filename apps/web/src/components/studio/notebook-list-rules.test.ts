import type { NotebookDto, StudioNotebookSummaryDto } from "@margem/shared";
import { describe, expect, it } from "vitest";
import { messages } from "../../messages/pt-br";
import { notebookCards } from "./notebook-list-rules";

const notebook = (id: string, name: string): NotebookDto =>
  ({ id, name, color: "bic" }) as NotebookDto;
const summary = (
  id: string,
  overrides: Partial<StudioNotebookSummaryDto> = {},
): StudioNotebookSummaryDto => ({
  id,
  sources: 2,
  practices: 5,
  reviewItems: 4,
  mastered: 2,
  mastery: 50,
  ...overrides,
});

const sidebar = [notebook("nb2", "Redes"), notebook("nb1", "Sistemas"), notebook("nb 3", "Vazio")];

describe("notebookCards", () => {
  it("keeps the sidebar order and names, whatever order the summary comes in", () => {
    const cards = notebookCards(sidebar, {
      status: "ready",
      notebooks: [summary("nb1"), summary("nb 3", { sources: 0 }), summary("nb2")],
    });
    expect(cards.map((card) => card.name)).toEqual(["Redes", "Sistemas", "Vazio"]);
    expect(cards.map((card) => card.href)).toEqual([
      "/estudio/nb2",
      "/estudio/nb1",
      "/estudio/nb%203",
    ]);
  });

  it("marks a notebook without sources as empty, even when it is missing from the summary", () => {
    const cards = notebookCards(sidebar, {
      status: "ready",
      notebooks: [
        summary("nb1", { sources: 0, practices: 0, reviewItems: 0, mastered: 0, mastery: null }),
      ],
    });
    expect(cards.find((card) => card.id === "nb1")!.state).toEqual({ kind: "empty" });
    expect(cards.find((card) => card.id === "nb2")!.state).toEqual({ kind: "empty" });
  });

  it("keeps a null mastery for a notebook with sources and no review items", () => {
    const [card] = notebookCards([sidebar[0]!], {
      status: "ready",
      notebooks: [summary("nb2", { reviewItems: 0, mastered: 0, mastery: null })],
    });
    expect(card!.state).toEqual({ kind: "ready", mastery: null, sources: 2, practices: 5 });
  });

  it("shows loading and unavailable states while the summary is not there", () => {
    expect(notebookCards(sidebar, { status: "loading" })[0]!.state).toEqual({ kind: "loading" });
    expect(notebookCards(sidebar, { status: "error" })[0]!.state).toEqual({ kind: "unavailable" });
  });

  it("writes the counts in singular and plural", () => {
    expect(messages.studio.notebookCounts(1, 1)).toBe("1 fonte · 1 prática");
    expect(messages.studio.notebookCounts(4, 0)).toBe("4 fontes · 0 práticas");
  });
});
