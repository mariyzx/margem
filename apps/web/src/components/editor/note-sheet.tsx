import { cn } from "@margem/config/cn";
import * as React from "react";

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
        "mx-auto w-full rounded-sm border-t-4 bg-paper shadow-sheet transition-[max-width] duration-base ease-margem-in-out motion-reduce:transition-none",
        mode === "study" ? "border-t-marker" : "border-t-bic",
        sheetWidth,
      )}
    >
      {banner}
      <div className="lg:flex">
        <div className="min-w-0 flex-1 px-5 py-8 md:px-8 lg:px-14 lg:py-11">
          <div className={cn("mx-auto w-full", wide ? "max-w-note-wide" : "max-w-note")}>
            {children}
          </div>
        </div>
        <div
          id={NOTE_MARGIN_ID}
          hidden={!marginOpen}
          className="border-t border-margin-rule bg-margin lg:w-margin-column lg:shrink-0 lg:border-t-0 lg:border-l"
        >
          {margin}
        </div>
      </div>
    </article>
  );
}
