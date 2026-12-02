import * as React from "react";
import { act, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createNoteScroll, useNoteScroll, type NoteScroll } from "./note-scroll";

let top = 0;
let frames: FrameRequestCallback[] = [];
let mounted: HTMLElement[] = [];

function mount(html: string, selector: string): Element {
  const host = document.createElement("div");
  host.innerHTML = html;
  document.body.appendChild(host);
  mounted.push(host);
  return host.querySelector(selector)!;
}

function Probe({
  id,
  ready,
  memory,
  covered,
}: {
  id: string;
  ready: boolean;
  memory: NoteScroll;
  covered?: boolean;
}) {
  useNoteScroll(id, ready, memory, covered);
  return null;
}

function scrollTo(y: number) {
  top = y;
  fireEvent.scroll(window);
}

async function settle() {
  await act(async () => undefined);
  act(() => frames.splice(0).forEach((frame) => frame(0)));
}

afterEach(() => {
  mounted.forEach((host) => host.remove());
  mounted = [];
});

beforeEach(() => {
  top = 0;
  frames = [];
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => frames.push(frame));
  vi.spyOn(window, "scrollY", "get").mockImplementation(() => top);
  vi.spyOn(window, "scrollTo").mockImplementation(((_x: number, y: number) => {
    top = y;
  }) as typeof window.scrollTo);
});

describe("useNoteScroll", () => {
  it("restores each note after its editor is ready", async () => {
    const memory = createNoteScroll();
    memory.save("n1", 320);
    const view = render(<Probe id="n1" ready={false} memory={memory} />);
    await settle();
    expect(top).toBe(0);
    view.rerender(<Probe id="n1" ready memory={memory} />);
    await settle();
    expect(top).toBe(320);
    top = 450;
    view.unmount();
    expect(memory.read("n1")).toBe(450);
  });

  it.each([
    [
      "pointerdown outside main",
      () => fireEvent.pointerDown(mount("<aside><a>x</a></aside>", "a")),
    ],
    ["wheel outside main", () => fireEvent.wheel(mount("<aside><a>x</a></aside>", "a"))],
    ["touchmove outside main", () => fireEvent.touchMove(mount("<aside><a>x</a></aside>", "a"))],
    ["keydown on window", () => fireEvent.keyDown(window)],
    [
      "keydown on an input outside main",
      () => fireEvent.keyDown(mount("<aside><input /></aside>", "input")),
    ],
    [
      "keydown on a button inside main",
      () => fireEvent.keyDown(mount("<main><button>x</button></main>", "button")),
    ],
  ])("keeps the saved position after %s before the note is ready", (_name, act) => {
    const memory = createNoteScroll();
    memory.save("n1", 320);
    const view = render(<Probe id="n1" ready={false} memory={memory} />);
    act();
    view.unmount();
    expect(memory.read("n1")).toBe(320);
  });

  it("stops the restore after a real scroll and saves where the person is", async () => {
    const memory = createNoteScroll();
    memory.save("n1", 320);
    const view = render(<Probe id="n1" ready={false} memory={memory} />);
    top = 80;
    fireEvent.scroll(window);
    view.rerender(<Probe id="n1" ready memory={memory} />);
    await settle();
    expect(top).toBe(80);
    view.unmount();
    expect(memory.read("n1")).toBe(80);
  });

  it("ignores a scroll event while the page is still at the top", async () => {
    const memory = createNoteScroll();
    memory.save("n1", 320);
    const view = render(<Probe id="n1" ready={false} memory={memory} />);
    fireEvent.scroll(window);
    view.rerender(<Probe id="n1" ready memory={memory} />);
    await settle();
    expect(top).toBe(320);
    view.unmount();
  });

  it.each([
    ["an input", "<main><input /></main>", "input"],
    ["a textarea", "<main><textarea></textarea></main>", "textarea"],
    [
      "an element inside contenteditable",
      '<main><div contenteditable="true"><p>x</p></div></main>',
      "p",
    ],
  ])("stops the restore when typing in %s inside main", async (_name, html, selector) => {
    const memory = createNoteScroll();
    memory.save("n1", 320);
    const view = render(<Probe id="n1" ready={false} memory={memory} />);
    top = 80;
    fireEvent.keyDown(mount(html, selector));
    view.rerender(<Probe id="n1" ready memory={memory} />);
    await settle();
    expect(top).toBe(80);
    view.unmount();
    expect(memory.read("n1")).toBe(80);
  });

  it("saves the old note and starts the next one at the top when the note changes", async () => {
    const memory = createNoteScroll();
    memory.save("n1", 320);
    memory.save("n2", 150);
    const view = render(<Probe id="n1" ready memory={memory} />);
    await settle();
    expect(top).toBe(320);
    top = 500;
    fireEvent.scroll(window);
    view.rerender(<Probe id="n2" ready={false} memory={memory} />);
    expect(memory.read("n1")).toBe(500);
    expect(top).toBe(0);
    await settle();
    expect(top).toBe(0);
    view.rerender(<Probe id="n2" ready memory={memory} />);
    await settle();
    expect(top).toBe(150);
    view.rerender(<Probe id="n1" ready memory={memory} />);
    await settle();
    expect(top).toBe(500);
    expect(memory.read("n2")).toBe(150);
  });

  it("keeps the saved position when the note closes before it is restored", () => {
    const memory = createNoteScroll();
    memory.save("n1", 320);
    render(<Probe id="n1" ready={false} memory={memory} />).unmount();
    expect(memory.read("n1")).toBe(320);
    memory.forget("n1");
    expect(memory.read("n1")).toBe(0);
  });
});

describe("useNoteScroll while a form covers the note", () => {
  async function restoredAt(memory: NoteScroll, y: number) {
    memory.save("n1", y);
    const view = render(<Probe id="n1" ready memory={memory} covered={false} />);
    await settle();
    expect(top).toBe(y);
    return view;
  }

  it("saves the position from before the form when the note closes under it", async () => {
    const memory = createNoteScroll();
    const view = await restoredAt(memory, 800);
    view.rerender(<Probe id="n1" ready={false} memory={memory} covered />);
    scrollTo(0);
    view.unmount();
    expect(memory.read("n1")).toBe(800);
  });

  it("ignores scrolling and typing on the form", async () => {
    const memory = createNoteScroll();
    const view = await restoredAt(memory, 800);
    view.rerender(<Probe id="n1" ready={false} memory={memory} covered />);
    top = 0;
    scrollTo(40);
    fireEvent.keyDown(mount("<main><input /></main>", "input"));
    view.unmount();
    expect(memory.read("n1")).toBe(800);
  });

  it("keeps the old saved position when the note was never used before the form", () => {
    const memory = createNoteScroll();
    memory.save("n1", 320);
    const view = render(<Probe id="n1" ready={false} memory={memory} />);
    view.rerender(<Probe id="n1" ready={false} memory={memory} covered />);
    scrollTo(60);
    fireEvent.keyDown(mount("<main><textarea></textarea></main>", "textarea"));
    view.unmount();
    expect(memory.read("n1")).toBe(320);
  });

  it("saves the note left behind when another note is chosen from the form", async () => {
    const memory = createNoteScroll();
    const view = await restoredAt(memory, 800);
    view.rerender(<Probe id="n1" ready={false} memory={memory} covered />);
    scrollTo(0);
    view.rerender(<Probe id="n2" ready={false} memory={memory} covered={false} />);
    expect(memory.read("n1")).toBe(800);
    expect(top).toBe(0);
    await settle();
    expect(top).toBe(0);
  });

  it("returns to the position once the editor is ready again after cancelling", async () => {
    const memory = createNoteScroll();
    const view = await restoredAt(memory, 800);
    view.rerender(<Probe id="n1" ready={false} memory={memory} covered />);
    scrollTo(0);
    view.rerender(<Probe id="n1" ready={false} memory={memory} covered={false} />);
    await settle();
    expect(top).toBe(0);
    view.rerender(<Probe id="n1" ready memory={memory} covered={false} />);
    await settle();
    expect(top).toBe(800);
    view.unmount();
    expect(memory.read("n1")).toBe(800);
  });

  it("does not move the page after cancelling if the person already scrolled", async () => {
    const memory = createNoteScroll();
    const view = await restoredAt(memory, 800);
    view.rerender(<Probe id="n1" ready={false} memory={memory} covered />);
    scrollTo(0);
    view.rerender(<Probe id="n1" ready={false} memory={memory} covered={false} />);
    scrollTo(30);
    view.rerender(<Probe id="n1" ready memory={memory} covered={false} />);
    await settle();
    expect(top).toBe(30);
    view.unmount();
    expect(memory.read("n1")).toBe(30);
  });

  it("restores the saved position after a form opened before the restore", async () => {
    const memory = createNoteScroll();
    memory.save("n1", 320);
    const view = render(<Probe id="n1" ready memory={memory} covered={false} />);
    await act(async () => undefined);
    view.rerender(<Probe id="n1" ready={false} memory={memory} covered />);
    act(() => frames.splice(0).forEach((frame) => frame(0)));
    expect(top).toBe(0);
    view.rerender(<Probe id="n1" ready={false} memory={memory} covered={false} />);
    view.rerender(<Probe id="n1" ready memory={memory} covered={false} />);
    await settle();
    expect(top).toBe(320);
  });

  it("follows the last visible position when the form opens and closes twice", async () => {
    const memory = createNoteScroll();
    const view = await restoredAt(memory, 800);
    view.rerender(<Probe id="n1" ready={false} memory={memory} covered />);
    scrollTo(0);
    view.rerender(<Probe id="n1" ready={false} memory={memory} covered={false} />);
    view.rerender(<Probe id="n1" ready memory={memory} covered={false} />);
    await settle();
    expect(top).toBe(800);
    scrollTo(500);
    view.rerender(<Probe id="n1" ready={false} memory={memory} covered />);
    scrollTo(0);
    view.rerender(<Probe id="n1" ready={false} memory={memory} covered={false} />);
    view.rerender(<Probe id="n1" ready memory={memory} covered={false} />);
    await settle();
    expect(top).toBe(500);
    view.rerender(<Probe id="n1" ready={false} memory={memory} covered />);
    scrollTo(0);
    view.unmount();
    expect(memory.read("n1")).toBe(500);
  });
});

describe("useNoteScroll when the note closes after the form, with nothing saved before", () => {
  function scrolledThenCovered(memory: NoteScroll, strict = false) {
    const wrap = (node: React.ReactElement) =>
      strict ? <React.StrictMode>{node}</React.StrictMode> : node;
    const element = (props: { id?: string; ready?: boolean; covered?: boolean }) =>
      wrap(
        <Probe
          id={props.id ?? "n1"}
          ready={props.ready ?? false}
          memory={memory}
          covered={props.covered ?? false}
        />,
      );
    const view = render(element({ ready: true }));
    scrollTo(800);
    view.rerender(element({ covered: true }));
    scrollTo(0);
    return { view, element };
  }

  it("saves the position when the note closes right after the form closes", () => {
    const memory = createNoteScroll();
    const { view, element } = scrolledThenCovered(memory);
    view.rerender(element({}));
    view.unmount();
    expect(memory.read("n1")).toBe(800);
  });

  it("saves the position of the note shown again before another note opens", async () => {
    const memory = createNoteScroll();
    const { view, element } = scrolledThenCovered(memory);
    view.rerender(element({}));
    view.rerender(element({ id: "n2" }));
    expect(memory.read("n1")).toBe(800);
    expect(memory.read("n2")).toBe(0);
    await settle();
    expect(top).toBe(0);
    view.unmount();
    expect(memory.read("n2")).toBe(0);
  });

  it("saves the position when the form opens again before the restore and the note closes", () => {
    const memory = createNoteScroll();
    const { view, element } = scrolledThenCovered(memory);
    view.rerender(element({}));
    view.rerender(element({ covered: true }));
    view.unmount();
    expect(memory.read("n1")).toBe(800);
  });

  it("saves the position when the note closes from the form", () => {
    const memory = createNoteScroll();
    const { view } = scrolledThenCovered(memory);
    view.unmount();
    expect(memory.read("n1")).toBe(800);
  });

  it("saves where the person is when they scroll after the form closes", () => {
    const memory = createNoteScroll();
    const { view, element } = scrolledThenCovered(memory);
    view.rerender(element({}));
    scrollTo(30);
    view.unmount();
    expect(memory.read("n1")).toBe(30);
  });

  it("does not give the next note the position of the previous one", async () => {
    const memory = createNoteScroll();
    const { view, element } = scrolledThenCovered(memory);
    view.rerender(element({}));
    view.rerender(element({ id: "n2", ready: true }));
    await settle();
    expect(top).toBe(0);
    view.rerender(element({ id: "n2", ready: true, covered: true }));
    view.rerender(element({ id: "n2", ready: true }));
    view.unmount();
    expect(memory.read("n2")).toBe(0);
  });

  it("behaves the same in Strict Mode", async () => {
    const memory = createNoteScroll();
    const { view, element } = scrolledThenCovered(memory, true);
    view.rerender(element({}));
    view.rerender(element({ id: "n2" }));
    expect(memory.read("n1")).toBe(800);
    view.unmount();
    expect(memory.read("n2")).toBe(0);
  });
});
