import type { AiSettings } from "@margem/shared";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock("../../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../lib/api")>()),
  fetchAiSettings: vi.fn(),
  fetchCurrentUser: vi.fn(),
}));

import { fetchAiSettings, fetchCurrentUser } from "../../../../lib/api";
import { messages } from "../../../../messages/pt-br";
import AiSettingsPage from "./page";

const settings: AiSettings = {
  enabled: true,
  promptTarget: "claude",
  features: {
    suggestClozesQuestions: true,
    gradeAnswers: true,
    explainAfterError: true,
    askNotebook: true,
  },
  credentials: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchCurrentUser).mockResolvedValue({
    id: "u1",
    email: "a@b.c",
    name: "A",
  } as Awaited<ReturnType<typeof fetchCurrentUser>>);
  vi.mocked(fetchAiSettings).mockResolvedValue(settings);
});

describe("Assistant page controls", () => {
  it("makes each prompt target at least 44 px tall on mobile and keeps its desktop height", async () => {
    render(<AiSettingsPage />);
    await waitFor(() => expect(screen.getAllByRole("radio")).toHaveLength(3));
    const labels = screen.getAllByRole("radio").map((radio) => radio.closest("label"));
    expect(labels.map((label) => label?.textContent)).toEqual(
      Object.values(messages.ai.promptTargets),
    );
    for (const label of labels) {
      expect(label).toHaveClass("min-h-11", "md:min-h-0");
    }
  });

  it("makes the Groq link at least 44 px tall on mobile and keeps its desktop look", async () => {
    render(<AiSettingsPage />);
    const link = await screen.findByRole("link", { name: messages.ai.groqConsoleLink });
    expect(link).toHaveClass("inline-flex", "min-h-11", "items-center", "md:min-h-0");
    expect(link).toHaveAttribute("href", "https://console.groq.com/keys");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });
});
