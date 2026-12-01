"use client";

import * as React from "react";

export function useHeaderHeight(topbar: HTMLElement | null, toolbar: HTMLElement | null): void {
  React.useLayoutEffect(() => {
    if (!topbar || !toolbar) return;
    const root = document.documentElement;
    const desktop = window.matchMedia("(min-width: 768px)");
    const update = () => {
      const topbarHeight = topbar.offsetHeight;
      const toolbarHeight = desktop.matches ? toolbar.offsetHeight : 0;
      root.style.setProperty("--editor-topbar-height", `${topbarHeight}px`);
      root.style.setProperty("--editor-header-height", `${topbarHeight + toolbarHeight}px`);
    };
    const observer = new ResizeObserver(update);
    observer.observe(topbar);
    observer.observe(toolbar);
    desktop.addEventListener("change", update);
    update();
    return () => {
      observer.disconnect();
      desktop.removeEventListener("change", update);
      root.style.removeProperty("--editor-topbar-height");
      root.style.removeProperty("--editor-header-height");
    };
  }, [topbar, toolbar]);
}
