import { act, fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { APP_SHELL_ID, MaterialPanel } from "./material-panel";

let mobile = false;
let listeners = new Set<() => void>();

function setMobile(next: boolean) {
  mobile = next;
  act(() => {
    listeners.forEach((listener) => listener());
  });
}

function Draft({ onOpenMaterial }: { onOpenMaterial: () => void }) {
  const [value, setValue] = React.useState("");
  return (
    <>
      <input
        aria-label="Rascunho"
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <button type="button" onClick={onOpenMaterial}>
        Abrir o material
      </button>
    </>
  );
}

function Example({
  open,
  onClose,
  onOpenMaterial,
}: {
  open: boolean;
  onClose: () => void;
  onOpenMaterial: () => void;
}) {
  return (
    <>
      <div id={APP_SHELL_ID}>Nota</div>
      <MaterialPanel open={open} onClose={onClose}>
        <Draft onOpenMaterial={onOpenMaterial} />
      </MaterialPanel>
    </>
  );
}

beforeEach(() => {
  mobile = false;
  listeners = new Set();
  vi.stubGlobal("matchMedia", () => ({
    get matches() {
      return mobile;
    },
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }));
});

describe("MaterialPanel", () => {
  it("keeps its content and never opens the source when toggled", () => {
    const onOpenMaterial = vi.fn();
    const props = { onClose: vi.fn(), onOpenMaterial };
    const view = render(<Example open {...props} />);
    fireEvent.change(screen.getByLabelText("Rascunho"), { target: { value: "Minha aula" } });
    view.rerender(<Example open={false} {...props} />);
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    view.rerender(<Example open {...props} />);
    expect(screen.getByLabelText("Rascunho")).toHaveValue("Minha aula");
    expect(onOpenMaterial).not.toHaveBeenCalled();
  });

  it("is non-modal on desktop and closes with Escape", () => {
    const onClose = vi.fn();
    render(<Example open onClose={onClose} onOpenMaterial={vi.fn()} />);
    const panel = screen.getByRole("complementary", { name: "Material de apoio" });
    expect(panel).not.toHaveAttribute("aria-modal");
    expect(document.getElementById(APP_SHELL_ID)).not.toHaveAttribute("inert");
    expect(screen.getByRole("button", { name: "Fechar material" })).toHaveFocus();
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("does not close when an inner element already handled Escape", () => {
    const onClose = vi.fn();
    render(<Example open onClose={onClose} onOpenMaterial={vi.fn()} />);
    const input = screen.getByLabelText("Rascunho");
    input.addEventListener("keydown", (event) => event.preventDefault());
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("is modal on mobile and releases the page when closed", () => {
    mobile = true;
    const props = { onClose: vi.fn(), onOpenMaterial: vi.fn() };
    const view = render(<Example open {...props} />);
    expect(screen.getByRole("dialog", { name: "Material de apoio" })).toHaveAttribute(
      "aria-modal",
      "true",
    );
    expect(document.getElementById(APP_SHELL_ID)).toHaveAttribute("inert");
    view.rerender(<Example open={false} {...props} />);
    expect(document.getElementById(APP_SHELL_ID)).not.toHaveAttribute("inert");
  });

  it("releases the page when unmounted while modal", () => {
    mobile = true;
    const view = render(<Example open onClose={vi.fn()} onOpenMaterial={vi.fn()} />);
    const shell = document.getElementById(APP_SHELL_ID);
    expect(shell).toHaveAttribute("inert");
    view.unmount();
    expect(shell).not.toHaveAttribute("inert");
  });

  it("keeps the draft when the open panel crosses between desktop and mobile", () => {
    render(<Example open onClose={vi.fn()} onOpenMaterial={vi.fn()} />);
    const input = screen.getByLabelText("Rascunho");
    fireEvent.change(input, { target: { value: "Minha aula" } });
    setMobile(true);
    expect(screen.getByRole("dialog", { name: "Material de apoio" })).toBeInTheDocument();
    expect(screen.getByLabelText("Rascunho")).toBe(input);
    expect(input).toHaveValue("Minha aula");
    expect(document.getElementById(APP_SHELL_ID)).toHaveAttribute("inert");
    setMobile(false);
    expect(screen.getByRole("complementary", { name: "Material de apoio" })).toBeInTheDocument();
    expect(screen.getByLabelText("Rascunho")).toBe(input);
    expect(input).toHaveValue("Minha aula");
    expect(document.getElementById(APP_SHELL_ID)).not.toHaveAttribute("inert");
  });

  it("moves focus to the close button when it becomes modal with focus outside", () => {
    const view = render(
      <>
        <button type="button" data-testid="outside">
          Fora
        </button>
        <Example open onClose={vi.fn()} onOpenMaterial={vi.fn()} />
      </>,
    );
    const shell = document.getElementById(APP_SHELL_ID) as HTMLElement;
    shell.tabIndex = 0;
    shell.focus();
    expect(shell).toHaveFocus();
    setMobile(true);
    expect(screen.getByRole("button", { name: "Fechar material" })).toHaveFocus();
    view.unmount();
  });

  it("keeps focus and value in the draft across desktop, mobile and back", () => {
    render(<Example open onClose={vi.fn()} onOpenMaterial={vi.fn()} />);
    const input = screen.getByLabelText("Rascunho");
    fireEvent.change(input, { target: { value: "Minha aula" } });
    input.focus();
    setMobile(true);
    expect(input).toHaveFocus();
    setMobile(false);
    expect(input).toHaveFocus();
    expect(input).toHaveValue("Minha aula");
  });

  it("closes with Escape exactly once on mobile with focus inside", () => {
    mobile = true;
    const onClose = vi.fn();
    render(<Example open onClose={onClose} onOpenMaterial={vi.fn()} />);
    fireEvent.keyDown(screen.getByLabelText("Rascunho"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("closes with Escape on mobile when focus is on body", () => {
    mobile = true;
    const onClose = vi.fn();
    render(<Example open onClose={onClose} onOpenMaterial={vi.fn()} />);
    (document.activeElement as HTMLElement).blur();
    expect(document.body).toHaveFocus();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("does not close on mobile when an inner element already handled Escape", () => {
    mobile = true;
    const onClose = vi.fn();
    render(<Example open onClose={onClose} onOpenMaterial={vi.fn()} />);
    const input = screen.getByLabelText("Rascunho");
    input.addEventListener("keydown", (event) => event.preventDefault());
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });
});
