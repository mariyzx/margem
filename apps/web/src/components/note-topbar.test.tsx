import { fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { NoteTopbar } from "./note-topbar";

function setup() {
  const props: React.ComponentProps<typeof NoteTopbar> = {
    notebookName: "System Design",
    noteTitle: "Banco de dados",
    saving: false,
    mode: "write",
    onModeChange: vi.fn(),
    materialOpen: false,
    materialButtonRef: React.createRef<HTMLButtonElement>(),
    onToggleMaterial: vi.fn(),
    wide: false,
    onToggleWide: vi.fn(),
    marginOpen: false,
    onToggleMargin: vi.fn(),
    questionCount: 3,
  };
  render(<NoteTopbar {...props} />);
  return props;
}

describe("NoteTopbar", () => {
  it("shows the note and changes only the requested control", () => {
    const props = setup();
    expect(screen.getByText("Banco de dados")).toHaveAttribute("title", "Banco de dados");
    fireEvent.click(screen.getByRole("button", { name: "Texto largo" }));
    expect(props.onToggleWide).toHaveBeenCalledOnce();
    expect(props.onToggleMargin).not.toHaveBeenCalled();
    expect(props.onToggleMaterial).not.toHaveBeenCalled();
  });

  it("keeps the margin closed when study mode starts", () => {
    const props = setup();
    expect(screen.getByRole("button", { name: "Abrir margem, 3 perguntas" })).toHaveTextContent(
      "3",
    );
    fireEvent.click(screen.getByRole("button", { name: "Estudar" }));
    expect(props.onModeChange).toHaveBeenCalledWith("study");
    expect(props.onToggleMargin).not.toHaveBeenCalled();
  });
});
