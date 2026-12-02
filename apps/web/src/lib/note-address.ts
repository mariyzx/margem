export type NoteAddress =
  { kind: "note"; noteId: string } | { kind: "notebook"; notebookId: string } | { kind: "last" };

export function noteHref(noteId: string): string {
  return `/#note=${encodeURIComponent(noteId)}`;
}

export function notebookHref(notebookId: string): string {
  return `/#notebook=${encodeURIComponent(notebookId)}`;
}

export function readNoteAddress(params: Pick<URLSearchParams, "get">): NoteAddress {
  const noteId = params.get("note");
  if (noteId) return { kind: "note", noteId };
  const notebookId = params.get("notebook");
  return notebookId ? { kind: "notebook", notebookId } : { kind: "last" };
}

export function addressHref(address: NoteAddress): string {
  if (address.kind === "note") return noteHref(address.noteId);
  if (address.kind === "notebook") return notebookHref(address.notebookId);
  return "/";
}
