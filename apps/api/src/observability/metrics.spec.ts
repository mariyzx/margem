import { describe, expect, it } from "vitest";
import { SsrfBlockedError } from "../sources/ssrf-guard";
import { ingestFailureReason, margemMetrics } from "./metrics";

describe("ingestFailureReason", () => {
  it.each([
    [new Error("Source has no extractable text"), "empty_content"],
    [new Error('Empty source content for type "text"'), "empty_content"],
    [new Error("Missing storageKey for file source"), "invalid_source"],
    [new Error('Unsupported source type "video"'), "invalid_source"],
    [new Error("PDF parsing timed out"), "pdf_error"],
    [new Error("Request timed out"), "timeout"],
    [new Error("HTTP 404"), "fetch_error"],
    [new SsrfBlockedError("Access to private or loopback IP is blocked"), "link_blocked"],
    [new Error("something unexpected"), "other"],
  ])("classifies %s as %s", (error, reason) => {
    expect(ingestFailureReason(error)).toBe(reason);
  });

  it("never uses the raw message as the reason", () => {
    expect(ingestFailureReason(new Error("note body: segredo"))).toBe("other");
  });
});

describe("margemMetrics", () => {
  it("records without a registered meter provider", () => {
    const instruments = margemMetrics();
    expect(() => instruments.notesCreated.add(1)).not.toThrow();
    expect(margemMetrics()).toBe(instruments);
  });
});
