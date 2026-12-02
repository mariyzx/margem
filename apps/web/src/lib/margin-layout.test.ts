import { describe, expect, it } from "vitest";
import { layoutMarginCards, sameMarginLayout } from "./margin-layout";

describe("layoutMarginCards", () => {
  it("keeps distant cards next to their anchors", () => {
    expect(
      layoutMarginCards(
        [
          { id: "b", desiredTop: 400, height: 80 },
          { id: "a", desiredTop: 100, height: 50 },
        ],
        40,
      ),
    ).toEqual({
      positions: [
        { id: "a", top: 100 },
        { id: "b", top: 400 },
      ],
      bottom: 480,
    });
  });

  it("pushes close cards down without overlap and breaks ties by id", () => {
    expect(
      layoutMarginCards(
        [
          { id: "b", desiredTop: 100, height: 30 },
          { id: "a", desiredTop: 100, height: 90 },
        ],
        0,
      ).positions,
    ).toEqual([
      { id: "a", top: 100 },
      { id: "b", top: 202 },
    ]);
  });

  it("puts cards without position first and respects the general area", () => {
    expect(
      layoutMarginCards(
        [
          { id: "anchored", desiredTop: 10, height: 40 },
          { id: "orphan", desiredTop: null, height: 20 },
        ],
        80,
      ),
    ).toEqual({
      positions: [
        { id: "orphan", top: 80 },
        { id: "anchored", top: 112 },
      ],
      bottom: 152,
    });
  });

  it("handles an empty list", () => {
    expect(layoutMarginCards([], 60)).toEqual({ positions: [], bottom: 60 });
  });
});

describe("sameMarginLayout", () => {
  it("compares positions, order and height", () => {
    const layout = { positions: [{ id: "a", top: 10 }], bottom: 40 };
    expect(sameMarginLayout(layout, { positions: [{ id: "a", top: 10 }], bottom: 40 })).toBe(true);
    expect(sameMarginLayout(layout, { ...layout, bottom: 41 })).toBe(false);
    expect(sameMarginLayout(layout, null)).toBe(false);
    expect(sameMarginLayout(null, null)).toBe(true);
  });
});
