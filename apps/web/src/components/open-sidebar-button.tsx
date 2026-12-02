"use client";

import { MOTION_DURATIONS, MOTION_EASINGS } from "@margem/config/motion";
import { PanelLeft } from "lucide-react";
import { m, useIsPresent, useReducedMotion } from "motion/react";
import * as React from "react";
import { messages } from "../messages/pt-br";
import { SIDEBAR_ID } from "./notebook-sidebar";

const CLOSED = { width: 0, paddingLeft: 0, paddingRight: 0, marginRight: -8, opacity: 0 };

interface OpenSidebarButtonProps {
  ref: React.Ref<HTMLButtonElement>;
  onClick: () => void;
}

export function OpenSidebarButton({ ref, onClick }: OpenSidebarButtonProps) {
  const present = useIsPresent();
  const reduceMotion = useReducedMotion();
  return (
    <m.button
      ref={ref}
      type="button"
      inert={!present}
      aria-expanded={false}
      aria-controls={SIDEBAR_ID}
      onClick={onClick}
      initial={CLOSED}
      animate={{ width: "auto", paddingLeft: 12, paddingRight: 12, marginRight: 0, opacity: 1 }}
      exit={CLOSED}
      transition={{
        duration: reduceMotion ? 0 : MOTION_DURATIONS.slow,
        ease: [...MOTION_EASINGS.out],
      }}
      className="hidden min-h-9 items-center gap-2 overflow-hidden rounded-md border border-line text-sm font-medium whitespace-nowrap text-ink transition-colors duration-fast hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic md:inline-flex"
    >
      <PanelLeft className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      <span>{messages.notebooks.sectionTitle}</span>
    </m.button>
  );
}
