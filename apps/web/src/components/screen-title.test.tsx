import { DEFAULT_EDITOR_LAYOUT } from "@margem/shared";
import { render, screen, within } from "@testing-library/react";
import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ScreenHeading, ScreenMain, ScreenTitle } from "./screen-title";
import { ShellContext, screenFromPath, type Shell } from "./shell-context";

function shellWith(patch: Partial<Shell>): Shell {
  return {
    layout: DEFAULT_EDITOR_LAYOUT,
    updateLayout: vi.fn(),
    topbarSlot: null,
    toolbarSlot: null,
    screenPending: false,
    registerHeading: () => () => undefined,
    cancelOpening: () => undefined,
    ...patch,
  };
}

function TopbarHarness({ children }: { children: React.ReactNode }) {
  const [topbarSlot, setTopbarSlot] = React.useState<HTMLElement | null>(null);
  return (
    <ShellContext.Provider value={shellWith({ topbarSlot })}>
      <header ref={setTopbarSlot} />
      <section aria-label="Conteúdo">{children}</section>
    </ShellContext.Provider>
  );
}

beforeEach(() => {
  document.title = "Margem";
});

describe("ScreenTitle", () => {
  it("shows its content in the top bar, not where it is rendered", () => {
    render(
      <TopbarHarness>
        <ScreenTitle>Revisão do dia</ScreenTitle>
      </TopbarHarness>,
    );
    expect(within(screen.getByRole("banner")).getByText("Revisão do dia")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Conteúdo" })).toBeEmptyDOMElement();
  });

  it("sets the window title and restores it when it unmounts", () => {
    const view = render(<ScreenTitle windowName="Revisão do dia">Revisão</ScreenTitle>);
    expect(document.title).toBe("Revisão do dia — Margem");
    view.rerender(<ScreenTitle windowName="Assistente de IA">Assistente</ScreenTitle>);
    expect(document.title).toBe("Assistente de IA — Margem");
    view.unmount();
    expect(document.title).toBe("Margem");
  });

  it("leaves the window title alone without a window name", () => {
    document.title = "Banco de dados — Margem";
    const view = render(<ScreenTitle>System Design</ScreenTitle>);
    expect(document.title).toBe("Banco de dados — Margem");
    view.unmount();
    expect(document.title).toBe("Banco de dados — Margem");
  });
});

describe("ScreenHeading", () => {
  it("is an h1 that only code can focus", () => {
    render(
      <ScreenHeading className="text-2xl" tabIndex={0}>
        Revisão do dia
      </ScreenHeading>,
    );
    const heading = screen.getByRole("heading", { level: 1, name: "Revisão do dia" });
    expect(heading).toHaveAttribute("tabindex", "-1");
    expect(heading).toHaveClass("text-2xl");
    heading.focus();
    expect(heading).toHaveFocus();
  });

  it("registers when it mounts and unregisters when it unmounts", () => {
    const unregister = vi.fn();
    const registerHeading = vi.fn((_element: HTMLElement) => unregister);
    const shell = shellWith({ registerHeading });
    const content = (title: string) => (
      <ShellContext.Provider value={shell}>
        <ScreenHeading>{title}</ScreenHeading>
      </ShellContext.Provider>
    );
    const view = render(content("Revisão do dia"));
    const heading = screen.getByRole("heading", { level: 1 });
    expect(registerHeading.mock.calls).toEqual([[heading]]);

    view.rerender(content("Revisão"));
    expect(registerHeading).toHaveBeenCalledOnce();
    expect(unregister).not.toHaveBeenCalled();

    view.unmount();
    expect(registerHeading).toHaveBeenCalledOnce();
    expect(unregister).toHaveBeenCalledOnce();
  });
});

describe("ScreenMain", () => {
  it("creates one main and scrolls to the top only when it mounts", () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    const view = render(<ScreenMain className="px-6">Primeiro</ScreenMain>);
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getByRole("main")).toHaveClass("screen-enter", "px-6");
    expect(screen.getByRole("main")).not.toHaveClass("px-4");
    expect(scrollTo.mock.calls).toEqual([[0, 0]]);

    view.rerender(<ScreenMain className="px-6">Segundo</ScreenMain>);
    expect(screen.getByRole("main")).toHaveTextContent("Segundo");
    expect(scrollTo).toHaveBeenCalledOnce();
  });

  it("gives way to another screen when scrollTo returns a Promise", () => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => Promise.resolve());
    const view = render(<ScreenMain key="review">Revisão do dia</ScreenMain>);
    view.rerender(<ScreenMain key="assistant">Assistente de IA</ScreenMain>);
    expect(screen.getByRole("main")).toHaveTextContent("Assistente de IA");
    view.unmount();
    expect(screen.queryByRole("main")).not.toBeInTheDocument();
  });
});

describe("screenFromPath", () => {
  it.each([
    ["/", "notes"],
    ["/estudio", "studio"],
    ["/estudio/nb", "studio"],
    ["/estudiox", "notes"],
    ["/revisar", "review"],
    ["/configuracoes/ia", "assistant"],
    ["/configuracoes/conta", "account"],
  ])("maps %s to %s", (pathname, name) => {
    expect(screenFromPath(pathname)).toBe(name);
  });
});
