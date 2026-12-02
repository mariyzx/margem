"use client";

import { cn } from "@margem/config/cn";
import * as React from "react";
import { createPortal } from "react-dom";
import { windowTitle } from "../lib/window-title";
import { useShell } from "./shell-context";

export function ScreenMain({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  React.useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <main className={cn("screen-enter min-w-0 flex-1 px-4 py-8 md:px-6", className)}>
      {children}
    </main>
  );
}

export function ScreenTitle({
  windowName,
  children,
}: {
  windowName?: string;
  children: React.ReactNode;
}) {
  const { topbarSlot } = useShell();
  React.useEffect(() => {
    if (!windowName) return;
    document.title = windowTitle(windowName);
    return () => {
      document.title = windowTitle(null);
    };
  }, [windowName]);
  return topbarSlot
    ? createPortal(<p className="truncate text-sm font-medium text-ink">{children}</p>, topbarSlot)
    : null;
}

export function ScreenHeading({ className, ...props }: React.ComponentProps<"h1">) {
  const { registerHeading } = useShell();
  const ref = React.useRef<HTMLHeadingElement>(null);
  React.useLayoutEffect(
    () => (ref.current ? registerHeading(ref.current) : undefined),
    [registerHeading],
  );
  return (
    <h1
      {...props}
      ref={ref}
      tabIndex={-1}
      className={cn("font-serif font-semibold text-ink focus:outline-none", className)}
    />
  );
}
