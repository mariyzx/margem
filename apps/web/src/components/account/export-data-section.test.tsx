import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
  downloadDataExport: vi.fn(),
}));

import { ApiError, downloadDataExport } from "../../lib/api";
import { messages } from "../../messages/pt-br";
import { ExportDataSection } from "./export-data-section";

const createObjectURL = vi.fn(() => "blob:margem-export");
const revokeObjectURL = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(URL, { createObjectURL, revokeObjectURL });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ExportDataSection", () => {
  it("explains what goes in the file under a labelled section", () => {
    render(<ExportDataSection />);
    expect(screen.getByRole("region", { name: messages.account.export.title })).toBeInTheDocument();
    expect(screen.getByText(messages.account.export.description)).toBeInTheDocument();
  });

  it("downloads the file with the name the server chose", async () => {
    const blob = new Blob(["{}"], { type: "application/json" });
    vi.mocked(downloadDataExport).mockResolvedValue({
      blob,
      fileName: "margem-export-2026-12-09.json",
    });
    const clicks: Array<{ href: string; download: string }> = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicks.push({ href: this.href, download: this.download });
    });

    render(<ExportDataSection />);
    fireEvent.click(screen.getByRole("button", { name: messages.account.export.button }));

    expect(await screen.findByRole("status")).toHaveTextContent(messages.account.export.done);
    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(clicks).toEqual([
      { href: "blob:margem-export", download: "margem-export-2026-12-09.json" },
    ]);
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:margem-export"));
  });

  it("disables the button while the file is being prepared", async () => {
    vi.mocked(downloadDataExport).mockReturnValue(new Promise(() => undefined));

    render(<ExportDataSection />);
    fireEvent.click(screen.getByRole("button", { name: messages.account.export.button }));

    const busy = await screen.findByRole("button", { name: messages.account.export.preparing });
    expect(busy).toBeDisabled();
  });

  it("tells the person to wait when the limit was reached", async () => {
    vi.mocked(downloadDataExport).mockRejectedValue(new ApiError("Export failed", 429));

    render(<ExportDataSection />);
    fireEvent.click(screen.getByRole("button", { name: messages.account.export.button }));

    expect(await screen.findByRole("alert")).toHaveTextContent(messages.account.export.tooMany);
  });

  it("shows a generic error otherwise and lets the person try again", async () => {
    vi.mocked(downloadDataExport).mockRejectedValue(new Error("offline"));

    render(<ExportDataSection />);
    fireEvent.click(screen.getByRole("button", { name: messages.account.export.button }));

    expect(await screen.findByRole("alert")).toHaveTextContent(messages.account.export.error);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: messages.account.export.button })).toBeEnabled(),
    );
  });
});
