import type { StudioSourceDto } from "@margem/shared";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
  buildStudioSession: vi.fn(),
}));

import { buildStudioSession } from "../../lib/api";
import { messages } from "../../messages/pt-br";
import { SessionMode } from "./session-mode";
import { initialSessionState, type SessionState } from "./session-state";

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

describe("SessionMode restart", () => {
  it("builds once for two clicks and stays loading until the plan arrives", async () => {
    let finish: (value: { activities: [] }) => void = () => undefined;
    vi.mocked(buildStudioSession).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve as typeof finish;
      }),
    );
    const state: SessionState = {
      ...initialSessionState,
      sourceIds: ["s1"],
      plan: { key: "outra", activities: [] },
      index: 1,
    };
    render(
      <SessionMode
        notebookId="nb"
        sources={[source]}
        state={state}
        dispatch={vi.fn()}
        onGoToRead={vi.fn()}
        onRated={vi.fn()}
      />,
    );
    const restart = screen.getByRole("button", { name: text.session.restart });

    fireEvent.click(restart);
    fireEvent.click(restart);

    expect(buildStudioSession).toHaveBeenCalledTimes(1);
    expect(restart).toBeDisabled();
    expect(restart).toHaveAttribute("aria-busy", "true");

    await act(async () => finish({ activities: [] }));

    expect(screen.getByRole("button", { name: text.session.restart })).toBeEnabled();
  });
});
