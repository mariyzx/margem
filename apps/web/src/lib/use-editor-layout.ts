"use client";

import { DEFAULT_EDITOR_LAYOUT, editorLayoutSchema, type EditorLayout } from "@margem/shared";
import * as React from "react";

export const EDITOR_LAYOUT_KEY = "margem:editor-layout";
export type EditorLayoutPatch = Partial<Omit<EditorLayout, "version">>;

function readEditorLayout(): EditorLayout {
  if (typeof window === "undefined") return DEFAULT_EDITOR_LAYOUT;
  try {
    const saved = JSON.parse(window.localStorage.getItem(EDITOR_LAYOUT_KEY) ?? "null") as unknown;
    const parsed = editorLayoutSchema.safeParse(saved);
    return parsed.success ? parsed.data : DEFAULT_EDITOR_LAYOUT;
  } catch {
    return DEFAULT_EDITOR_LAYOUT;
  }
}

function saveEditorLayout(layout: EditorLayout): boolean {
  try {
    window.localStorage.setItem(EDITOR_LAYOUT_KEY, JSON.stringify(layout));
    return true;
  } catch {
    return false;
  }
}

export function useEditorLayout() {
  const [layout, setLayout] = React.useState(readEditorLayout);

  React.useEffect(() => {
    saveEditorLayout(layout);
  }, [layout]);

  const updateLayout = React.useCallback((patch: EditorLayoutPatch) => {
    setLayout((previous) => ({ ...previous, ...patch }));
  }, []);

  return { layout, updateLayout };
}
