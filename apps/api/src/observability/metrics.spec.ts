import { describe, expect, it } from "vitest";
import { LinkFetchError, SsrfBlockedError } from "../sources/ssrf-guard";
import { ingestFailureReason, isUserCausedIngestFailure, margemMetrics } from "./metrics";

describe("ingestFailureReason", () => {
  it.each([
    [new Error("Source has no extractable text"), "empty_content"],
    [new Error('Empty source content for type "text"'), "empty_content"],
    [new Error("Missing storageKey for file source"), "invalid_source"],
    [new Error('Unsupported source type "video"'), "invalid_source"],
    [new Error("PDF parsing timed out"), "pdf_error"],
    [new LinkFetchError("Request timed out"), "timeout"],
    [new LinkFetchError("HTTP 404"), "fetch_error"],
    [new LinkFetchError("getaddrinfo ENOTFOUND nao-existe.example"), "fetch_error"],
    [new LinkFetchError("connect ECONNREFUSED 203.0.113.7:443"), "fetch_error"],
    [
      Object.assign(new Error("connect ECONNREFUSED 10.0.0.5:9000"), { code: "ECONNREFUSED" }),
      "other",
    ],
    [new SsrfBlockedError("Access to private or loopback IP is blocked"), "link_blocked"],
    [new Error("something unexpected"), "other"],
  ])("classifies %s as %s", (error, reason) => {
    expect(ingestFailureReason(error)).toBe(reason);
  });

  it("never uses the raw message as the reason", () => {
    expect(ingestFailureReason(new Error("note body: segredo"))).toBe("other");
  });
});

describe("isUserCausedIngestFailure", () => {
  it.each(["empty_content", "link_blocked", "fetch_error", "timeout"])(
    "treats %s as caused by the person's content or link",
    (reason) => {
      expect(isUserCausedIngestFailure(reason)).toBe(true);
    },
  );

  it.each(["pdf_error", "invalid_source", "other"])("treats %s as an app failure", (reason) => {
    expect(isUserCausedIngestFailure(reason)).toBe(false);
  });
});

describe("margemMetrics", () => {
  it("records without a registered meter provider", () => {
    const instruments = margemMetrics();
    expect(() => instruments.notesCreated.add(1)).not.toThrow();
    expect(margemMetrics()).toBe(instruments);
  });
});
