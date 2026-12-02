import type { PracticeItemDto, StudioSourceDto } from "@margem/shared";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
  approvePractice: vi.fn(),
  discardPractice: vi.fn(),
  generatePractice: vi.fn(),
  fetchAiSettings: vi.fn(),
}));

import { approvePractice, generatePractice } from "../../lib/api";
import { messages } from "../../messages/pt-br";
import { ReadMode } from "./read-mode";
import { initialReadState } from "./read-state";
import type { SheetCache } from "./source-sheet";

const text = messages.studio.read;

const source: StudioSourceDto = {
  id: "s1",
  title: "Fonte s1",
  type: "text",
  status: "ready",
  createdAt: "2026-12-01T12:00:00.000Z",
  reviewItems: 0,
  mastered: 0,
  mastery: null,
  decks: [],
};

function practice(id: string): PracticeItemDto {
  return {
    id,
    notebookId: "nb",
    sourceId: "s1",
    sourceChunkId: "c1",
    kind: "quiz",
    prompt: `Prompt ${id}`,
    answer: "Resposta",
    createdBy: "ai",
    status: "pending",
    createdAt: "2026-12-01T12:00:00.000Z",
    updatedAt: "2026-12-01T12:00:00.000Z",
  };
}

const sheets: SheetCache = {
  s1: {
    status: "ready",
    chunks: [{ id: "c1", ord: 0, page: null, text: "Trecho um" }],
    truncated: false,
    practice: [practice("p1"), practice("p2")],
  },
} as unknown as SheetCache;

function renderRead() {
  return render(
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
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve: (value: T) => act(async () => resolve(value)) };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ReadMode conflicting actions", () => {
  it("disables approve and discard of pending practice while generating", async () => {
    const generation = deferred<PracticeItemDto[]>();
    vi.mocked(generatePractice).mockReturnValue(generation.promise);
    renderRead();
    const approve = screen.getByRole("button", { name: text.approveAria("Prompt p1") });
    const discard = screen.getByRole("button", { name: text.discardAria("Prompt p2") });
    expect(approve).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: text.generateAgain }));

    await waitFor(() => expect(approve).toBeDisabled());
    expect(discard).toBeDisabled();

    await generation.resolve([]);

    expect(approve).toBeEnabled();
    expect(discard).toBeEnabled();
  });

  it("disables generating while a practice approval is busy", async () => {
    const approval = deferred<PracticeItemDto>();
    vi.mocked(approvePractice).mockReturnValue(approval.promise);
    renderRead();
    const generate = screen.getByRole("button", { name: text.generateAgain });
    expect(generate).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: text.approveAria("Prompt p1") }));

    await waitFor(() => expect(generate).toBeDisabled());

    await approval.resolve({ ...practice("p1"), status: "approved" });

    expect(generate).toBeEnabled();
  });
});
