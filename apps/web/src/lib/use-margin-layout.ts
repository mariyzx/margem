"use client";

import * as React from "react";
import type { NoteEditorApi } from "../components/editor/note-editor";
import { layoutMarginCards, sameMarginLayout, type MarginLayout } from "./margin-layout";

const CARD_GAP = 12;

export interface MarginItem {
  id: string;
  anchor: { blockId: string; quote: string } | null;
}

interface MarginLayoutOptions {
  items: MarginItem[];
  editorApi: NoteEditorApi | null;
  enabled: boolean;
  frozen?: boolean;
}

function getEditorElement(editorApi: NoteEditorApi): HTMLElement | null {
  try {
    return editorApi.editor.view.dom;
  } catch {
    return null;
  }
}

function readLayout(
  container: HTMLElement | null,
  general: HTMLElement | null,
  nodes: Map<string, HTMLElement>,
  items: MarginItem[],
  editorApi: NoteEditorApi,
): MarginLayout | null {
  if (!container || !general || container.getClientRects().length === 0) return null;
  if (!getEditorElement(editorApi)) return null;
  try {
    const containerTop = container.getBoundingClientRect().top;
    const cards = [];
    for (const item of items) {
      const node = nodes.get(item.id);
      if (!node) return null;
      const anchorTop = item.anchor ? editorApi.getAnchorTop(item.anchor) : null;
      cards.push({
        id: item.id,
        desiredTop: anchorTop === null ? null : Math.round(anchorTop - containerTop),
        height: node.offsetHeight,
      });
    }
    return layoutMarginCards(cards, general.offsetTop + general.offsetHeight + CARD_GAP, CARD_GAP);
  } catch {
    return null;
  }
}

export function useMarginLayout({
  items,
  editorApi,
  enabled,
  frozen = false,
}: MarginLayoutOptions) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const generalRef = React.useRef<HTMLDivElement>(null);
  const nodesRef = React.useRef(new Map<string, HTMLElement>());
  const observerRef = React.useRef<ResizeObserver | null>(null);
  const frameRef = React.useRef<number | null>(null);
  const layoutRef = React.useRef<MarginLayout | null>(null);
  const [layout, setLayout] = React.useState<MarginLayout | null>(null);

  const measure = React.useCallback(() => {
    if (frozen) return;
    const next =
      enabled && editorApi
        ? readLayout(containerRef.current, generalRef.current, nodesRef.current, items, editorApi)
        : null;
    if (sameMarginLayout(layoutRef.current, next)) return;
    layoutRef.current = next;
    setLayout(next);
  }, [editorApi, enabled, frozen, items]);

  const registerCard = React.useCallback((id: string, node: HTMLElement) => {
    nodesRef.current.set(id, node);
    observerRef.current?.observe(node);
    return () => {
      nodesRef.current.delete(id);
      observerRef.current?.unobserve(node);
    };
  }, []);

  React.useLayoutEffect(() => {
    measure();
    if (!enabled || !editorApi) return;

    const schedule = () => {
      if (frameRef.current !== null) return;
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        measure();
      });
    };
    const editorElement = getEditorElement(editorApi);
    const observer = new ResizeObserver(schedule);
    observerRef.current = observer;
    for (const node of [
      containerRef.current,
      generalRef.current,
      editorElement,
      ...nodesRef.current.values(),
    ]) {
      if (node) observer.observe(node);
    }
    editorApi.editor.on("update", schedule);
    editorElement?.addEventListener("load", schedule, true);
    document.fonts?.addEventListener("loadingdone", schedule);

    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      observer.disconnect();
      observerRef.current = null;
      editorApi.editor.off("update", schedule);
      editorElement?.removeEventListener("load", schedule, true);
      document.fonts?.removeEventListener("loadingdone", schedule);
    };
  }, [editorApi, enabled, measure]);

  return { containerRef, generalRef, registerCard, layout: enabled || frozen ? layout : null };
}
