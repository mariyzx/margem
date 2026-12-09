import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push: vi.fn() }) }));
vi.mock("../../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../lib/api")>()),
  fetchCurrentUser: vi.fn(),
}));

import { fetchCurrentUser } from "../../../../lib/api";
import { messages } from "../../../../messages/pt-br";
import AccountPage from "./page";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Account page", () => {
  it("shows the account title and the export section", async () => {
    vi.mocked(fetchCurrentUser).mockResolvedValue({
      id: "u1",
      email: "a@b.c",
      name: "A",
    } as Awaited<ReturnType<typeof fetchCurrentUser>>);

    render(<AccountPage />);

    expect(
      screen.getByRole("heading", { level: 1, name: messages.account.title }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("region", { name: messages.account.export.title }),
    ).toBeInTheDocument();
  });

  it("sends a visitor without a session to the sign-in page", async () => {
    vi.mocked(fetchCurrentUser).mockResolvedValue(null);

    render(<AccountPage />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/entrar"));
    expect(
      screen.queryByRole("region", { name: messages.account.export.title }),
    ).not.toBeInTheDocument();
  });
});
