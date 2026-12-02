import { act, renderHook } from "@testing-library/react";
import type { QuestionDto } from "@margem/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { approveQuestion, discardQuestion } from "./api";
import { useQuestionReview } from "./use-question-review";

vi.mock("./api", () => ({ approveQuestion: vi.fn(), discardQuestion: vi.fn() }));

const question = { id: "q", status: "pending" } as QuestionDto;

describe("useQuestionReview", () => {
  beforeEach(() => vi.resetAllMocks());

  it("approves and discards through one shared state", async () => {
    const approved = { ...question, status: "approved" } as QuestionDto;
    vi.mocked(approveQuestion).mockResolvedValue(approved);
    const onApproved = vi.fn();
    const onDiscarded = vi.fn();
    const { result } = renderHook(() => useQuestionReview({ onApproved, onDiscarded }));

    await act(() => result.current.review(question, "approve"));
    expect(onApproved).toHaveBeenCalledWith(approved);
    expect(result.current.notice).toEqual({ tone: "info", text: "Pergunta aprovada" });

    await act(() => result.current.review(question, "discard"));
    expect(discardQuestion).toHaveBeenCalledWith("q");
    expect(onDiscarded).toHaveBeenCalledWith("q");
    expect(result.current.busyId).toBeNull();
  });

  it("keeps the question and shows an error when the action fails", async () => {
    vi.mocked(approveQuestion).mockRejectedValue(new Error("offline"));
    const onApproved = vi.fn();
    const { result } = renderHook(() => useQuestionReview({ onApproved, onDiscarded: vi.fn() }));
    await act(() => result.current.review(question, "approve"));
    expect(onApproved).not.toHaveBeenCalled();
    expect(result.current.notice?.tone).toBe("error");
  });

  it("ignores another action while one is in progress", async () => {
    let finish: (value: QuestionDto) => void = () => undefined;
    vi.mocked(approveQuestion).mockImplementation(
      () => new Promise((resolve) => (finish = resolve)),
    );
    const onApproved = vi.fn();
    const { result } = renderHook(() => useQuestionReview({ onApproved, onDiscarded: vi.fn() }));

    await act(async () => {
      const first = result.current.review(question, "approve");
      const second = result.current.review(question, "approve");
      const third = result.current.review(question, "discard");
      finish(question);
      await Promise.all([first, second, third]);
    });

    expect(approveQuestion).toHaveBeenCalledOnce();
    expect(discardQuestion).not.toHaveBeenCalled();
    expect(onApproved).toHaveBeenCalledOnce();

    await act(() => result.current.review(question, "discard"));
    expect(discardQuestion).toHaveBeenCalledOnce();
  });
});
