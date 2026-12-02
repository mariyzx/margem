import { render, screen } from "@testing-library/react";
import { AnimatePresence, LazyMotion, domAnimation } from "motion/react";
import { describe, expect, it } from "vitest";
import { Reveal } from "./reveal";

function Example({ open }: { open: boolean }) {
  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence initial={false}>
        {open ? (
          <Reveal key="content">
            <button type="button">Negrito</button>
          </Reveal>
        ) : null}
      </AnimatePresence>
    </LazyMotion>
  );
}

describe("Reveal", () => {
  it("is inert as soon as it starts to leave", () => {
    const view = render(<Example open />);
    const wrapper = screen.getByText("Negrito").parentElement;
    expect(wrapper).not.toHaveAttribute("inert");
    view.rerender(<Example open={false} />);
    expect(screen.getByText("Negrito").parentElement).toBe(wrapper);
    expect(wrapper).toHaveAttribute("inert");
    view.rerender(<Example open />);
    expect(wrapper).not.toHaveAttribute("inert");
  });
});
