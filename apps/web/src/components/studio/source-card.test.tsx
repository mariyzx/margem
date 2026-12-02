import type { StudioSourceDto } from "@margem/shared";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { messages } from "../../messages/pt-br";
import { SourceCard } from "./source-card";

const text = messages.studio;

const source: StudioSourceDto = {
  id: "s1",
  title: "Fonte s1",
  type: "text",
  status: "ready",
  createdAt: "2026-12-01T12:00:00.000Z",
  reviewItems: 0,
  mastered: 0,
  mastery: null,
  decks: [
    { kind: "quiz", count: 2 },
    { kind: "flashcard", count: 1 },
    { kind: "cloze", count: 1 },
    { kind: "why", count: 0 },
  ],
};

function renderCard(value: StudioSourceDto) {
  render(
    <SourceCard source={value} onPractice={() => undefined} onOpenMaterial={() => undefined} />,
  );
}

describe("SourceCard deck buttons", () => {
  it("makes every deck button at least 44 px tall on mobile and keeps its desktop height", () => {
    renderCard(source);
    const list = screen.getByRole("list", { name: text.decksLabel(source.title) });
    const buttons = [...list.querySelectorAll("button")];
    expect(buttons.map((button) => button.textContent)).toEqual([
      `${text.decks.quiz.label}${text.decks.quiz.unit(2)}`,
      `${text.decks.flashcard.label}${text.decks.flashcard.unit(1)}`,
      `${text.decks.cloze.label}${text.decks.cloze.unit(1)}`,
      `${text.decks.why.label}${text.decks.why.unit(0)}`,
    ]);
    for (const button of buttons) {
      expect(button).toHaveClass("min-h-11", "md:min-h-0");
    }
  });

  it("makes the empty-deck button at least 44 px tall on mobile", () => {
    renderCard({ ...source, decks: [] });
    const list = screen.getByRole("list", { name: text.decksLabel(source.title) });
    const button = list.querySelector("button");
    expect(button).toHaveTextContent(text.generatePractice);
    expect(button).toHaveClass("min-h-11", "md:min-h-0");
  });
});
