"use client";

import type { QuestionDto } from "@margem/shared";
import { Button } from "@margem/ui";
import type { QuestionReview } from "../../lib/use-question-review";
import { messages } from "../../messages/pt-br";

interface PendingQuestionCardProps {
  question: QuestionDto;
  review: QuestionReview;
  locked?: boolean;
  onHighlightBlock: (blockId: string) => void;
}

export function PendingQuestionCard({
  question,
  review,
  locked = false,
  onHighlightBlock,
}: PendingQuestionCardProps) {
  const anchor = question.anchor;
  return (
    <div className="flex flex-col gap-2 rounded-md border border-dashed border-bic/50 bg-paper p-3">
      <span className="text-xs font-medium text-ink-muted">{messages.aiReview.questionLabel}</span>
      {anchor ? (
        <button
          type="button"
          disabled={anchor.status === "orphaned"}
          onClick={() => onHighlightBlock(anchor.blockId)}
          className="min-h-11 border-l-2 border-bic pl-2 text-left font-serif text-xs text-ink-muted italic hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic md:min-h-0"
        >
          “{anchor.quote}”
        </button>
      ) : null}
      {anchor?.status === "orphaned" ? (
        <span className="text-xs text-ink-muted">{messages.margin.orphanedBadge}</span>
      ) : null}
      <p className="text-sm font-medium text-ink">{question.text}</p>
      <p className="text-xs text-ink-muted">{question.answer}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          loading={review.busyId === question.id}
          disabled={locked || (review.busyId !== null && review.busyId !== question.id)}
          aria-label={messages.aiReview.approveQuestionAria(question.text)}
          onClick={() => void review.review(question, "approve")}
        >
          {messages.aiReview.approve}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={locked || review.busyId !== null}
          aria-label={messages.aiReview.discardQuestionAria(question.text)}
          onClick={() => void review.review(question, "discard")}
        >
          {messages.aiReview.discard}
        </Button>
      </div>
    </div>
  );
}
