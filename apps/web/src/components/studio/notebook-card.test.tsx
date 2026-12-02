import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NotebookCard } from "./notebook-card";
import type { NotebookCardModel } from "./notebook-list-rules";

const base: Omit<NotebookCardModel, "state"> = {
  id: "nb1",
  name: "System Design",
  color: "bic",
  href: "/estudio/nb1",
};

describe("NotebookCard", () => {
  it("is one link named after the notebook, with mastery and counts", () => {
    render(
      <NotebookCard
        card={{ ...base, state: { kind: "ready", mastery: 65, sources: 4, practices: 37 } }}
      />,
    );
    const link = screen.getByRole("link", { name: /System Design/ });
    expect(link).toHaveAttribute("href", "/estudio/nb1");
    expect(link).toHaveTextContent("Você domina");
    expect(link).toHaveTextContent("65%");
    expect(link).toHaveTextContent("4 fontes · 37 práticas");
    expect(screen.getByRole("heading", { level: 2, name: "System Design" })).toBeInTheDocument();
  });

  it("hides the percentage when nothing was reviewed yet", () => {
    render(
      <NotebookCard
        card={{ ...base, state: { kind: "ready", mastery: null, sources: 1, practices: 0 } }}
      />,
    );
    expect(screen.getByRole("link")).not.toHaveTextContent("%");
    expect(screen.getByRole("link")).toHaveTextContent("1 fonte · 0 práticas");
  });

  it("shows a muted card without material that still opens the notebook", () => {
    render(<NotebookCard card={{ ...base, state: { kind: "empty" } }} />);
    const link = screen.getByRole("link", { name: /System Design/ });
    expect(link).toHaveTextContent("Ainda sem material");
    expect(link).toHaveAttribute("data-empty", "true");
  });

  it("shows a placeholder for the numbers while loading", () => {
    render(<NotebookCard card={{ ...base, state: { kind: "loading" } }} />);
    expect(screen.getByRole("link")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("link")).not.toHaveTextContent("Você domina");
  });

  it("shows only the name when the summary failed", () => {
    render(<NotebookCard card={{ ...base, state: { kind: "unavailable" } }} />);
    expect(screen.getByRole("link")).toHaveTextContent("System Design");
    expect(screen.getByRole("link")).not.toHaveTextContent("Você domina");
    expect(screen.getByRole("link")).not.toHaveAttribute("aria-busy");
  });
});
