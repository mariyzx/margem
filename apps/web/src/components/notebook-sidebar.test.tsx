import { fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { NotebookSidebar, SIDEBAR_ID } from "./notebook-sidebar";

type SidebarProps = React.ComponentProps<typeof NotebookSidebar>;

const props: SidebarProps = {
  user: { id: "user", email: "pessoa@margem.local" } as SidebarProps["user"],
  notebooks: [
    {
      id: "nb",
      name: "System Design",
      color: "bic",
      createdAt: "2026-11-30T00:00:00.000Z",
      updatedAt: "2026-11-30T00:00:00.000Z",
      notes: [],
      noteCount: 2,
    },
  ],
  selectedNotebookId: "nb",
  selectedNoteId: null,
  desktopOpen: true,
  collapseRef: React.createRef<HTMLButtonElement>(),
  onCollapse: vi.fn(),
  onSelectNotebook: vi.fn(),
  onSelectNote: vi.fn(),
  onStartNewNotebook: vi.fn(),
  onCreateNote: vi.fn(),
  onLoadMoreNotes: vi.fn(async () => undefined),
  onDeleteNote: vi.fn(async () => undefined),
  onLogout: vi.fn(),
  onLogoutAll: vi.fn(),
};

describe("NotebookSidebar", () => {
  it("offers collapse, search and the total note count", () => {
    const onCollapse = vi.fn();
    render(<NotebookSidebar {...props} onCollapse={onCollapse} />);
    fireEvent.click(screen.getByRole("button", { name: "Fechar barra lateral" }));
    expect(onCollapse).toHaveBeenCalledOnce();
    expect(screen.getByRole("searchbox")).toBeInTheDocument();
    expect(screen.getByText("2 notas")).toHaveClass("sr-only");
  });

  it("links the close button to the sidebar and reports it as expanded", () => {
    render(<NotebookSidebar {...props} />);
    const button = screen.getByRole("button", { name: "Fechar barra lateral" });
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button).toHaveAttribute("aria-controls", SIDEBAR_ID);
    expect(screen.getByRole("complementary")).toHaveAttribute("id", SIDEBAR_ID);
  });

  it("transitions position and visibility so the mobile slide-out finishes before hiding", () => {
    render(<NotebookSidebar {...props} mobileOpen={false} />);
    const aside = screen.getByRole("complementary", { hidden: true });
    expect(aside).toHaveClass("transition-[translate,visibility]", "duration-base");
    expect(aside).not.toHaveClass("transition-transform");
  });

  it("keeps the search text when the sidebar closes", () => {
    const view = render(<NotebookSidebar {...props} />);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ACID" } });
    view.rerender(<NotebookSidebar {...props} desktopOpen={false} />);
    expect(screen.getByRole("searchbox")).toHaveValue("ACID");
    expect(screen.getByRole("complementary")).toHaveClass("md:hidden");
  });

  it("hides the search without a selected notebook and the count when unknown", () => {
    const { noteCount: _noteCount, ...unknownCount } = props.notebooks[0]!;
    render(<NotebookSidebar {...props} selectedNotebookId={null} notebooks={[unknownCount]} />);
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.queryByText(/\d+ notas?/)).not.toBeInTheDocument();
  });

  it("removes a closed mobile sidebar from focus and shows it when opened", () => {
    const view = render(<NotebookSidebar {...props} mobileOpen={false} />);
    expect(screen.getByRole("complementary", { hidden: true })).toHaveClass("invisible");
    view.rerender(<NotebookSidebar {...props} mobileOpen />);
    expect(screen.getByRole("complementary")).not.toHaveClass("invisible");
  });
});
