"use client";

import { Button } from "@margem/ui";
import { useRouter } from "next/navigation";
import * as React from "react";
import { NotebookCard } from "../../../components/studio/notebook-card";
import { notebookCards, type SummaryState } from "../../../components/studio/notebook-list-rules";
import { ScreenHeading, ScreenMain, ScreenTitle } from "../../../components/screen-title";
import { ApiError, fetchStudioNotebooks } from "../../../lib/api";
import { useWorkspace } from "../../../lib/use-workspace";
import { messages } from "../../../messages/pt-br";

const text = messages.studio;

export default function StudioNotebooksPage() {
  const router = useRouter();
  const { status, notebooks } = useWorkspace();
  const [summary, setSummary] = React.useState<SummaryState>({ status: "loading" });
  const requestIdRef = React.useRef(0);

  const loadSummary = React.useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setSummary({ status: "loading" });
    try {
      const result = await fetchStudioNotebooks();
      if (requestIdRef.current === requestId)
        setSummary({ status: "ready", notebooks: result.notebooks });
    } catch (error) {
      if (requestIdRef.current !== requestId) return;
      if (error instanceof ApiError && error.status === 401) {
        router.replace("/entrar");
        return;
      }
      setSummary({ status: "error" });
    }
  }, [router]);

  React.useEffect(() => {
    void loadSummary();
    return () => {
      requestIdRef.current++;
    };
  }, [loadSummary]);

  const cards = notebookCards(notebooks, summary);

  return (
    <ScreenMain className="flex flex-col">
      <ScreenTitle windowName={text.title}>{text.title}</ScreenTitle>
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <ScreenHeading className="text-3xl leading-tight md:text-4xl">{text.title}</ScreenHeading>
        {summary.status === "error" ? (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 rounded-lg bg-paper p-4 shadow-xs"
          >
            <p className="text-sm text-ink-muted">{text.listLoadError}</p>
            <Button type="button" variant="secondary" onClick={() => void loadSummary()}>
              {text.retry}
            </Button>
          </div>
        ) : null}
        {status === "ready" && notebooks.length === 0 ? (
          <div className="rounded-lg bg-paper p-8 shadow-xs">
            <h2 className="font-serif text-xl font-semibold text-ink">
              {messages.notebooks.emptyTitle}
            </h2>
            <p className="mt-2 max-w-prose text-sm text-ink-muted">
              {messages.notebooks.emptyDescription}
            </p>
          </div>
        ) : (
          <ul
            className="grid grid-cols-[repeat(auto-fill,minmax(17.5rem,1fr))] gap-5"
            aria-busy={status !== "ready" || undefined}
          >
            {cards.map((card) => (
              <li key={card.id}>
                <NotebookCard card={card} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </ScreenMain>
  );
}
