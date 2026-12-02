import { act, fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NoteEditorApi } from "../components/editor/note-editor";
import { useMarginLayout, type MarginItem } from "./use-margin-layout";

const disconnect = vi.fn();
const created = vi.fn();
let notifyResize: () => void = () => undefined;

class FakeResizeObserver {
  constructor(callback: () => void) {
    created();
    notifyResize = callback;
  }
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = disconnect;
}

const items: MarginItem[] = [
  { id: "orphan", anchor: null },
  { id: "anchored", anchor: { blockId: "block", quote: "texto" } },
];

function Card({
  id,
  register,
}: {
  id: string;
  register: (id: string, node: HTMLElement) => () => void;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(
    () => (ref.current ? register(id, ref.current) : undefined),
    [id, register],
  );
  return <div ref={ref}>{id}</div>;
}

const rendered = vi.fn();

function Harness({
  api,
  enabled = true,
  frozen = false,
}: {
  api: NoteEditorApi | null;
  enabled?: boolean;
  frozen?: boolean;
}) {
  const margin = useMarginLayout({ items, editorApi: api, enabled, frozen });
  rendered();
  return (
    <div ref={margin.containerRef}>
      <div ref={margin.generalRef} />
      {items.map((item) => (
        <Card key={item.id} id={item.id} register={margin.registerCard} />
      ))}
      <output>{JSON.stringify(margin.layout)}</output>
    </div>
  );
}

function createApi(getAnchorTop: NoteEditorApi["getAnchorTop"]) {
  const on = vi.fn();
  const off = vi.fn();
  const dom = document.createElement("div");
  const api = {
    editor: { view: { dom }, on, off },
    applyCloze: vi.fn(),
    getAnchorTop,
  } as unknown as NoteEditorApi;
  return { api, on, off, dom };
}

function stubFrames() {
  let frame: FrameRequestCallback | undefined;
  const requestFrame = vi.fn((callback: FrameRequestCallback) => {
    frame = callback;
    return 1;
  });
  const cancelFrame = vi.fn();
  vi.stubGlobal("requestAnimationFrame", requestFrame);
  vi.stubGlobal("cancelAnimationFrame", cancelFrame);
  return { requestFrame, cancelFrame, runFrame: () => act(() => frame?.(0)) };
}

beforeEach(() => {
  disconnect.mockClear();
  created.mockClear();
  rendered.mockClear();
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(40);
  vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockReturnValue(0);
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([
    {} as DOMRect,
  ] as unknown as DOMRectList);
});

describe("useMarginLayout", () => {
  it("positions cards, groups resize work and cleans up", () => {
    const { requestFrame, cancelFrame, runFrame } = stubFrames();
    let top = 200;
    const { api, on, off } = createApi(() => top);
    const view = render(<Harness api={api} />);
    expect(screen.getByRole("status")).toHaveTextContent(
      '{"positions":[{"id":"orphan","top":52},{"id":"anchored","top":200}],"bottom":240}',
    );

    top = 300;
    notifyResize();
    notifyResize();
    expect(requestFrame).toHaveBeenCalledOnce();
    runFrame();
    expect(screen.getByRole("status")).toHaveTextContent('"bottom":340');

    notifyResize();
    view.unmount();
    expect(cancelFrame).toHaveBeenCalledWith(1);
    expect(disconnect).toHaveBeenCalled();
    expect(on).toHaveBeenCalledWith("update", expect.any(Function));
    expect(off).toHaveBeenCalledWith("update", on.mock.calls[0]?.[1]);
  });

  it("falls back to the normal list when disabled or when measuring fails", () => {
    const { api } = createApi(() => {
      throw new Error("not mounted");
    });
    const view = render(<Harness api={api} />);
    expect(screen.getByRole("status")).toHaveTextContent("null");
    view.rerender(<Harness api={createApi(() => 10).api} enabled={false} />);
    expect(screen.getByRole("status")).toHaveTextContent("null");
  });

  it("keeps the last positions while frozen and measures again when enabled", () => {
    stubFrames();
    let top = 200;
    const { api } = createApi(() => top);
    const view = render(<Harness api={api} />);
    top = 300;
    view.rerender(<Harness api={api} enabled={false} frozen />);
    expect(screen.getByRole("status")).toHaveTextContent('"bottom":240');
    view.rerender(<Harness api={api} />);
    expect(screen.getByRole("status")).toHaveTextContent('"bottom":340');
    view.rerender(<Harness api={api} enabled={false} frozen />);
    view.rerender(<Harness api={api} enabled={false} />);
    expect(screen.getByRole("status")).toHaveTextContent("null");
  });

  it("uses positions relative to the sheet while the page is scrolled", () => {
    stubFrames();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      top: -500,
    } as DOMRect);
    render(<Harness api={createApi(() => -300).api} />);
    expect(screen.getByRole("status")).toHaveTextContent('{"id":"anchored","top":200}');
  });

  it("does not render or observe again when the result is the same", () => {
    const { requestFrame, runFrame } = stubFrames();
    render(<Harness api={createApi(() => 200).api} />);
    const renders = rendered.mock.calls.length;

    notifyResize();
    runFrame();

    expect(requestFrame).toHaveBeenCalledOnce();
    expect(rendered).toHaveBeenCalledTimes(renders);
    expect(created).toHaveBeenCalledOnce();
  });

  it("measures after text, image and font changes and when the margin reopens", () => {
    const { runFrame } = stubFrames();
    const fonts = new EventTarget();
    Object.defineProperty(document, "fonts", { configurable: true, value: fonts });
    try {
      let top = 200;
      const { api, on, dom } = createApi(() => top);
      const image = dom.appendChild(document.createElement("img"));
      const view = render(<Harness api={api} />);
      const status = screen.getByRole("status");

      top = 210;
      (on.mock.calls[0]?.[1] as () => void)();
      runFrame();
      expect(status).toHaveTextContent('"bottom":250');

      top = 220;
      fireEvent.load(image);
      runFrame();
      expect(status).toHaveTextContent('"bottom":260');

      top = 230;
      fonts.dispatchEvent(new Event("loadingdone"));
      runFrame();
      expect(status).toHaveTextContent('"bottom":270');

      view.rerender(<Harness api={api} enabled={false} />);
      expect(status).toHaveTextContent("null");
      top = 240;
      view.rerender(<Harness api={api} />);
      expect(status).toHaveTextContent('"bottom":280');
    } finally {
      Reflect.deleteProperty(document, "fonts");
    }
  });

  it("does not position cards in a hidden margin", () => {
    vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([] as unknown as DOMRectList);
    render(<Harness api={createApi(() => 200).api} />);
    expect(screen.getByRole("status")).toHaveTextContent("null");
  });

  it("keeps the normal list when the editor view is not mounted", () => {
    const { api } = createApi(() => null);
    Object.defineProperty(api.editor, "view", {
      value: {
        get dom(): HTMLElement {
          throw new Error("The editor view is not available.");
        },
      },
    });
    render(<Harness api={api} />);
    expect(screen.getByText("anchored")).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("null");
  });
});
