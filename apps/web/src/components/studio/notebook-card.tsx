import { cn } from "@margem/config/cn";
import { Skeleton } from "@margem/ui";
import Link from "next/link";
import { useShell } from "../shell-context";
import { messages } from "../../messages/pt-br";
import { COLOR_DOT_CLASSES } from "../notebook-colors";
import type { NotebookCardModel } from "./notebook-list-rules";
import { VALUE_COLOR } from "./source-card";
import { masteryLevel } from "./studio-rules";

const text = messages.studio;

export function NotebookCard({ card }: { card: NotebookCardModel }) {
  const { state } = card;
  const { cancelOpening } = useShell();
  const titleId = `studio-notebook-${card.id}`;
  return (
    <Link
      href={card.href}
      scroll={false}
      onNavigate={cancelOpening}
      aria-labelledby={titleId}
      aria-busy={state.kind === "loading" ? true : undefined}
      data-empty={state.kind === "empty" ? "true" : undefined}
      className={cn(
        "flex min-h-32 flex-col gap-3 rounded-lg bg-paper px-5 py-4 shadow-xs transition-[transform,box-shadow] duration-base ease-margem-out hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic motion-reduce:transition-none motion-reduce:hover:translate-y-0",
        state.kind === "empty" && "bg-margin shadow-none",
      )}
    >
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className={cn("h-2.5 w-2.5 shrink-0 rounded-full", COLOR_DOT_CLASSES[card.color])}
        />
        <h2
          id={titleId}
          className="truncate font-serif text-xl leading-snug font-semibold text-ink"
        >
          {card.name}
        </h2>
      </div>
      <CardBody card={card} />
    </Link>
  );
}

function CardBody({ card }: { card: NotebookCardModel }) {
  const { state } = card;
  if (state.kind === "loading") {
    return (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-4 w-40" />
      </div>
    );
  }
  if (state.kind === "unavailable") return null;
  if (state.kind === "empty")
    return <span className="text-sm text-ink-muted">{text.noMaterial}</span>;
  const level = masteryLevel(state.mastery);
  return (
    <div className="flex flex-col gap-1">
      {state.mastery === null ? null : (
        <span className="text-sm text-ink-muted">
          {text.mastery}{" "}
          <span className={cn("font-serif text-2xl font-semibold", VALUE_COLOR[level])}>
            {state.mastery}%
          </span>
        </span>
      )}
      <span className="text-sm text-ink-muted">
        {text.notebookCounts(state.sources, state.practices)}
      </span>
    </div>
  );
}
