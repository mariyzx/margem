import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
  fetchAuthProviders: vi.fn(),
}));

import { fetchAuthProviders } from "../../lib/api";
import { messages } from "../../messages/pt-br";
import SignInPage from "./page";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("SignInPage", () => {
  it("shows the e-mail form when the magic link is available", async () => {
    vi.mocked(fetchAuthProviders).mockResolvedValue({ magicLink: true });
    render(<SignInPage />);

    expect(await screen.findByLabelText(messages.auth.emailLabel)).toBeInTheDocument();
    expect(screen.getByText(messages.auth.orWithEmail)).toBeInTheDocument();
    expect(screen.getByText(messages.auth.subtitle)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: messages.auth.continueWithGoogle }),
    ).toBeInTheDocument();
  });

  it("offers only Google when the magic link is turned off", async () => {
    vi.mocked(fetchAuthProviders).mockResolvedValue({ magicLink: false });
    render(<SignInPage />);

    await waitFor(() => expect(fetchAuthProviders).toHaveBeenCalled());
    expect(
      screen.getByRole("link", { name: messages.auth.continueWithGoogle }),
    ).toBeInTheDocument();
    expect(screen.getByText(messages.auth.subtitleGoogleOnly)).toBeInTheDocument();
    expect(screen.queryByLabelText(messages.auth.emailLabel)).not.toBeInTheDocument();
    expect(screen.queryByText(messages.auth.orWithEmail)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: messages.auth.submitButton }),
    ).not.toBeInTheDocument();
  });

  it("offers only Google when the providers cannot be loaded", async () => {
    vi.mocked(fetchAuthProviders).mockRejectedValue(new Error("offline"));
    render(<SignInPage />);

    await waitFor(() => expect(fetchAuthProviders).toHaveBeenCalled());
    expect(
      screen.getByRole("link", { name: messages.auth.continueWithGoogle }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(messages.auth.emailLabel)).not.toBeInTheDocument();
  });
});
