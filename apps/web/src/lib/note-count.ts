import type { NotebookDto } from "@margem/shared";

export function changeNoteCount(notebook: NotebookDto, delta: number): NotebookDto {
  if (notebook.noteCount === undefined) return notebook;
  return { ...notebook, noteCount: Math.max(0, notebook.noteCount + delta) };
}
