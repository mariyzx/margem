import { z } from "zod";

export const editorLayoutSchema = z
  .object({
    version: z.literal(1),
    sidebarOpen: z.boolean(),
    marginOpen: z.boolean(),
    wide: z.boolean(),
  })
  .strict();

export type EditorLayout = z.infer<typeof editorLayoutSchema>;

export const DEFAULT_EDITOR_LAYOUT: EditorLayout = {
  version: 1,
  sidebarOpen: true,
  marginOpen: true,
  wide: false,
};
