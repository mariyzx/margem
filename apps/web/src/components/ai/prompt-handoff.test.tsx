import type { AiSettings } from "@margem/shared";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

interface LinkStubProps extends Omit<React.ComponentProps<"a">, "href"> {
  href: string;
  scroll?: boolean;
  onNavigate?: () => void;
}

vi.mock("next/link", () => ({
  default: ({ href, scroll, onNavigate, onClick, ...rest }: LinkStubProps) => (
    <a
      {...rest}
      href={href}
      data-scroll={String(scroll)}
      onClick={(event) => {
        onClick?.(event);
        event.preventDefault();
        if (!event.ctrlKey && !event.metaKey) onNavigate?.();
      }}
    />
  ),
}));
vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
  fetchAiSettings: vi.fn(),
}));

import { fetchAiSettings } from "../../lib/api";
import { messages } from "../../messages/pt-br";
import { ShellContext, useShell } from "../shell-context";
import { PromptHandoff } from "./prompt-handoff";

const cancelOpening = vi.fn();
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

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <ShellContext.Provider value={{ ...useShell(), cancelOpening }}>
      {children}
    </ShellContext.Provider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("PromptHandoff settings links", () => {
  it.each([
    [messages.handoff.connectAccount, settings],
    [messages.handoff.changeTarget, { ...settings, enabled: false }],
  ])("%s counts as a new choice, except in a new tab", async (name, loaded) => {
    vi.mocked(fetchAiSettings).mockResolvedValue(loaded);
    render(<PromptHandoff prompt="Pergunta" />, { wrapper: Shell });
    const link = await screen.findByRole("link", { name });
    expect(link).toHaveAttribute("href", "/configuracoes/ia");
    expect.soft(link).toHaveAttribute("data-scroll", "false");
    fireEvent.click(link, { ctrlKey: true });
    fireEvent.click(link, { metaKey: true });
    expect(cancelOpening).not.toHaveBeenCalled();
    fireEvent.click(link);
    expect(cancelOpening).toHaveBeenCalledOnce();
  });

  it("works without the shared layout", async () => {
    vi.mocked(fetchAiSettings).mockResolvedValue(settings);
    render(<PromptHandoff prompt="Pergunta" />);
    const link = await screen.findByRole("link", { name: messages.handoff.connectAccount });
    fireEvent.click(link);
    expect(link).toBeInTheDocument();
  });
});

describe("PromptHandoff copy and open", () => {
  it("opens the target once for two clicks while the copy is pending", async () => {
    vi.mocked(fetchAiSettings).mockResolvedValue(settings);
    let finishCopy: () => void = () => undefined;
    const writeText = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishCopy = resolve;
        }),
    );
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    render(<PromptHandoff prompt="Pergunta" />, { wrapper: Shell });
    const button = await screen.findByRole("button", { name: /Copiar pedido e abrir/ });

    fireEvent.click(button);
    fireEvent.click(button);

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(button).toHaveAttribute("aria-busy", "true");

    await act(async () => finishCopy());

    expect(open).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /Copiar pedido e abrir/ })).not.toHaveAttribute(
      "aria-busy",
    );
    vi.unstubAllGlobals();
  });
});
