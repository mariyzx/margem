import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SwitchRow } from "./switch-row";

const TAP_AREA = [
  "max-md:after:absolute",
  "max-md:after:-inset-y-3",
  "max-md:after:inset-x-0",
  "max-md:after:content-['']",
];

describe("SwitchRow", () => {
  it("extends the tap area of the switch to 44 px or more below 768 px, centered", () => {
    render(<SwitchRow label="Usar IA" checked onCheckedChange={vi.fn()} />);
    const toggle = screen.getByRole("switch", { name: "Usar IA" });
    expect(toggle).toHaveClass("relative", "h-6", "w-11", ...TAP_AREA);
  });

  it("keeps the extended tap area when off and still toggles on click", () => {
    const onCheckedChange = vi.fn();
    render(<SwitchRow label="Corrigir" checked={false} onCheckedChange={onCheckedChange} />);
    const toggle = screen.getByRole("switch", { name: "Corrigir" });
    expect(toggle).toHaveClass(...TAP_AREA);
    fireEvent.click(toggle);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it("keeps the extended tap area on a disabled switch, which ignores clicks", () => {
    const onCheckedChange = vi.fn();
    render(<SwitchRow label="Corrigir" checked disabled onCheckedChange={onCheckedChange} />);
    const toggle = screen.getByRole("switch", { name: "Corrigir" });
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveClass(...TAP_AREA);
    fireEvent.click(toggle);
    expect(onCheckedChange).not.toHaveBeenCalled();
  });

  it("does not add the extended area on desktop", () => {
    render(<SwitchRow label="Usar IA" checked onCheckedChange={vi.fn()} />);
    const names = screen.getByRole("switch").className.split(/\s+/);
    expect(names.filter((name) => name.startsWith("after:"))).toEqual([]);
  });
});
