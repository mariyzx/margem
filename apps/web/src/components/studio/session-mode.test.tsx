import type { StudioSourceDto } from "@margem/shared";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { messages } from "../../messages/pt-br";
import { SessionMode } from "./session-mode";
import { initialSessionState } from "./session-state";

const text = messages.studio;

const source: StudioSourceDto = {
  id: "s1",
  title: "Fonte s1",
  type: "text",
  status: "ready",
  createdAt: "2026-12-01T12:00:00.000Z",
  reviewItems: 0,
  mastered: 0,
  mastery: 50,
  decks: [],
};

function renderSetup() {
  render(
    <SessionMode
      notebookId="nb"
      sources={[source]}
      state={initialSessionState}
      dispatch={vi.fn()}
      onGoToRead={vi.fn()}
      onRated={vi.fn()}
    />,
  );
}

describe("SessionMode setup controls", () => {
  it("makes the source label at least 44 px tall on mobile and keeps 40 px on desktop", () => {
    renderSetup();
    const label = screen.getByRole("checkbox", { name: source.title }).closest("label");
    expect(label).toHaveClass("min-h-11", "md:min-h-10");
    expect(label).not.toHaveClass("min-h-10");
  });

  it("makes every minutes label at least 44 px tall on mobile and keeps 40 px on desktop", () => {
    renderSetup();
    const labels = [10, 20, 40].map((minutes) =>
      screen.getByRole("radio", { name: text.session.minutes(minutes) }).closest("label"),
    );
    expect(labels).toHaveLength(3);
    for (const label of labels) {
      expect(label).toHaveClass("min-h-11", "md:min-h-10");
      expect(label).not.toHaveClass("min-h-10");
    }
  });
});
