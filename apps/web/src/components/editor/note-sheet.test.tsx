import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NOTE_MARGIN_ID, NoteSheet } from "./note-sheet";

describe("NoteSheet", () => {
  it.each([
    [true, false, "max-w-sheet", "max-w-note"],
    [false, false, "max-w-sheet-focus", "max-w-note"],
    [true, true, "max-w-sheet-wide", "max-w-note-wide"],
    [false, true, "max-w-sheet-focus-wide", "max-w-note-wide"],
  ])("uses the right widths for margin=%s and wide=%s", (marginOpen, wide, sheet, text) => {
    render(
      <NoteSheet mode="write" marginOpen={marginOpen} wide={wide} margin={<p>Perguntas</p>}>
        <p>Texto</p>
      </NoteSheet>,
    );
    expect(screen.getByRole("article")).toHaveClass(sheet);
    expect(screen.getByText("Texto").parentElement).toHaveClass(text);
  });

  it("hides the margin without losing what was typed", () => {
    const sheet = (marginOpen: boolean) => (
      <NoteSheet
        mode="study"
        marginOpen={marginOpen}
        wide={false}
        margin={<input aria-label="Resposta" />}
      >
        Texto
      </NoteSheet>
    );
    const view = render(sheet(true));
    fireEvent.change(screen.getByLabelText("Resposta"), { target: { value: "Tudo ou nada" } });
    view.rerender(sheet(false));
    expect(screen.getByLabelText("Resposta")).not.toBeVisible();
    view.rerender(sheet(true));
    expect(screen.getByLabelText("Resposta")).toHaveValue("Tudo ou nada");
  });

  it("is inert while closed and animates only after the person toggles it", () => {
    const sheet = (marginOpen: boolean) => (
      <NoteSheet mode="write" marginOpen={marginOpen} wide={false} margin={<p>Perguntas</p>}>
        Texto
      </NoteSheet>
    );
    const view = render(sheet(true));
    const margin = document.getElementById(NOTE_MARGIN_ID);
    expect(margin).not.toHaveAttribute("inert");
    expect(margin).not.toHaveClass("lg:starting:w-0");
    view.rerender(sheet(false));
    expect(margin).toHaveAttribute("inert");
    expect(margin).toHaveAttribute("hidden");
    view.rerender(sheet(true));
    expect(margin).not.toHaveAttribute("inert");
    expect(margin).toHaveClass("lg:starting:w-0");
  });
});
