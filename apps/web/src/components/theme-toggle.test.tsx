import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../messages/pt-br";
import { ThemeProvider, ThemeToggle } from "./theme-toggle";

let reduceMotion = false;
const root = document.documentElement;

function setup() {
  render(
    <ThemeProvider>
      <ThemeToggle />
    </ThemeProvider>,
  );
  return screen.getByRole("button", { name: messages.theme.switchToDark });
}

beforeEach(() => {
  reduceMotion = false;
  localStorage.clear();
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("reduced-motion") && reduceMotion,
  }));
});

afterEach(() => {
  Reflect.deleteProperty(document, "startViewTransition");
  delete root.dataset.theme;
  root.style.colorScheme = "";
});

describe("ThemeToggle", () => {
  it("keeps its size beside long text", () => {
    expect(setup()).toHaveClass("shrink-0");
  });

  it("changes and saves the theme without view transitions", () => {
    fireEvent.click(setup());
    expect(root.dataset.theme).toBe("dark");
    expect(localStorage.getItem("margem:theme")).toBe("dark");
    expect(screen.getByRole("button", { name: messages.theme.switchToLight })).toBeVisible();
  });

  it("fades between themes, and two quick clicks return to the first one", async () => {
    const updates: Array<() => void> = [];
    document.startViewTransition = vi.fn((update) => {
      updates.push(update as () => void);
      return { ready: Promise.reject(new Error("skipped")) } as unknown as ViewTransition;
    });
    const button = setup();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(document.startViewTransition).toHaveBeenCalledTimes(2);
    await act(async () => updates.forEach((update) => update()));
    expect(root.dataset.theme).toBe("light");
    expect(localStorage.getItem("margem:theme")).toBe("light");
  });

  it("changes at once when the person prefers reduced motion", () => {
    reduceMotion = true;
    document.startViewTransition = vi.fn();
    fireEvent.click(setup());
    expect(document.startViewTransition).not.toHaveBeenCalled();
    expect(root.dataset.theme).toBe("dark");
  });
});
