import { act, fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ModalFocusScope } from "./modal-focus-scope";

const scrolled = vi.fn();

function Modal() {
  const targetRef = React.useRef<HTMLDivElement>(null);
  const keyDownRef = React.useRef<React.KeyboardEventHandler<HTMLElement>>(null);
  const initialFocusRef = React.useRef<HTMLButtonElement>(null);
  return (
    <>
      <div ref={targetRef} tabIndex={-1} onKeyDown={(event) => keyDownRef.current?.(event)}>
        <button ref={initialFocusRef} type="button">
          Primeiro
        </button>
        <button type="button">Meio</button>
        <button type="button">Último</button>
      </div>
      <ModalFocusScope
        targetRef={targetRef}
        keyDownRef={keyDownRef}
        initialFocusRef={initialFocusRef}
      />
    </>
  );
}

const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  scrolled.mockClear();
  Element.prototype.scrollIntoView = function (this: Element, options) {
    scrolled(this, options);
  };
});

afterEach(() => {
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
});

describe("ModalFocusScope", () => {
  it.each([
    ["Tab", false, "Último", "Primeiro"],
    ["Shift+Tab", true, "Primeiro", "Último"],
  ])("shows the control that receives focus when %s loops", (_label, shiftKey, from, to) => {
    render(<Modal />);
    act(() => button(from).focus());
    expect(scrolled).not.toHaveBeenCalled();
    expect(fireEvent.keyDown(button(from), { key: "Tab", shiftKey })).toBe(false);
    expect(button(to)).toHaveFocus();
    expect(scrolled.mock.calls).toEqual([[button(to), { block: "nearest", behavior: "instant" }]]);
  });

  it("does not scroll for the first focus, a Tab that does not loop or another key", () => {
    render(<Modal />);
    expect(button("Primeiro")).toHaveFocus();
    act(() => button("Meio").focus());
    expect(fireEvent.keyDown(button("Meio"), { key: "Tab" })).toBe(true);
    act(() => button("Último").focus());
    fireEvent.keyDown(button("Último"), { key: "Enter" });
    expect(scrolled).not.toHaveBeenCalled();
  });

  it("does not scroll for a Tab that something inside already handled", () => {
    render(<Modal />);
    act(() => button("Meio").focus());
    button("Meio").addEventListener("keydown", (event) => event.preventDefault());
    expect(fireEvent.keyDown(button("Meio"), { key: "Tab" })).toBe(false);
    expect(scrolled).not.toHaveBeenCalled();
  });
});
