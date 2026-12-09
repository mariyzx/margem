import { describe, expect, it } from "vitest";
import { STUDY_ERRORS_MAX_QUESTIONS, enqueueStudyErrorsSchema } from "./index";

describe("enqueueStudyErrorsSchema", () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `q-${i}`);

  it("accepts up to 100 question ids", () => {
    expect(
      enqueueStudyErrorsSchema.safeParse({
        noteId: "n1",
        questionIds: ids(STUDY_ERRORS_MAX_QUESTIONS),
      }).success,
    ).toBe(true);
  });

  it("rejects more than 100 question ids", () => {
    expect(
      enqueueStudyErrorsSchema.safeParse({
        noteId: "n1",
        questionIds: ids(STUDY_ERRORS_MAX_QUESTIONS + 1),
      }).success,
    ).toBe(false);
  });
});
