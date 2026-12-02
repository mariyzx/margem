"use client";

import { cn } from "@margem/config/cn";
import { X } from "lucide-react";
import * as React from "react";
import { createPortal } from "react-dom";
import { useMediaQuery } from "../../lib/use-media-query";
import { messages } from "../../messages/pt-br";
import { ModalFocusScope } from "../modal-focus-scope";
import { useShell } from "../shell-context";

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
  const keyDownRef = React.useRef<React.KeyboardEventHandler<HTMLElement>>(null);
  const wasOpenRef = React.useRef(false);
  const isMobile = useMediaQuery("(max-width: 767px)");
  const { screenPending } = useShell();
  const modal = open && isMobile && !screenPending;

  React.useLayoutEffect(() => {
    if (!modal) return;
    const shell = document.getElementById(APP_SHELL_ID);
    shell?.setAttribute("inert", "");
    return () => shell?.removeAttribute("inert");
  }, [modal]);

  React.useEffect(() => {
    if (wasOpenRef.current === open) return;
    wasOpenRef.current = open;
    if (open && !modal) closeRef.current?.focus({ preventScroll: true });
  }, [open, modal]);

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
    <>
      <div
        ref={panelRef}
        tabIndex={-1}
        id={MATERIAL_PANEL_ID}
        role={modal ? "dialog" : "complementary"}
        aria-modal={modal || undefined}
        aria-labelledby={titleId}
        hidden={!open || screenPending}
        inert={!open || screenPending}
        onKeyDown={(event) => {
          keyDownRef.current?.(event);
          if (event.key !== "Escape" || event.defaultPrevented) return;
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }}
        className={cn(
          "fixed inset-0 z-40 flex flex-col gap-4 overflow-y-auto border-line bg-margin p-5 text-ink shadow-pop duration-slow ease-margem-out md:top-(--editor-header-height) md:left-auto md:w-material md:border-l starting:translate-x-full",
          open
            ? "translate-x-0 transition-[translate]"
            : "translate-x-full transition-[translate,display] transition-discrete",
        )}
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
      {modal ? (
        <ModalFocusScope targetRef={panelRef} keyDownRef={keyDownRef} initialFocusRef={closeRef} />
      ) : null}
    </>,
    document.body,
  );
}
