"use client";

import type { QuestionDto } from "@margem/shared";
import * as React from "react";
import { messages } from "../messages/pt-br";
import { approveQuestion, discardQuestion } from "./api";

export interface ReviewNotice {
  tone: "info" | "error";
  text: string;
}

export interface QuestionReview {
  busyId: string | null;
  notice: ReviewNotice | null;
  review: (question: QuestionDto, action: "approve" | "discard") => Promise<void>;
  clearNotice: () => void;
}

interface QuestionReviewOptions {
  onApproved: (question: QuestionDto) => void;
  onDiscarded: (questionId: string) => void;
}

export function useQuestionReview({
  onApproved,
  onDiscarded,
}: QuestionReviewOptions): QuestionReview {
  const busyRef = React.useRef(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<ReviewNotice | null>(null);

  const clearNotice = React.useCallback(() => setNotice(null), []);

  async function review(question: QuestionDto, action: "approve" | "discard") {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyId(question.id);
    setNotice(null);
    try {
      if (action === "approve") {
        onApproved(await approveQuestion(question.id));
        setNotice({ tone: "info", text: messages.aiReview.questionApproved });
      } else {
        await discardQuestion(question.id);
        onDiscarded(question.id);
      }
    } catch {
      setNotice({ tone: "error", text: messages.aiReview.actionError });
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
  }

  return { busyId, notice, review, clearNotice };
}
