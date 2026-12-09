import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push: vi.fn() }) }));
vi.mock("../../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../lib/api")>()),
  fetchCurrentUser: vi.fn(),
}));

import { fetchCurrentUser } from "../../../../lib/api";
import { messages } from "../../../../messages/pt-br";
import AccountSettingsPage from "./page";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Account settings page", () => {
  it("shows the delete account section for the signed-in person", async () => {
    vi.mocked(fetchCurrentUser).mockResolvedValue({
      id: "u1",
      email: "ana@exemplo.com",
      name: null,
      avatarUrl: null,
    });

    render(<AccountSettingsPage />);

    expect(screen.getByRole("heading", { level: 1, name: messages.account.title })).toBeVisible();
    expect(
      await screen.findByRole("region", { name: messages.account.delete.title }),
    ).toBeVisible();
  });

  it("sends a signed-out visitor to the sign-in page", async () => {
    vi.mocked(fetchCurrentUser).mockResolvedValue(null);

    render(<AccountSettingsPage />);

    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/entrar"));
  });

  it("says when the account could not be loaded", async () => {
    vi.mocked(fetchCurrentUser).mockRejectedValue(new Error("offline"));

    render(<AccountSettingsPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent(messages.account.loadError);
  });
});
