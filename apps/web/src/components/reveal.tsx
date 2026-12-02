"use client";

import { MOTION_DURATIONS, MOTION_EASINGS } from "@margem/config/motion";
import { m, useIsPresent, useReducedMotion } from "motion/react";
import * as React from "react";

export function Reveal({ children }: { children: React.ReactNode }) {
  const present = useIsPresent();
  const reduceMotion = useReducedMotion();
  return (
    <m.div
      inert={!present}
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{
        duration: reduceMotion ? 0 : MOTION_DURATIONS.slow,
        ease: [...MOTION_EASINGS.out],
      }}
      className="overflow-clip [overflow-clip-margin:4px]"
    >
      {children}
    </m.div>
  );
}
