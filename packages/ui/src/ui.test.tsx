import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { Button } from "./button";
import { Field } from "./field";
import { Skeleton } from "./skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs";
import { Toast, ToastDescription, ToastProvider, ToastTitle, ToastViewport } from "./toast";

describe("@margem/ui", () => {
  afterEach(cleanup);

  it("renders Button and marks aria-busy when loading", () => {
    render(<Button loading>Entrar</Button>);
    const button = screen.getByRole("button", { name: "Entrar" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
  });

  it("hands Button and Field refs to the underlying elements so callers can move focus", () => {
    const buttonRef = React.createRef<HTMLButtonElement>();
    const inputRef = React.createRef<HTMLInputElement>();
    render(
      <>
        <Button ref={buttonRef}>Apagar</Button>
        <Field ref={inputRef} label="E-mail" />
      </>,
    );
    expect(buttonRef.current).toBe(screen.getByRole("button", { name: "Apagar" }));
    expect(inputRef.current).toBe(screen.getByLabelText("E-mail"));
  });

  it("renders Button with asChild without Slot multiple-children error", () => {
    render(
      <Button asChild>
        <a href="/entrar">Pedir novo link</a>
      </Button>,
    );
    const link = screen.getByRole("link", { name: "Pedir novo link" });
    expect(link).toHaveAttribute("href", "/entrar");
  });

  it("associates Field label with input and exposes error via aria-invalid", () => {
    render(<Field label="E-mail" error="Informe um e-mail válido" />);
    const input = screen.getByLabelText("E-mail");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("Informe um e-mail válido");
  });

  it("renders Skeleton as decorative", () => {
    const { container } = render(<Skeleton className="h-4 w-24" />);
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
  });

  it("renders Toast inside ToastProvider", () => {
    render(
      <ToastProvider>
        <Toast open>
          <div>
            <ToastTitle>Link enviado</ToastTitle>
            <ToastDescription>Confira sua caixa de entrada.</ToastDescription>
          </div>
        </Toast>
        <ToastViewport />
      </ToastProvider>,
    );
    expect(screen.getByText("Link enviado")).toBeInTheDocument();
  });

  it.each(["sm", "md", "lg"] as const)(
    "gives Button size %s a 44px minimum on mobile that resets from 768px",
    (size) => {
      render(<Button size={size}>Salvar</Button>);
      const button = screen.getByRole("button", { name: "Salvar" });
      expect(button).toHaveClass("min-h-11", "md:min-h-0");
    },
  );

  it("lets a caller override the mobile minimum height of Button", () => {
    render(<Button className="min-h-14">Salvar</Button>);
    const button = screen.getByRole("button", { name: "Salvar" });
    expect(button).toHaveClass("min-h-14", "md:min-h-0");
    expect(button).not.toHaveClass("min-h-11");
  });

  it("gives the Field input a 44px minimum on mobile that resets from 768px", () => {
    render(<Field label="Pergunta" />);
    expect(screen.getByLabelText("Pergunta")).toHaveClass("min-h-11", "md:min-h-0");
  });

  it("renders Tabs with tab roles and moves between them with the keyboard", async () => {
    render(
      <Tabs defaultValue="a" activationMode="automatic">
        <TabsList aria-label="Modos">
          <TabsTrigger value="a">Um</TabsTrigger>
          <TabsTrigger value="b">Dois</TabsTrigger>
        </TabsList>
        <TabsContent value="a">Painel um</TabsContent>
        <TabsContent value="b">Painel dois</TabsContent>
      </Tabs>,
    );
    const first = screen.getByRole("tab", { name: "Um" });
    expect(first).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Painel um");
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    await waitFor(() => expect(screen.getByRole("tab", { name: "Dois" })).toHaveFocus());
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Painel dois");
  });
});
