import { describe, expect, it } from "vitest";
import { addressHref, noteHref, notebookHref, readNoteAddress } from "./note-address";

describe("note address", () => {
  it.each([
    ["", { kind: "last" }],
    ["note=n1", { kind: "note", noteId: "n1" }],
    ["notebook=nb1", { kind: "notebook", notebookId: "nb1" }],
    ["note=n1&notebook=nb1", { kind: "note", noteId: "n1" }],
    ["note=&notebook=nb1", { kind: "notebook", notebookId: "nb1" }],
  ])("reads %j", (search, expected) => {
    expect(readNoteAddress(new URLSearchParams(search))).toEqual(expected);
  });

  it("uses the hash, never the query", () => {
    expect(noteHref("n1")).toBe("/#note=n1");
    expect(notebookHref("nb1")).toBe("/#notebook=nb1");
  });

  it("round-trips special characters", () => {
    for (const href of [noteHref("a/b&c+d#e"), notebookHref("á ?"), "/"]) {
      const { hash } = new URL(href, "http://localhost");
      const address = readNoteAddress(new URLSearchParams(hash.slice(1)));
      expect(addressHref(address)).toBe(href);
    }
  });
});
