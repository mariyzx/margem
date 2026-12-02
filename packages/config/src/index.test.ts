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

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5]
    .map((start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

describe("light theme", () => {
  const css = readFileSync(new URL("../styles/tokens.css", import.meta.url), "utf8");
  const light = css.slice(0, css.indexOf(':root[data-theme="dark"]'));
  const color = (name: string) => light.match(new RegExp(`--color-${name}: (#[0-9a-f]{6});`))![1]!;

  it("uses the approved paper surfaces", () => {
    expect([color("ground"), color("paper"), color("sidebar")]).toEqual([
      "#ebe6db",
      "#faf7f0",
      "#f2ede2",
    ]);
  });

  it.each(["ink", "ink-muted", "bic", "correct", "turma", "danger"])(
    "keeps %s text readable on every surface where it is used",
    (text) => {
      const surfaces = ["ground", "paper", "margin", "sidebar", "hover"];
      if (text !== "correct") surfaces.push("selected");
      for (const surface of surfaces) {
        const [high, low] = [luminance(color(text)), luminance(color(surface))].sort(
          (a, b) => b - a,
        );
        expect((high! + 0.05) / (low! + 0.05), surface).toBeGreaterThanOrEqual(4.5);
      }
    },
  );
});

describe("dark theme", () => {
  it("keeps its original shadows", () => {
    const css = readFileSync(new URL("../styles/tokens.css", import.meta.url), "utf8");
    const dark = css.slice(css.indexOf(':root[data-theme="dark"]'));
    for (const [name, alpha] of [
      ["near", "0.06"],
      ["far", "0.06"],
      ["pop", "0.25"],
    ]) {
      expect(css).toMatch(new RegExp(`--shadow-\\w+: [^;]*var\\(--shade-${name}\\)`));
      expect(dark.split(`--shade-${name}: rgb(26 29 41 / ${alpha});`)).toHaveLength(3);
    }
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
