"use client";

import type { AiUnavailableReason, QuestionDto } from "@margem/shared";
import { Button } from "@margem/ui";
import { Sparkles } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { ApiError, isAiUnavailable, suggestQuestions } from "../../lib/api";
import { buildHandoffPrompt } from "../../lib/prompt-handoff";
import { PromptHandoff } from "../ai/prompt-handoff";
import { createErrorMessage } from "../../lib/errors";
import type { QuestionReview } from "../../lib/use-question-review";
import { messages } from "../../messages/pt-br";
import { useShell } from "../shell-context";

const SETTINGS_REASONS: AiUnavailableReason[] = ["disabled", "feature_disabled"];

interface ClozeSuggestion {
  blockId: string;
  quote: string;
}

interface AiReviewPanelProps {
  noteId: string;
  hasPendingQuestions: boolean;
  review: QuestionReview;
  onPendingReplaced: (pending: QuestionDto[]) => void;
  onApplyCloze: (blockId: string, quote: string) => boolean;
  onHighlightBlock: (blockId: string) => void;
  getNoteText: () => string[];
  onSuggestingChange?: (suggesting: boolean) => void;
}

type Feedback = { tone: "info" | "error"; text: string; settingsLink?: boolean } | null;

export function AiReviewPanel({
  noteId,
  hasPendingQuestions,
  review,
  onPendingReplaced,
  onApplyCloze,
  onHighlightBlock,
  getNoteText,
  onSuggestingChange,
}: AiReviewPanelProps) {
  const { cancelOpening } = useShell();
  const [clozes, setClozes] = React.useState<ClozeSuggestion[]>([]);
  const [suggesting, setSuggesting] = React.useState(false);
  const [feedback, setFeedback] = React.useState<Feedback>(null);
  const [asked, setAsked] = React.useState(false);
  const [handoff, setHandoff] = React.useState<string | null>(null);

  React.useEffect(() => {
    onSuggestingChange?.(suggesting);
  }, [suggesting, onSuggestingChange]);

  React.useEffect(() => () => onSuggestingChange?.(false), [onSuggestingChange]);

  React.useEffect(() => {
    setClozes([]);
    setFeedback(null);
    setAsked(false);
    setHandoff(null);
  }, [noteId]);

  React.useLayoutEffect(() => {
    if (review.busyId || review.notice) setFeedback(null);
  }, [review.busyId, review.notice]);

  const mountedRef = React.useRef(false);
  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  function showSuggestionFeedback(next: Feedback) {
    if (!mountedRef.current) return;
    review.clearNotice();
    setFeedback(next);
  }

  async function handleSuggest() {
    review.clearNotice();
    setSuggesting(true);
    setFeedback(null);
    setHandoff(null);
    try {
      const result = await suggestQuestions(noteId);
      setClozes(result.clozes);
      onPendingReplaced(result.questions);
      setAsked(true);
      if (result.clozes.length === 0 && result.questions.length === 0) {
        showSuggestionFeedback({ tone: "info", text: messages.aiReview.nothingFound });
      }
    } catch (error) {
      showSuggestionFeedback(unavailableFeedback(error));
      if (isAiUnavailable(error)) {
        setHandoff(buildHandoffPrompt({ kind: "suggest", note: getNoteText() }));
      }
    } finally {
      setSuggesting(false);
    }
  }

  function handleApproveCloze(cloze: ClozeSuggestion) {
    review.clearNotice();
    const applied = onApplyCloze(cloze.blockId, cloze.quote);
    setClozes((prev) => prev.filter((item) => item !== cloze));
    setFeedback({
      tone: applied ? "info" : "error",
      text: applied ? messages.aiReview.clozeApplied : messages.aiReview.clozeMissing,
    });
  }

  const hasSuggestions = clozes.length > 0 || hasPendingQuestions;

  return (
    <section
      aria-labelledby="ai-review-title"
      className="flex flex-col gap-3 rounded-md border border-bic/30 bg-paper p-3 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="ai-review-title" className="shrink-0 text-xs font-semibold text-bic">
          {messages.aiReview.title}
        </h3>
        <Button
          type="button"
          size="sm"
          variant={hasSuggestions ? "ghost" : "secondary"}
          loading={suggesting}
          disabled={review.busyId !== null}
          onClick={() => void handleSuggest()}
        >
          {suggesting ? null : (
            <Sparkles className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
          )}
          {suggesting
            ? messages.aiReview.suggesting
            : asked || hasSuggestions
              ? messages.aiReview.suggestAgain
              : messages.aiReview.suggest}
        </Button>
      </div>

      {!hasSuggestions && !feedback && !review.notice ? (
        <p className="text-xs leading-relaxed text-ink-muted">{messages.aiReview.intro}</p>
      ) : null}

      <div aria-live="polite" className="empty:hidden">
        {feedback ? (
          <p
            className={feedback.tone === "error" ? "text-xs text-danger" : "text-xs text-ink-muted"}
          >
            {feedback.text}{" "}
            {feedback.settingsLink ? (
              <Link
                href="/configuracoes/ia"
                scroll={false}
                onNavigate={cancelOpening}
                className="font-medium text-bic underline-offset-4 hover:underline"
              >
                {messages.aiReview.openSettings}
              </Link>
            ) : null}
          </p>
        ) : null}
      </div>
      <div aria-live="polite" className="empty:hidden">
        {review.notice ? (
          <p
            className={
              review.notice.tone === "error" ? "text-xs text-danger" : "text-xs text-ink-muted"
            }
          >
            {review.notice.text}
          </p>
        ) : null}
      </div>
      {handoff ? <PromptHandoff prompt={handoff} /> : null}

      {clozes.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {clozes.map((cloze) => (
            <li
              key={`${cloze.blockId}:${cloze.quote}`}
              className="flex flex-col gap-2 rounded-md border border-dashed border-marker bg-marker-soft/30 p-2.5"
            >
              <span className="text-[11px] font-medium text-ink-muted">
                {messages.aiReview.clozeLabel}
              </span>
              <button
                type="button"
                onClick={() => onHighlightBlock(cloze.blockId)}
                className="min-h-11 text-left font-serif text-sm text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic md:min-h-0"
              >
                “{cloze.quote}”
              </button>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={suggesting}
                  aria-label={messages.aiReview.approveClozeAria(cloze.quote)}
                  onClick={() => handleApproveCloze(cloze)}
                >
                  {messages.aiReview.approve}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={suggesting}
                  aria-label={messages.aiReview.discardClozeAria(cloze.quote)}
                  onClick={() => setClozes((prev) => prev.filter((item) => item !== cloze))}
                >
                  {messages.aiReview.discard}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function unavailableFeedback(error: unknown): Feedback {
  const reason = error instanceof ApiError ? error.aiUnavailable : undefined;
  if (!reason) {
    return { tone: "error", text: createErrorMessage(error, messages.aiReview.genericError) };
  }
  return {
    tone: "error",
    text: messages.aiReview.unavailable[reason],
    settingsLink: SETTINGS_REASONS.includes(reason),
  };
}
