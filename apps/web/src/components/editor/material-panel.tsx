"use client";

import { FocusScope } from "@margem/ui";
import { X } from "lucide-react";
import * as React from "react";
import { createPortal } from "react-dom";
import { useMediaQuery } from "../../lib/use-media-query";
import { messages } from "../../messages/pt-br";

export const APP_SHELL_ID = "app-shell";
export const MATERIAL_PANEL_ID = "material-panel";

interface MaterialPanelProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

export function MaterialPanel({ open, onClose, children }: MaterialPanelProps) {
  const titleId = React.useId();
  const closeRef = React.useRef<HTMLButtonElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const isMobile = useMediaQuery("(max-width: 767px)");
  const modal = open && isMobile;

  React.useLayoutEffect(() => {
    if (!modal) return;
    const shell = document.getElementById(APP_SHELL_ID);
    shell?.setAttribute("inert", "");
    return () => shell?.removeAttribute("inert");
  }, [modal]);

  React.useEffect(() => {
    if (open) closeRef.current?.focus();
  }, [open]);

  React.useEffect(() => {
    if (!modal) return;
    if (!panelRef.current?.contains(document.activeElement)) closeRef.current?.focus();
  }, [modal]);

  React.useEffect(() => {
    if (!modal) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (panelRef.current?.contains(event.target as Node)) return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [modal, onClose]);

  return createPortal(
    <FocusScope
      asChild
      loop={modal}
      trapped={modal}
      onMountAutoFocus={(event) => event.preventDefault()}
      onUnmountAutoFocus={(event) => event.preventDefault()}
    >
      <div
        ref={panelRef}
        id={MATERIAL_PANEL_ID}
        role={modal ? "dialog" : "complementary"}
        aria-modal={modal || undefined}
        aria-labelledby={titleId}
        hidden={!open}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.defaultPrevented) return;
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }}
        className="fixed inset-0 z-40 flex flex-col gap-4 overflow-y-auto border-line bg-margin p-5 text-ink shadow-pop md:top-(--editor-header-height) md:left-auto md:w-material md:border-l"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-xl font-semibold">
            {messages.layout.materialTitle}
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={messages.layout.closeMaterial}
            className="inline-flex h-11 w-11 items-center justify-center rounded-md transition-colors duration-fast hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic"
          >
            <X className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </FocusScope>,
    document.body,
  );
}
