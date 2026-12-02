import type { SessionActivityDto, StudioSourceDto } from "@margem/shared";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
  fetchSourcePractice: vi.fn(),
  fetchSourceChunks: vi.fn(),
  fetchAiSettings: vi.fn(),
}));

import { fetchSourceChunks, fetchSourcePractice } from "../../lib/api";
import { messages } from "../../messages/pt-br";
import { initialReadState } from "./read-state";
import { ReadMode } from "./read-mode";
import { SessionMode } from "./session-mode";
import { initialSessionState, planKey, type SessionState } from "./session-state";
import { SessionSetup } from "./session-setup";
import { StudioOverview } from "./studio-overview";
import type { SheetCache } from "./source-sheet";

const text = messages.studio;

function makeSource(id: string, mastery: number | null): StudioSourceDto {
  return {
    id,
    title: `Fonte ${id}`,
    type: "text",
    status: "ready",
    createdAt: "2026-12-01T12:00:00.000Z",
    reviewItems: 0,
    mastered: 0,
    mastery,
    decks: [],
  };
}

const activity: SessionActivityDto = {
  reviewItemId: "r1",
  practiceId: "p1",
  kind: "quiz",
  prompt: "Pergunta da atividade",
  answer: "Resposta",
  sourceId: "s1",
  sourceTitle: "Fonte s1",
  excerpt: null,
};

function sessionState(index: number): SessionState {
  return {
    ...initialSessionState,
    sourceIds: ["s1"],
    plan: { key: planKey(["s1"], 20), activities: [activity] },
    index,
  };
}

function levels(container: HTMLElement): number[] {
  return [...container.querySelectorAll("h1, h2, h3, h4, h5, h6")].map((h) =>
    Number(h.tagName.slice(1)),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchSourcePractice).mockResolvedValue([]);
  vi.mocked(fetchSourceChunks).mockResolvedValue({ chunks: [], truncated: false });
});

describe("StudioOverview headings", () => {
  it("has no h1 and keeps the empty message as an h2", () => {
    const { container } = render(
      <StudioOverview sources={[]} onPractice={vi.fn()} onOpenMaterial={vi.fn()} />,
    );
    expect(container.querySelector("h1")).toBeNull();
    expect(screen.queryByText(text.overviewTitle)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: text.emptyTitle })).toBeInTheDocument();
  });

  it("renders no title or subtitle, and no button row without a weakest source", () => {
    const { container } = render(
      <StudioOverview
        sources={[makeSource("a", null)]}
        onPractice={vi.fn()}
        onOpenMaterial={vi.fn()}
      />,
    );
    expect(screen.queryByText(text.overviewTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(text.overviewSubtitle(1))).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: text.studyWeakest })).not.toBeInTheDocument();
    expect(container.querySelector(".justify-end")).toBeNull();
    expect(container.querySelector("h1")).toBeNull();
  });

  it("shows the study weakest button only with a weakest source and keeps its call", () => {
    const onPractice = vi.fn();
    const { container } = render(
      <StudioOverview
        sources={[makeSource("a", null), makeSource("b", 40)]}
        onPractice={onPractice}
        onOpenMaterial={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: text.studyWeakest }));
    expect(onPractice).toHaveBeenCalledWith(["b"], 20);
    expect(container.querySelector(".justify-end")).not.toBeNull();
    expect(container.querySelector("h1")).toBeNull();
  });
});

describe("ReadMode headings", () => {
  it("uses h2 for the mode title and h3 for the source, with no h1", async () => {
    const source = makeSource("s1", 50);
    const sheets: SheetCache = {
      s1: { status: "ready", chunks: [], truncated: false, practice: [] },
    };
    const { container } = render(
      <ReadMode
        notebookId="nb"
        sources={[source]}
        state={initialReadState}
        dispatch={vi.fn()}
        sheets={sheets}
        setSheets={vi.fn()}
        onPracticeChanged={vi.fn()}
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: text.read.title })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: source.title })).toHaveAttribute(
      "id",
      "sheet-s1",
    );
    expect(container.querySelector("h1")).toBeNull();
    expect(levels(container)).toEqual([2, 3]);
  });
});

describe("SessionMode headings", () => {
  it("uses h2 for the mode title and h3 for the current activity, with no h1", () => {
    const { container } = render(
      <SessionMode
        notebookId="nb"
        sources={[makeSource("s1", 50)]}
        state={sessionState(0)}
        dispatch={vi.fn()}
        onGoToRead={vi.fn()}
        onRated={vi.fn()}
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: text.session.title })).toBeInTheDocument();
    const prompt = screen.getByRole("heading", { level: 3, name: activity.prompt });
    expect(prompt.closest("section")?.parentElement).toHaveClass("flex min-w-0 flex-col gap-4", {
      exact: true,
    });
    expect(container.querySelector("main")).toBeNull();
    expect(container.querySelector("h1")).toBeNull();
    expect(levels(container)).toEqual([2, 3]);
  });

  it("uses h3 for the finished session heading, with no h1", () => {
    const { container } = render(
      <SessionMode
        notebookId="nb"
        sources={[makeSource("s1", 50)]}
        state={sessionState(1)}
        dispatch={vi.fn()}
        onGoToRead={vi.fn()}
        onRated={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("heading", { level: 3, name: text.session.doneTitle }),
    ).toBeInTheDocument();
    expect(container.querySelector("h1")).toBeNull();
    expect(levels(container)).toEqual([2, 3]);
  });

  it("uses h3 for the setup heading inside the session, with no h1", () => {
    const { container } = render(
      <SessionMode
        notebookId="nb"
        sources={[makeSource("s1", 50)]}
        state={{
          ...initialSessionState,
          sourceIds: ["s1"],
          plan: { key: planKey(["s1"], 20), activities: [] },
        }}
        dispatch={vi.fn()}
        onGoToRead={vi.fn()}
        onRated={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("heading", { level: 3, name: text.session.setupTitle }),
    ).toBeInTheDocument();
    expect(container.querySelector("h1")).toBeNull();
    expect(levels(container)).toEqual([2, 3]);
  });
});

describe("SessionSetup headings", () => {
  it("uses h3 and no h1", async () => {
    const { container } = render(
      <SessionSetup
        sources={[makeSource("s1", 50)]}
        onBuild={vi.fn()}
        onGoToRead={vi.fn()}
        onPracticeChanged={vi.fn()}
      />,
    );
    expect(
      await screen.findByRole("heading", { level: 3, name: text.session.setupTitle }),
    ).toBeInTheDocument();
    expect(container.querySelector("h1")).toBeNull();
    expect(levels(container)).toEqual([3]);
  });
});
