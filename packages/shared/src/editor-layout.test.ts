import { describe, expect, it } from "vitest";
import { DEFAULT_EDITOR_LAYOUT, editorLayoutSchema } from "./editor-layout";

describe("editorLayoutSchema", () => {
  it("accepts the current version", () => {
    expect(editorLayoutSchema.parse(DEFAULT_EDITOR_LAYOUT)).toEqual(DEFAULT_EDITOR_LAYOUT);
  });

  it("rejects other versions, extra fields and invalid values", () => {
    expect(editorLayoutSchema.safeParse({ ...DEFAULT_EDITOR_LAYOUT, version: 2 }).success).toBe(
      false,
    );
    expect(editorLayoutSchema.safeParse({ ...DEFAULT_EDITOR_LAYOUT, noteId: "n" }).success).toBe(
      false,
    );
    expect(editorLayoutSchema.safeParse({ ...DEFAULT_EDITOR_LAYOUT, wide: "yes" }).success).toBe(
      false,
    );
  });
});
