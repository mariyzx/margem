import { fireEvent, render, screen } from "@testing-library/react";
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
