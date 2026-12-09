"use client";

import { DEFAULT_EDITOR_LAYOUT, type EditorLayout } from "@margem/shared";
import * as React from "react";
import type { EditorLayoutPatch } from "../lib/use-editor-layout";

export type ScreenName = "notes" | "studio" | "review" | "assistant" | "account";

export interface Shell {
  layout: EditorLayout;
  updateLayout: (patch: EditorLayoutPatch) => void;
  topbarSlot: HTMLElement | null;
  toolbarSlot: HTMLElement | null;
  screenPending: boolean;
  registerHeading: (element: HTMLElement) => () => void;
  cancelOpening: () => void;
}

export const ShellContext = React.createContext<Shell>({
  layout: DEFAULT_EDITOR_LAYOUT,
  updateLayout: () => undefined,
  topbarSlot: null,
  toolbarSlot: null,
  screenPending: false,
  registerHeading: () => () => undefined,
  cancelOpening: () => undefined,
});

export function useShell(): Shell {
  return React.useContext(ShellContext);
}

export function screenFromPath(pathname: string): ScreenName {
  if (pathname === "/estudio" || pathname.startsWith("/estudio/")) return "studio";
  if (pathname === "/revisar") return "review";
  if (pathname === "/configuracoes/ia") return "assistant";
  if (pathname === "/configuracoes/conta") return "account";
  return "notes";
}
