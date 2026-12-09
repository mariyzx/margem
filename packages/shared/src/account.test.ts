import { describe, expect, it } from "vitest";
import { deleteAccountSchema, EMAIL_MAX_LENGTH, isAccountDeletionConfirmed } from "./index";

describe("deleteAccountSchema", () => {
  it("trims and lowercases the typed confirmation", () => {
    expect(deleteAccountSchema.parse({ confirmation: "  Ana@Exemplo.com " })).toEqual({
      confirmation: "ana@exemplo.com",
    });
  });

  it("rejects a missing, empty or oversized confirmation", () => {
    expect(deleteAccountSchema.safeParse({}).success).toBe(false);
    expect(deleteAccountSchema.safeParse({ confirmation: "   " }).success).toBe(false);
    expect(
      deleteAccountSchema.safeParse({ confirmation: "a".repeat(EMAIL_MAX_LENGTH + 1) }).success,
    ).toBe(false);
  });
});

describe("isAccountDeletionConfirmed", () => {
  it("accepts the account e-mail regardless of case and surrounding spaces", () => {
    expect(isAccountDeletionConfirmed(" ANA@exemplo.com ", "ana@exemplo.com")).toBe(true);
  });

  it("rejects anything else", () => {
    expect(isAccountDeletionConfirmed("ana@exemplo.co", "ana@exemplo.com")).toBe(false);
    expect(isAccountDeletionConfirmed("apagar", "ana@exemplo.com")).toBe(false);
    expect(isAccountDeletionConfirmed("", "ana@exemplo.com")).toBe(false);
  });
});
