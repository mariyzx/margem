import { z } from "zod";

export const EMAIL_MAX_LENGTH = 254;

export const deleteAccountSchema = z.object({
  confirmation: z.string().trim().toLowerCase().min(1).max(EMAIL_MAX_LENGTH),
});

export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;

export const DELETE_ACCOUNT_MISMATCH = "confirmation_mismatch";

export function isAccountDeletionConfirmed(confirmation: string, accountEmail: string): boolean {
  const typed = confirmation.trim().toLowerCase();
  return typed.length > 0 && typed === accountEmail.trim().toLowerCase();
}
