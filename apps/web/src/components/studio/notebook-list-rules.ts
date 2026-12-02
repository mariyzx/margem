import type { NotebookColor, NotebookDto, StudioNotebookSummaryDto } from "@margem/shared";

export type SummaryState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; notebooks: StudioNotebookSummaryDto[] };

export type CardState =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "empty" }
  | { kind: "ready"; mastery: number | null; sources: number; practices: number };

export interface NotebookCardModel {
  id: string;
  name: string;
  color: NotebookColor;
  href: string;
  state: CardState;
}

export function notebookCards(
  notebooks: NotebookDto[],
  summary: SummaryState,
): NotebookCardModel[] {
  const byId =
    summary.status === "ready" ? new Map(summary.notebooks.map((item) => [item.id, item])) : null;
  return notebooks.map((notebook) => ({
    id: notebook.id,
    name: notebook.name,
    color: notebook.color,
    href: `/estudio/${encodeURIComponent(notebook.id)}`,
    state: cardState(summary.status, byId?.get(notebook.id)),
  }));
}

function cardState(
  status: SummaryState["status"],
  item: StudioNotebookSummaryDto | undefined,
): CardState {
  if (status === "loading") return { kind: "loading" };
  if (status === "error") return { kind: "unavailable" };
  if (!item || item.sources === 0) return { kind: "empty" };
  return { kind: "ready", mastery: item.mastery, sources: item.sources, practices: item.practices };
}
