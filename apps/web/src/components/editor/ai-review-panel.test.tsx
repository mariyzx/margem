import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

interface LinkStubProps extends Omit<React.ComponentProps<"a">, "href"> {
  href: string;
  scroll?: boolean;
  onNavigate?: () => void;
}

vi.mock("next/link", () => ({
  default: ({ href, scroll, onNavigate, onClick, ...rest }: LinkStubProps) => (
    <a
      {...rest}
      href={href}
      data-scroll={String(scroll)}
      onClick={(event) => {
        onClick?.(event);
        event.preventDefault();
        if (!event.ctrlKey && !event.metaKey) onNavigate?.();
      }}
    />
  ),
}));
vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
  fetchAiSettings: vi.fn(),
  suggestQuestions: vi.fn(),
}));

import { ApiError, fetchAiSettings, suggestQuestions } from "../../lib/api";
import { messages } from "../../messages/pt-br";
import { ShellContext, useShell } from "../shell-context";
import { AiReviewPanel } from "./ai-review-panel";

const cancelOpening = vi.fn();

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <ShellContext.Provider value={{ ...useShell(), cancelOpening }}>
      {children}
    </ShellContext.Provider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchAiSettings).mockRejectedValue(new Error("offline"));
  vi.mocked(suggestQuestions).mockRejectedValue(
    new ApiError("unavailable", 503, undefined, "feature_disabled"),
  );
});

describe("AiReviewPanel settings link", () => {
  it("counts as a new choice, except in a new tab", async () => {
    render(
      <AiReviewPanel
        noteId="n1"
        hasPendingQuestions={false}
        review={{ busyId: null, notice: null, review: vi.fn(), clearNotice: vi.fn() }}
        onPendingReplaced={vi.fn()}
        onApplyCloze={vi.fn()}
        onHighlightBlock={vi.fn()}
        getNoteText={() => []}
      />,
      { wrapper: Shell },
    );
    fireEvent.click(screen.getByRole("button", { name: messages.aiReview.suggest }));
    const link = await screen.findByRole("link", { name: messages.aiReview.openSettings });
    expect(link).toHaveAttribute("href", "/configuracoes/ia");
    expect.soft(link).toHaveAttribute("data-scroll", "false");
    fireEvent.click(link, { ctrlKey: true });
    fireEvent.click(link, { metaKey: true });
    expect(cancelOpening).not.toHaveBeenCalled();
    fireEvent.click(link);
    expect(cancelOpening).toHaveBeenCalledOnce();
  });
});

function renderPanel(
  props: Partial<React.ComponentProps<typeof AiReviewPanel>> = {},
  busyId: string | null = null,
) {
  return render(
    <AiReviewPanel
      noteId="n1"
      hasPendingQuestions={false}
      review={{ busyId, notice: null, review: vi.fn(), clearNotice: vi.fn() }}
      onPendingReplaced={vi.fn()}
      onApplyCloze={vi.fn()}
      onHighlightBlock={vi.fn()}
      getNoteText={() => []}
      {...props}
    />,
    { wrapper: Shell },
  );
}

describe("AiReviewPanel conflicting actions", () => {
  it("disables suggesting while a question review is busy", () => {
    renderPanel({}, "q1");
    expect(screen.getByRole("button", { name: messages.aiReview.suggest })).toBeDisabled();
  });

  it("locks the suggestion cards and reports the pending suggestion while suggesting", async () => {
    let resolve: (value: { clozes: never[]; questions: never[] }) => void = () => undefined;
    vi.mocked(suggestQuestions)
      .mockResolvedValueOnce({ clozes: [{ blockId: "b1", quote: "trecho" }], questions: [] })
      .mockReturnValueOnce(
        new Promise((done) => {
          resolve = done;
        }),
      );
    const onSuggestingChange = vi.fn();
    renderPanel({ onSuggestingChange });
    fireEvent.click(screen.getByRole("button", { name: messages.aiReview.suggest }));
    const approve = await screen.findByRole("button", {
      name: messages.aiReview.approveClozeAria("trecho"),
    });
    expect(approve).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: messages.aiReview.suggestAgain }));

    await waitFor(() => expect(approve).toBeDisabled());
    expect(
      screen.getByRole("button", { name: messages.aiReview.discardClozeAria("trecho") }),
    ).toBeDisabled();
    expect(onSuggestingChange).toHaveBeenLastCalledWith(true);

    await act(async () => resolve({ clozes: [], questions: [] }));

    expect(onSuggestingChange).toHaveBeenLastCalledWith(false);
  });
});
