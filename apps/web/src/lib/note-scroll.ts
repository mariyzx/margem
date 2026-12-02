"use client";

import * as React from "react";

export interface NoteScroll {
  save(noteId: string, top: number): void;
  read(noteId: string): number;
  forget(noteId: string): void;
}

const EDITABLE = 'input, textarea, [contenteditable="true"]';

function isTypingInMain(event: KeyboardEvent): boolean {
  const target = event.target;
  return target instanceof Element && !!target.closest("main") && !!target.closest(EDITABLE);
}

export function createNoteScroll(): NoteScroll {
  const tops = new Map<string, number>();
  return {
    save: (noteId, top) => void tops.set(noteId, top),
    read: (noteId) => tops.get(noteId) ?? 0,
    forget: (noteId) => void tops.delete(noteId),
  };
}

export function useNoteScroll(
  noteId: string | undefined,
  ready: boolean,
  memory: NoteScroll,
  covered = false,
): void {
  const settledRef = React.useRef(false);
  const coveredRef = React.useRef(covered);
  const visibleTopRef = React.useRef(0);
  const resumeRef = React.useRef<number | null>(null);

  React.useLayoutEffect(() => {
    if (!noteId) return;
    settledRef.current = false;
    resumeRef.current = null;
    visibleTopRef.current = 0;
    window.scrollTo(0, 0);
    const onScroll = () => {
      if (coveredRef.current) return;
      if (window.scrollY !== 0) {
        settledRef.current = true;
        resumeRef.current = null;
      }
      if (settledRef.current) visibleTopRef.current = window.scrollY;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (coveredRef.current || !isTypingInMain(event)) return;
      settledRef.current = true;
      resumeRef.current = null;
      visibleTopRef.current = window.scrollY;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("keydown", onKeyDown, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", onKeyDown);
      if (!settledRef.current) {
        if (resumeRef.current !== null) memory.save(noteId, resumeRef.current);
        return;
      }
      memory.save(noteId, coveredRef.current ? visibleTopRef.current : window.scrollY);
    };
  }, [memory, noteId]);

  React.useLayoutEffect(() => {
    coveredRef.current = covered;
    if (covered || !settledRef.current) return;
    resumeRef.current = visibleTopRef.current;
    settledRef.current = false;
  }, [covered]);

  React.useEffect(() => {
    if (!noteId || !ready || covered) return;
    let active = true;
    void Promise.resolve(document.fonts?.ready).then(() => {
      if (!active) return;
      requestAnimationFrame(() => {
        if (!active || settledRef.current) return;
        settledRef.current = true;
        window.scrollTo(0, resumeRef.current ?? memory.read(noteId));
        resumeRef.current = null;
        visibleTopRef.current = window.scrollY;
      });
    });
    return () => {
      active = false;
    };
  }, [memory, noteId, ready, covered]);
}
