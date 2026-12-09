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
  it("shows the export section first and the delete section last", async () => {
    vi.mocked(fetchCurrentUser).mockResolvedValue({
      id: "u1",
      email: "ana@exemplo.com",
      name: null,
      avatarUrl: null,
    });

    render(<AccountPage />);

    expect(screen.getByRole("heading", { level: 1, name: messages.account.title })).toBeVisible();
    const exportSection = await screen.findByRole("region", {
      name: messages.account.export.title,
    });
    const deleteSection = screen.getByRole("region", { name: messages.account.delete.title });
    expect(exportSection.compareDocumentPosition(deleteSection)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("sends a visitor without a session to the sign-in page", async () => {
    vi.mocked(fetchCurrentUser).mockResolvedValue(null);

    render(<AccountPage />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/entrar"));
    expect(
      screen.queryByRole("region", { name: messages.account.export.title }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: messages.account.delete.title }),
    ).not.toBeInTheDocument();
  });

  it("still offers the export when the account could not be loaded", async () => {
    vi.mocked(fetchCurrentUser).mockRejectedValue(new Error("offline"));

    render(<AccountPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent(messages.account.loadError);
    expect(screen.getByRole("region", { name: messages.account.export.title })).toBeVisible();
    expect(
      screen.queryByRole("region", { name: messages.account.delete.title }),
    ).not.toBeInTheDocument();
  });
});
