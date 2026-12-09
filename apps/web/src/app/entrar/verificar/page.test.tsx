import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams({ token: "t".repeat(43) }),
}));
vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  verifyMagicLink: vi.fn(),
}));

import { ApiError, verifyMagicLink } from "../../../lib/api";
import { messages } from "../../../messages/pt-br";
import VerifyMagicLinkPage from "./page";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("VerifyMagicLinkPage", () => {
  it("sends the person home after a valid link", async () => {
    vi.mocked(verifyMagicLink).mockResolvedValue({
      id: "u1",
      email: "a@b.c",
      name: null,
      avatarUrl: null,
    });
    render(<VerifyMagicLinkPage />);

    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
  });

  it("asks for a new link when the link is invalid", async () => {
    vi.mocked(verifyMagicLink).mockRejectedValue(new ApiError("Verify failed", 401));
    render(<VerifyMagicLinkPage />);

    expect(await screen.findByText(messages.auth.invalidLinkTitle)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: messages.auth.requestNewLink })).toHaveAttribute(
      "href",
      "/entrar",
    );
  });

  it("points to Google sign-in when e-mail sign-in is turned off", async () => {
    vi.mocked(verifyMagicLink).mockRejectedValue(new ApiError("Verify failed", 404));
    render(<VerifyMagicLinkPage />);

    expect(await screen.findByText(messages.auth.emailSignInOffTitle)).toBeInTheDocument();
    expect(screen.getByText(messages.auth.emailSignInOffDescription)).toBeInTheDocument();
    expect(screen.queryByText(messages.auth.invalidLinkTitle)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: messages.auth.backToSignIn })).toHaveAttribute(
      "href",
      "/entrar",
    );
  });
});
