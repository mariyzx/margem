import type { QuestionDto } from "@margem/shared";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { explainAnswer, fetchAiSettings, suggestQuestions } from "../../lib/api";
import type { QuestionReview } from "../../lib/use-question-review";
import { PromptHandoff } from "../ai/prompt-handoff";
import { messages } from "../../messages/pt-br";
import { AiReviewPanel } from "./ai-review-panel";
import type { NoteEditorApi } from "./note-editor";
import { NoteMargin } from "./note-margin";
import type { QuestionAnchorDraft } from "./selection-toolbar";

vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
  explainAnswer: vi.fn(),
  fetchAiSettings: vi.fn(),
  suggestQuestions: vi.fn(),
}));

let desktop = true;
let mediaListeners: Set<() => void>;
let resizeCallbacks: Set<() => void>;
let tops: Record<string, number | null>;
let measureFails = false;

class FakeResizeObserver {
  constructor(private callback: () => void) {
    resizeCallbacks.add(callback);
  }
  observe = () => undefined;
  unobserve = () => undefined;
  disconnect = () => {
    resizeCallbacks.delete(this.callback);
  };
}

const api = {
  editor: {
    view: { dom: document.createElement("div") },
    on: () => undefined,
    off: () => undefined,
  },
  applyCloze: () => false,
  getAnchorTop: ({ blockId }: { blockId: string }) => {
    if (measureFails) throw new Error("no layout");
    return tops[blockId] ?? null;
  },
} as unknown as NoteEditorApi;

const review: QuestionReview = {
  busyId: null,
  notice: null,
  review: async () => undefined,
  clearNotice: () => undefined,
};

function question(
  id: string,
  status: "approved" | "pending" = "approved",
  anchorStatus: "active" | "orphaned" = "active",
): QuestionDto {
  return {
    id,
    text: `Pergunta ${id}`,
    answer: `Resposta ${id}`,
    status,
    anchor: { blockId: id, quote: `trecho ${id}`, status: anchorStatus },
  } as unknown as QuestionDto;
}

const draft: QuestionAnchorDraft = { blockId: "draft", quote: "novo", prefix: "", suffix: "" };

type MarginProps = React.ComponentProps<typeof NoteMargin>;

const baseProps: MarginProps = {
  questions: [],
  pendingQuestions: [],
  review,
  editorApi: api,
  open: true,
  draft: null,
  onCancelDraft: () => undefined,
  onCreateQuestion: async () => undefined,
  onDeleteQuestion: async () => undefined,
  onHighlightBlock: () => undefined,
};

function cards() {
  return within(screen.getByRole("list")).getAllByRole("listitem");
}

function card(text: string) {
  return screen.getByText(text).closest("li") as HTMLElement;
}

async function recalculate() {
  await act(async () => {
    resizeCallbacks.forEach((callback) => callback());
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
}

beforeEach(() => {
  desktop = true;
  measureFails = false;
  tops = {};
  mediaListeners = new Set();
  resizeCallbacks = new Set();
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.stubGlobal("matchMedia", () => ({
    get matches() {
      return desktop;
    },
    addEventListener: (_type: string, listener: () => void) => mediaListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => mediaListeners.delete(listener),
  }));
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(40);
  vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockReturnValue(0);
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([
    {} as DOMRect,
  ] as unknown as DOMRectList);
});

describe("NoteMargin", () => {
  it("keeps the HTML order equal to the aligned order, with unpositioned cards first", () => {
    tops = { a: 500, b: 200, p: 300, orphan: 100 };
    render(
      <NoteMargin
        {...baseProps}
        questions={[question("a"), question("b"), question("orphan", "approved", "orphaned")]}
        pendingQuestions={[question("p", "pending")]}
        draft={{ ...draft, blockId: "" }}
      />,
    );

    expect(cards()).toEqual([
      card("Pergunta orphan"),
      screen.getByLabelText("Pergunta").closest("li"),
      card("Pergunta b"),
      card("Pergunta p"),
      card("Pergunta a"),
    ]);
    expect(cards().map((item) => item.style.top)).toEqual([
      "52px",
      "104px",
      "200px",
      "300px",
      "500px",
    ]);
    expect(cards()[0]?.closest("[style*='min-height']")).toHaveStyle({ minHeight: "556px" });
  });

  it("shows the normal list when measuring fails and below 1024 px", async () => {
    tops = { a: 500, b: 200 };
    const questions = [question("a"), question("b")];
    render(<NoteMargin {...baseProps} questions={questions} />);
    expect(cards()[0]).toBe(card("Pergunta b"));

    measureFails = true;
    await recalculate();
    expect(cards()).toEqual([card("Pergunta a"), card("Pergunta b")]);
    cards().forEach((item) => {
      expect(item).not.toHaveClass("absolute");
      expect(item).not.toHaveClass("opacity-0");
      expect(item.style.top).toBe("");
    });

    measureFails = false;
    await recalculate();
    expect(cards()[0]).toHaveClass("absolute");

    act(() => {
      desktop = false;
      mediaListeners.forEach((listener) => listener());
    });
    expect(cards()).toEqual([card("Pergunta a"), card("Pergunta b")]);
    cards().forEach((item) => expect(item).not.toHaveClass("absolute"));
  });

  it("shows pending questions in write mode only", () => {
    const props = {
      ...baseProps,
      questions: [question("a")],
      pendingQuestions: [question("p", "pending")],
    };
    const view = render(<NoteMargin {...props} mode="write" />);
    expect(screen.getByRole("button", { name: "Aprovar pergunta: Pergunta p" })).toBeVisible();

    view.rerender(<NoteMargin {...props} mode="study" />);
    expect(screen.queryByText("Pergunta p")).toBeNull();
    expect(screen.getByText("Pergunta a")).toBeVisible();

    view.rerender(<NoteMargin {...props} mode="write" />);
    expect(screen.getByText("Pergunta p")).toBeVisible();
  });

  it("keeps a card mounted when its position appears, changes order and disappears", async () => {
    vi.mocked(explainAnswer).mockResolvedValue("Explicação guardada");
    tops = { a: 200, b: null };
    const props: MarginProps = {
      ...baseProps,
      mode: "study",
      questions: [question("a"), question("b")],
      studyResults: { b: "missed" },
    };
    const view = render(<NoteMargin {...props} />);
    const target = card("Pergunta b");
    fireEvent.change(within(target).getByRole("textbox"), { target: { value: "Minha resposta" } });
    fireEvent.click(within(target).getByRole("button", { name: "Mostrar resposta" }));
    fireEvent.click(within(target).getByRole("button", { name: "Explicar de outro jeito" }));
    await within(target).findByText("Explicação guardada");
    expect(cards()[0]).toBe(target);

    const expectKept = () => {
      expect(card("Pergunta b")).toBe(target);
      expect(target).toBeInTheDocument();
      expect(within(target).getByText("Explicação guardada")).toBeVisible();
      expect(within(target).getByText("Minha resposta")).toBeVisible();
    };

    tops = { a: 200, b: 400 };
    await recalculate();
    expect(cards()[1]).toBe(target);
    expect(target.style.top).toBe("400px");
    expectKept();

    tops = { a: 600, b: 400 };
    await recalculate();
    expect(cards()[0]).toBe(target);
    expectKept();

    tops = { a: 200, b: null };
    await recalculate();
    expect(target.style.top).toBe("52px");
    expectKept();

    measureFails = true;
    await recalculate();
    expect(target).not.toHaveClass("absolute");
    expectKept();

    view.rerender(<NoteMargin {...props} open={false} />);
    view.rerender(<NoteMargin {...props} open />);
    expectKept();
  });

  it("keeps the open form focused, with its text and selection, when cards are reordered", async () => {
    tops = { a: 500, draft: 200 };
    const props = { ...baseProps, questions: [question("a")], draft };
    render(<NoteMargin {...props} />);
    const field = screen.getByLabelText<HTMLInputElement>("Pergunta");
    await waitFor(() => expect(field).toHaveFocus());
    const form = field.closest("form");
    expect(form).toHaveClass("scroll-mt-[calc(var(--editor-header-height,0px)+1rem)]");
    expect(form?.closest("li")?.style.top).toBe("200px");
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledOnce();

    fireEvent.change(field, { target: { value: "O que é?" } });
    field.setSelectionRange(2, 5);

    for (const next of [
      { a: 100, draft: 300 },
      { a: 500, draft: 250 },
      { a: 500, draft: null },
    ]) {
      tops = next;
      await recalculate();
      expect(screen.getByLabelText("Pergunta")).toBe(field);
      expect(field).toHaveFocus();
      expect(field).toHaveValue("O que é?");
      expect([field.selectionStart, field.selectionEnd]).toEqual([2, 5]);
    }
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledOnce();
  });

  it("does not move the focused form in the HTML when a new card arrives", async () => {
    tops = { a: 100, draft: 300, p: 200, z: 400 };
    const props = { ...baseProps, questions: [question("a"), question("z")], draft };
    const view = render(<NoteMargin {...props} />);
    const field = screen.getByLabelText("Pergunta");
    await waitFor(() => expect(field).toHaveFocus());
    const formCard = field.closest("li") as HTMLElement;
    const observer = new MutationObserver(() => undefined);
    observer.observe(screen.getByRole("list"), { childList: true });

    view.rerender(<NoteMargin {...props} pendingQuestions={[question("p", "pending")]} />);

    const removed = observer.takeRecords().flatMap((record) => [...record.removedNodes]);
    observer.disconnect();
    expect(cards()).toEqual([card("Pergunta a"), card("Pergunta p"), formCard, card("Pergunta z")]);
    expect(removed).not.toContain(formCard);
    expect(field).toHaveFocus();
  });

  it("keeps the form text while the margin is closed", async () => {
    tops = { draft: 200 };
    const props = { ...baseProps, draft };
    const view = render(<NoteMargin {...props} />);
    fireEvent.change(screen.getByLabelText("Pergunta"), { target: { value: "Rascunho" } });
    view.rerender(<NoteMargin {...props} open={false} />);
    expect(cards()[0]?.style.top).toBe("200px");
    view.rerender(<NoteMargin {...props} open />);
    expect(screen.getByLabelText("Pergunta")).toHaveValue("Rascunho");
    expect(cards()[0]?.style.top).toBe("200px");
  });

  it("finishes the sheet width transition before positioning a new form", () => {
    tops = { draft: 500 };
    const finish = vi.fn(() => {
      tops = { draft: 200 };
    });
    const article = document.body.appendChild(document.createElement("article"));
    const endless = vi.fn();
    article.getAnimations = (options) =>
      options?.subtree
        ? [
            { finish } as unknown as Animation,
            {
              finish: endless,
              effect: { getComputedTiming: () => ({ iterations: Infinity }) },
            } as unknown as Animation,
          ]
        : [];
    try {
      const view = render(<NoteMargin {...baseProps} open={false} />, { container: article });
      expect(finish).not.toHaveBeenCalled();
      view.rerender(<NoteMargin {...baseProps} draft={draft} />);
      expect(finish).toHaveBeenCalledOnce();
      expect(endless).not.toHaveBeenCalled();
      expect(cards()[0]?.style.top).toBe("200px");
      view.rerender(<NoteMargin {...baseProps} draft={draft} open={false} />);
      view.rerender(<NoteMargin {...baseProps} draft={draft} />);
      expect(finish).toHaveBeenCalledOnce();
      view.unmount();
    } finally {
      article.remove();
    }
  });

  it("runs one deletion for two clicks and keeps the trash busy until it settles", async () => {
    let resolve: () => void = () => undefined;
    const onDeleteQuestion = vi.fn(() => new Promise<void>((done) => (resolve = done)));
    render(
      <NoteMargin {...baseProps} questions={[question("a")]} onDeleteQuestion={onDeleteQuestion} />,
    );
    const trash = screen.getByRole("button", { name: messages.margin.deleteAriaLabel });

    fireEvent.click(trash);
    fireEvent.click(trash);

    expect(onDeleteQuestion).toHaveBeenCalledTimes(1);
    expect(trash).toHaveAttribute("aria-busy", "true");
    expect(trash).toHaveAttribute("aria-disabled", "true");

    await act(async () => resolve());

    expect(trash).not.toHaveAttribute("aria-busy");
    expect(trash).not.toHaveAttribute("aria-disabled");
  });

  it("disables the draft cancel button while the question is saving", async () => {
    let resolve: () => void = () => undefined;
    const onCreateQuestion = vi.fn(() => new Promise<void>((done) => (resolve = done)));
    render(<NoteMargin {...baseProps} draft={draft} onCreateQuestion={onCreateQuestion} />);
    fireEvent.change(screen.getByLabelText(messages.margin.questionLabel), {
      target: { value: "P" },
    });
    fireEvent.change(screen.getByLabelText(messages.margin.answerLabel), {
      target: { value: "R" },
    });

    fireEvent.submit(screen.getByLabelText(messages.margin.questionLabel).closest("form")!);

    expect(screen.getByRole("button", { name: messages.margin.cancelButton })).toBeDisabled();
    await act(async () => resolve());
    expect(screen.getByRole("button", { name: messages.margin.cancelButton })).toBeEnabled();
  });

  it("disables the pending question buttons while a suggestion is pending", () => {
    const { rerender } = render(
      <NoteMargin {...baseProps} pendingQuestions={[question("p", "pending")]} />,
    );
    const approve = screen.getByRole("button", {
      name: messages.aiReview.approveQuestionAria("Pergunta p"),
    });
    const discard = screen.getByRole("button", {
      name: messages.aiReview.discardQuestionAria("Pergunta p"),
    });
    expect(approve).toBeEnabled();
    expect(discard).toBeEnabled();

    rerender(
      <NoteMargin {...baseProps} pendingQuestions={[question("p", "pending")]} pendingLocked />,
    );

    expect(approve).toBeDisabled();
    expect(discard).toBeDisabled();
  });

  it("keeps quote buttons large enough on mobile only, with visible focus", async () => {
    vi.mocked(suggestQuestions).mockResolvedValue({
      clozes: [{ blockId: "c", quote: "trecho c" }],
      questions: [],
    });
    render(
      <NoteMargin
        {...baseProps}
        questions={[question("a")]}
        pendingQuestions={[question("p", "pending")]}
        aiReview={
          <AiReviewPanel
            noteId="n1"
            hasPendingQuestions
            review={review}
            onPendingReplaced={() => undefined}
            onApplyCloze={() => true}
            onHighlightBlock={() => undefined}
            getNoteText={() => []}
          />
        }
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Sugerir de novo" }));
    await screen.findByRole("button", { name: "“trecho c”" });

    for (const id of ["a", "p", "c"]) {
      expect(screen.getByRole("button", { name: `“trecho ${id}”` })).toHaveClass(
        "min-h-11",
        "md:min-h-0",
        "focus-visible:outline-2",
        "focus-visible:outline-offset-2",
        "focus-visible:outline-bic",
      );
    }
  });

  it.each([
    ["Conectar uma conta", true],
    ["Trocar de assistente", false],
  ])("keeps the prompt controls large enough on mobile only: %s", async (linkName, enabled) => {
    vi.mocked(fetchAiSettings).mockResolvedValue({
      enabled,
      credentials: [],
      promptTarget: "claude",
    } as unknown as Awaited<ReturnType<typeof fetchAiSettings>>);
    render(<PromptHandoff prompt="Pedido" />);
    const link = await screen.findByRole("link", { name: linkName });
    const summary = screen.getByText("Ver o pedido");

    for (const control of [link, summary]) {
      expect(control).toHaveClass("min-h-11", "md:min-h-0", "focus-visible:outline-2");
    }
  });
});
