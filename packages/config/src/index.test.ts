import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cn } from "./cn";
import { MOTION_DURATIONS, MOTION_EASINGS } from "./motion";

describe("cn", () => {
  it("merges conflicting Tailwind classes keeping the last one", () => {
    expect(cn("px-4 bg-bic", "bg-danger")).toBe("px-4 bg-danger");
  });

  it("handles conditional classes", () => {
    const isActive = false;
    expect(cn("text-ink", isActive && "text-bic")).toBe("text-ink");
  });
});

describe("motion tokens", () => {
  it("matches design system durations and easings", () => {
    expect(MOTION_DURATIONS.base).toBe(0.22);
    expect(MOTION_EASINGS.out).toEqual([0.2, 0.8, 0.2, 1]);
  });
});

describe("editor layout tokens", () => {
  it("matches the approved dimensions and defines colors in every theme", () => {
    const css = readFileSync(new URL("../styles/tokens.css", import.meta.url), "utf8");
    const dimensions = {
      note: "680px",
      "note-wide": "900px",
      "margin-column": "300px",
      sidebar: "260px",
      material: "360px",
      sheet: "1092px",
      "sheet-wide": "1312px",
      "sheet-focus": "792px",
      "sheet-focus-wide": "1012px",
    };
    for (const [name, value] of Object.entries(dimensions)) {
      expect(css).toContain(`--container-${name}: ${value};`);
    }
    for (const name of ["sidebar", "line", "hover", "selected"]) {
      expect(css.match(new RegExp(`--color-${name}:`, "g"))).toHaveLength(3);
    }
  });
});
