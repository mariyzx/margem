import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push: vi.fn() }) }));
vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
  deleteAccount: vi.fn(),
}));

import { ApiError, deleteAccount } from "../../lib/api";
import { messages } from "../../messages/pt-br";
import { DeleteAccountSection } from "./delete-account-section";

const EMAIL = "ana@exemplo.com";
const copy = messages.account.delete;

function openDialog() {
  render(<DeleteAccountSection email={EMAIL} />);
  fireEvent.click(screen.getByRole("button", { name: copy.openButton }));
  return screen.getByRole("alertdialog", { name: copy.dialogTitle });
}

const confirmField = () => screen.getByLabelText(copy.confirmLabel(EMAIL));
const confirmButton = () => screen.getByRole("button", { name: copy.confirmButton });

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = () => undefined;
});

describe("DeleteAccountSection", () => {
  it("opens a modal alert dialog that says the deletion is irreversible and focuses the field", () => {
    const dialog = openDialog();

    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription(copy.dialogDescription);
    expect(confirmField()).toHaveFocus();
  });

  it("only enables the confirmation once the account e-mail is typed", () => {
    openDialog();
    expect(confirmButton()).toBeDisabled();

    fireEvent.change(confirmField(), { target: { value: "apagar" } });
    expect(confirmButton()).toBeDisabled();

    fireEvent.change(confirmField(), { target: { value: " ANA@exemplo.com" } });
    expect(confirmButton()).toBeEnabled();
  });

  it("closes on Escape and gives focus back to the button that opened it", () => {
    const dialog = openDialog();

    fireEvent.keyDown(dialog, { key: "Escape" });

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: copy.openButton })).toHaveFocus();
  });

  it("closes on Cancel without calling the API", () => {
    openDialog();

    fireEvent.click(screen.getByRole("button", { name: copy.cancelButton }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it("deletes the account with the typed e-mail and goes to the sign-in page", async () => {
    vi.mocked(deleteAccount).mockResolvedValue(undefined);
    openDialog();
    fireEvent.change(confirmField(), { target: { value: EMAIL } });

    fireEvent.click(confirmButton());

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/entrar"));
    expect(deleteAccount).toHaveBeenCalledWith(EMAIL);
  });

  it("keeps the dialog open while deleting so Escape cannot interrupt it", async () => {
    let finish: () => void = () => undefined;
    vi.mocked(deleteAccount).mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    const dialog = openDialog();
    fireEvent.change(confirmField(), { target: { value: EMAIL } });
    fireEvent.click(confirmButton());

    expect(await screen.findByRole("button", { name: copy.deletingButton })).toBeDisabled();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    await act(async () => finish());
  });

  it("shows what went wrong and lets the person try again", async () => {
    vi.mocked(deleteAccount)
      .mockRejectedValueOnce(new ApiError("Delete account failed", 400))
      .mockRejectedValueOnce(new Error("offline"));
    openDialog();
    fireEvent.change(confirmField(), { target: { value: EMAIL } });

    fireEvent.click(confirmButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(copy.mismatchError);

    fireEvent.click(confirmButton());
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(copy.error));
    expect(replace).not.toHaveBeenCalled();
  });
});
