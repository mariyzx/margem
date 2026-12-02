"use client";

import { cn } from "@margem/config/cn";
import type { CreateQuestionInput, GradedAnswerDto, QuestionDto } from "@margem/shared";
import { Button, Field } from "@margem/ui";
import { Loader2, Trash2 } from "lucide-react";
import * as React from "react";
import { gradeAnswers, isAiUnavailable } from "../../lib/api";
import { createErrorMessage } from "../../lib/errors";
import { buildHandoffPrompt } from "../../lib/prompt-handoff";
import { useSingleFlight } from "../../lib/use-single-flight";
import { useMarginLayout, type MarginItem } from "../../lib/use-margin-layout";
import { useMediaQuery } from "../../lib/use-media-query";
import type { QuestionReview } from "../../lib/use-question-review";
import { messages } from "../../messages/pt-br";
import { PromptHandoff } from "../ai/prompt-handoff";
import type { NoteEditorApi } from "./note-editor";
import { PendingQuestionCard } from "./pending-question-card";
import type { QuestionAnchorDraft } from "./selection-toolbar";
import { StudyQuestion } from "./study-question";

const DRAFT_ID = "question-draft";

interface MarginCardProps {
  id: string;
  aligned: boolean;
  top: number | undefined;
  register: (id: string, node: HTMLElement) => () => void;
  children: React.ReactNode;
}

function MarginCard({ id, aligned, top, register, children }: MarginCardProps) {
  const ref = React.useRef<HTMLLIElement>(null);
  React.useLayoutEffect(
    () => (ref.current ? register(id, ref.current) : undefined),
    [id, register],
  );
  return (
    <li
      ref={ref}
      style={aligned ? { top: top ?? 0 } : undefined}
      className={cn(
        "min-w-0",
        aligned && "absolute right-4 left-4",
        aligned && top === undefined && "opacity-0",
      )}
    >
      {children}
    </li>
  );
}

interface NoteMarginProps {
  mode?: "write" | "study";
  questions: QuestionDto[];
  pendingQuestions: QuestionDto[];
  review: QuestionReview;
  editorApi: NoteEditorApi | null;
  open: boolean;
  draft: QuestionAnchorDraft | null;
  studyResults?: Record<string, "correct" | "missed">;
  onMarkStudyResult?: (questionId: string, result: "correct" | "missed") => void;
  onCancelDraft: () => void;
  onCreateQuestion: (input: CreateQuestionInput) => Promise<void>;
  onDeleteQuestion: (questionId: string) => Promise<void>;
  onHighlightBlock: (blockId: string) => void;
  aiReview?: React.ReactNode;
  pendingLocked?: boolean;
}

export function NoteMargin({
  mode = "write",
  questions,
  pendingQuestions,
  review,
  editorApi,
  open,
  draft,
  studyResults = {},
  onMarkStudyResult,
  onCancelDraft,
  onCreateQuestion,
  onDeleteQuestion,
  onHighlightBlock,
  aiReview,
  pendingLocked = false,
}: NoteMarginProps) {
  const [text, setText] = React.useState("");
  const [answer, setAnswer] = React.useState("");
  const [error, setError] = React.useState<string | undefined>();
  const [saving, setSaving] = React.useState(false);
  const flight = useSingleFlight();
  const [revealedIds, setRevealedIds] = React.useState<Record<string, boolean>>({});
  const [answers, setAnswers] = React.useState<Record<string, string>>({});
  const [graded, setGraded] = React.useState<Record<string, GradedAnswerDto>>({});
  const [grading, setGrading] = React.useState(false);
  const [gradeError, setGradeError] = React.useState(false);
  const [gradeHandoff, setGradeHandoff] = React.useState<string | null>(null);

  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const visibleQuestions = React.useMemo(
    () => (mode === "write" ? [...questions, ...pendingQuestions] : questions),
    [mode, pendingQuestions, questions],
  );
  const items = React.useMemo<MarginItem[]>(
    () => [
      ...(draft
        ? [
            {
              id: DRAFT_ID,
              anchor: draft.blockId ? { blockId: draft.blockId, quote: draft.quote } : null,
            },
          ]
        : []),
      ...visibleQuestions.map((question) => ({
        id: question.id,
        anchor:
          question.anchor && question.anchor.status !== "orphaned"
            ? { blockId: question.anchor.blockId, quote: question.anchor.quote }
            : null,
      })),
    ],
    [draft, visibleQuestions],
  );
  const draftFormRef = React.useRef<HTMLFormElement>(null);

  const positionedDraftRef = React.useRef<QuestionAnchorDraft | null>(null);

  React.useLayoutEffect(() => {
    if (!draft || !open || positionedDraftRef.current === draft) return;
    positionedDraftRef.current = draft;
    const sheet = draftFormRef.current?.closest("article");
    sheet?.getAnimations?.({ subtree: true }).forEach((animation) => {
      if (animation.effect?.getComputedTiming().iterations !== Infinity) animation.finish();
    });
  }, [draft, open]);

  const { containerRef, generalRef, registerCard, layout } = useMarginLayout({
    items,
    editorApi,
    enabled: isDesktop && open,
    frozen: isDesktop && !open,
  });
  const tops = new Map(layout?.positions.map((position) => [position.id, position.top]));
  const order = new Map(layout?.positions.map((position, index) => [position.id, index]));
  const orderedItems = layout
    ? [...items].sort((a, b) => (order.get(a.id) ?? -1) - (order.get(b.id) ?? -1))
    : items;
  const questionsById = new Map(visibleQuestions.map((question) => [question.id, question]));

  const toGrade = questions.filter(
    (question) => !revealedIds[question.id] && (answers[question.id] ?? "").trim().length > 0,
  );

  async function handleGradeAll() {
    if (toGrade.length === 0) return;
    setGrading(true);
    setGradeError(false);
    setGradeHandoff(null);
    try {
      const results = await gradeAnswers(
        toGrade.map((question) => ({
          questionId: question.id,
          answer: (answers[question.id] ?? "").trim(),
        })),
      );
      setGraded((prev) => ({
        ...prev,
        ...Object.fromEntries(results.map((result) => [result.questionId, result])),
      }));
      setRevealedIds((prev) => ({
        ...prev,
        ...Object.fromEntries(results.map((result) => [result.questionId, true])),
      }));
    } catch (error) {
      setGradeError(true);
      if (isAiUnavailable(error)) {
        setGradeHandoff(
          buildHandoffPrompt({
            kind: "grade",
            items: toGrade.map((question) => ({
              question: question.text,
              expected: question.answer,
              answer: (answers[question.id] ?? "").trim(),
            })),
          }),
        );
      }
    } finally {
      setGrading(false);
    }
  }

  React.useEffect(() => {
    if (!draft) return;
    const frame = requestAnimationFrame(() => {
      const field = draftFormRef.current?.querySelector<HTMLElement>("input, textarea");
      field?.focus({ preventScroll: true });
      draftFormRef.current?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [draft]);

  React.useEffect(() => {
    setText("");
    setAnswer("");
    setError(undefined);
  }, [draft]);

  React.useEffect(() => {
    setRevealedIds({});
    setAnswers({});
    setGraded({});
    setGradeError(false);
    setGradeHandoff(null);
  }, [mode]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    if (!text.trim() || !answer.trim()) {
      setError("Preencha a pergunta e a resposta.");
      return;
    }

    setSaving(true);
    setError(undefined);
    try {
      await onCreateQuestion({
        text: text.trim(),
        answer: answer.trim(),
        anchor: draft,
      });
      setText("");
      setAnswer("");
    } catch (error) {
      setError(createErrorMessage(error, messages.margin.saveError));
    } finally {
      setSaving(false);
    }
  }

  const draftForm = draft ? (
    <form
      ref={draftFormRef}
      onSubmit={handleSubmit}
      className="flex scroll-mt-[calc(var(--editor-header-height,0px)+1rem)] flex-col gap-3 rounded-md border border-bic/40 bg-paper p-3 shadow-xs"
      noValidate
    >
      <blockquote className="border-l-2 border-bic pl-2.5 font-serif text-xs text-ink-muted italic">
        “{draft.quote}”
      </blockquote>

      <Field
        label={messages.margin.questionLabel}
        placeholder={messages.margin.questionPlaceholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (error) setError(undefined);
        }}
      />

      <Field
        label={messages.margin.answerLabel}
        placeholder={messages.margin.answerPlaceholder}
        value={answer}
        onChange={(e) => {
          setAnswer(e.target.value);
          if (error) setError(undefined);
        }}
        error={error}
      />

      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" loading={saving}>
          {saving ? messages.margin.savingButton : messages.margin.saveButton}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={onCancelDraft}>
          {messages.margin.cancelButton}
        </Button>
      </div>
    </form>
  ) : null;

  function renderApprovedQuestion(question: QuestionDto) {
    const anchor = question.anchor;
    const isOrphaned = anchor?.status === "orphaned";
    return (
      <div className="rounded-md border border-line bg-paper p-3 shadow-xs">
        {anchor ? (
          <div className="mb-2 flex items-start justify-between gap-2">
            <button
              type="button"
              disabled={isOrphaned || !anchor.blockId}
              onClick={() => onHighlightBlock(anchor.blockId)}
              className={cn(
                "min-h-11 border-l-2 pl-2 text-left font-serif text-xs italic transition-colors duration-fast focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic md:min-h-0",
                isOrphaned
                  ? "cursor-default border-margin-rule text-ink-muted"
                  : "border-bic text-ink-muted hover:text-ink",
              )}
            >
              “{anchor.quote}”
            </button>
            {isOrphaned ? (
              <span className="shrink-0 rounded-sm bg-margin px-1.5 py-0.5 text-xs text-ink-muted">
                {messages.margin.orphanedBadge}
              </span>
            ) : null}
          </div>
        ) : null}
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-medium text-ink">{question.text}</p>
          {mode === "write" ? (
            <button
              type="button"
              aria-label={messages.margin.deleteAriaLabel}
              aria-disabled={flight.isBusy(`delete:${question.id}`) || undefined}
              aria-busy={flight.isBusy(`delete:${question.id}`) || undefined}
              onClick={() =>
                void flight.run(`delete:${question.id}`, () => onDeleteQuestion(question.id))
              }
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-ink-muted transition-colors duration-fast hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic aria-disabled:cursor-progress aria-disabled:opacity-50 md:h-8 md:w-8"
            >
              {flight.isBusy(`delete:${question.id}`) ? (
                <Loader2
                  className="h-3.5 w-3.5 motion-safe:animate-spin"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              ) : (
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              )}
            </button>
          ) : null}
        </div>
        {mode === "study" ? (
          <StudyQuestion
            question={question}
            answer={answers[question.id] ?? ""}
            onAnswerChange={(value) =>
              setAnswers((previous) => ({ ...previous, [question.id]: value }))
            }
            revealed={Boolean(revealedIds[question.id])}
            onReveal={() => setRevealedIds((previous) => ({ ...previous, [question.id]: true }))}
            graded={graded[question.id]}
            result={studyResults[question.id]}
            onMarkResult={(result) => onMarkStudyResult?.(question.id, result)}
            locked={grading}
          />
        ) : null}
      </div>
    );
  }

  return (
    <aside aria-label={messages.margin.title} className="h-full">
      <div
        ref={containerRef}
        className="relative min-h-full p-4"
        style={layout ? { minHeight: layout.bottom + 16 } : undefined}
      >
        <div ref={generalRef} className="flex flex-col gap-4">
          <h2 className="text-sm font-semibold text-ink">{messages.margin.title}</h2>
          {mode === "write" ? aiReview : null}
          {mode === "study" && questions.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                loading={grading}
                disabled={toGrade.length === 0}
                onClick={() => void handleGradeAll()}
              >
                {grading ? messages.study.grading : messages.study.gradeAll(toGrade.length)}
              </Button>
              <p
                aria-live="polite"
                className={gradeError ? "text-xs text-danger" : "text-xs text-ink-muted"}
              >
                {gradeError
                  ? messages.study.gradeError
                  : toGrade.length === 0
                    ? messages.study.gradeHint
                    : null}
              </p>
              {gradeHandoff ? <PromptHandoff prompt={gradeHandoff} /> : null}
            </div>
          ) : null}
          {items.length === 0 ? (
            <p className="text-xs leading-relaxed text-ink-muted">{messages.margin.empty}</p>
          ) : null}
        </div>
        <ul className={cn(!layout && "mt-4 flex flex-col gap-3")}>
          {orderedItems.map((item) => {
            const question = questionsById.get(item.id);
            return (
              <MarginCard
                key={item.id}
                id={item.id}
                aligned={layout !== null}
                top={tops.get(item.id)}
                register={registerCard}
              >
                {item.id === DRAFT_ID ? (
                  draftForm
                ) : question?.status === "pending" ? (
                  <PendingQuestionCard
                    question={question}
                    review={review}
                    locked={pendingLocked}
                    onHighlightBlock={onHighlightBlock}
                  />
                ) : question ? (
                  renderApprovedQuestion(question)
                ) : null}
              </MarginCard>
            );
          })}
        </ul>
      </div>
    </aside>
  );
}
