"use client";

import { cn } from "@margem/config/cn";
import { AnimatePresence } from "motion/react";
import * as React from "react";
import { useHasChanged } from "../../lib/use-has-changed";
import { Reveal } from "../reveal";

export const NOTE_MARGIN_ID = "note-margin";

interface NoteSheetProps {
  mode: "write" | "study";
  marginOpen: boolean;
  wide: boolean;
  banner?: React.ReactNode;
  margin: React.ReactNode;
  children: React.ReactNode;
}

export function NoteSheet({ mode, marginOpen, wide, banner, margin, children }: NoteSheetProps) {
  const marginToggled = useHasChanged(marginOpen);
  const sheetWidth = marginOpen
    ? wide
      ? "max-w-sheet-wide"
      : "max-w-sheet"
    : wide
      ? "max-w-sheet-focus-wide"
      : "max-w-sheet-focus";

  return (
    <article
      className={cn(
        "mx-auto w-full rounded-sm border-t-4 bg-paper shadow-sheet transition-[max-width,border-color] duration-slow ease-margem-out",
        mode === "study" ? "border-t-marker" : "border-t-bic",
        sheetWidth,
      )}
    >
      <AnimatePresence initial={false}>
        {banner ? <Reveal key="banner">{banner}</Reveal> : null}
      </AnimatePresence>
      <div className="lg:flex">
        <div className="min-w-0 flex-1 px-5 py-8 md:px-8 lg:px-14 lg:py-11">
          <div
            className={cn(
              "mx-auto w-full transition-[max-width] duration-slow ease-margem-out",
              wide ? "max-w-note-wide" : "max-w-note",
            )}
          >
            {children}
          </div>
        </div>
        <div
          id={NOTE_MARGIN_ID}
          hidden={!marginOpen}
          inert={!marginOpen}
          className={cn(
            "duration-slow ease-margem-out lg:shrink-0 lg:overflow-hidden",
            marginOpen
              ? "opacity-100 transition-[width,opacity] lg:w-margin-column"
              : "opacity-0 transition-[width,opacity,display] transition-discrete lg:w-0",
            marginToggled && "starting:opacity-0 lg:starting:w-0",
          )}
        >
          <div className="h-full border-t border-margin-rule bg-margin lg:w-margin-column lg:border-t-0 lg:border-l">
            {margin}
          </div>
        </div>
      </div>
    </article>
  );
}
