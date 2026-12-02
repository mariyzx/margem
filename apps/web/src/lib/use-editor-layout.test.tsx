import { act, renderHook } from "@testing-library/react";
import { DEFAULT_EDITOR_LAYOUT } from "@margem/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EDITOR_LAYOUT_KEY, useEditorLayout } from "./use-editor-layout";

describe("useEditorLayout", () => {
  beforeEach(() => window.localStorage.clear());

  it("uses defaults when storage is empty or invalid", () => {
    expect(renderHook(() => useEditorLayout()).result.current.layout).toEqual(
      DEFAULT_EDITOR_LAYOUT,
    );
    window.localStorage.setItem(EDITOR_LAYOUT_KEY, "{invalid");
    expect(renderHook(() => useEditorLayout()).result.current.layout).toEqual(
      DEFAULT_EDITOR_LAYOUT,
    );
  });

  it("changes one preference, saves it and reads it again", () => {
    const { result, unmount } = renderHook(() => useEditorLayout());
    act(() => result.current.updateLayout({ sidebarOpen: false }));
    expect(result.current.layout).toEqual({ ...DEFAULT_EDITOR_LAYOUT, sidebarOpen: false });
    unmount();
    expect(renderHook(() => useEditorLayout()).result.current.layout.sidebarOpen).toBe(false);
  });

  it("keeps working when storage is blocked", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    const { result } = renderHook(() => useEditorLayout());
    act(() => result.current.updateLayout({ wide: true }));
    expect(result.current.layout.wide).toBe(true);
  });
});
