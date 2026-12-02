import { ToastProvider, ToastViewport } from "@margem/ui";
import { act, fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PomodoroTimer } from "./pomodoro-timer";

function renderTimer() {
  return render(
    <ToastProvider>
      <PomodoroTimer />
      <ToastViewport />
    </ToastProvider>,
  );
}

describe("PomodoroTimer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T12:00:00.000Z"));
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("starts, counts down, pauses, resumes, and resets", () => {
    renderTimer();

    const trigger = screen.getByRole("button", { name: /Pomodoro: Foco, 25:00, parado/i });
    expect(trigger).toHaveTextContent("25:00");

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: "Iniciar" }));

    act(() => {
      vi.advanceTimersByTime(65_000);
    });

    expect(
      screen.getByRole("button", { name: /Pomodoro: Foco, 23:55, em andamento/i }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Pausar" }));
    expect(
      screen.getByRole("button", { name: /Pomodoro: Foco, 23:55, pausado/i }),
    ).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(
      screen.getByRole("button", { name: /Pomodoro: Foco, 23:55, pausado/i }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retomar" }));
    expect(
      screen.getByRole("button", { name: /Pomodoro: Foco, 23:55, em andamento/i }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reiniciar" }));
    expect(
      screen.getByRole("button", { name: /Pomodoro: Foco, 25:00, parado/i }),
    ).toBeInTheDocument();
  });

  it("allows starting a break immediately and returning to focus", () => {
    renderTimer();

    fireEvent.click(screen.getByRole("button", { name: /Pomodoro:/i }));
    fireEvent.click(screen.getByRole("button", { name: "Iniciar pausa" }));

    expect(
      screen.getByRole("button", { name: /Pomodoro: Pausa curta, 05:00, em andamento/i }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Voltar ao foco" }));
    expect(
      screen.getByRole("button", { name: /Pomodoro: Foco, 25:00, em andamento/i }),
    ).toBeInTheDocument();
  });

  it("notifies when focus completes and lets user start the break from the toast", () => {
    renderTimer();

    fireEvent.click(screen.getByRole("button", { name: /Pomodoro:/i }));
    fireEvent.click(screen.getByRole("button", { name: "Ajustar tempos" }));
    const focusInput = screen.getByLabelText("Foco (min)");
    fireEvent.change(focusInput, { target: { value: "1" } });

    fireEvent.click(screen.getByRole("button", { name: "Iniciar" }));

    act(() => {
      vi.advanceTimersByTime(60_500);
    });

    expect(screen.getByText("Tempo de foco concluído")).toBeInTheDocument();
    const startBreakButtons = screen.getAllByRole("button", { name: "Iniciar pausa" });
    const toastStartBreakButton = startBreakButtons.at(-1);
    if (!toastStartBreakButton) {
      throw new Error("Expected toast start break button to be rendered");
    }
    fireEvent.click(toastStartBreakButton);

    expect(
      screen.getByRole("button", { name: /Pomodoro: Pausa curta, 05:00, em andamento/i }),
    ).toBeInTheDocument();
  });

  it("applies presets and persists sound preference", () => {
    renderTimer();

    fireEvent.click(screen.getByRole("button", { name: /Pomodoro:/i }));
    fireEvent.click(screen.getByRole("button", { name: "Ajustar tempos" }));
    fireEvent.click(screen.getByRole("button", { name: "50 / 10" }));

    expect(
      screen.getByRole("button", { name: /Pomodoro: Foco, 50:00, parado/i }),
    ).toBeInTheDocument();

    const soundSwitch = screen.getByRole("switch", { name: "Som ao terminar" });
    expect(soundSwitch).toHaveAttribute("aria-checked", "true");
    fireEvent.click(soundSwitch);
    expect(soundSwitch).toHaveAttribute("aria-checked", "false");
  });

  it("allows clearing and typing a custom duration before blurring", () => {
    renderTimer();

    fireEvent.click(screen.getByRole("button", { name: /Pomodoro:/i }));
    fireEvent.click(screen.getByRole("button", { name: "Ajustar tempos" }));

    const focusInput = screen.getByLabelText("Foco (min)") as HTMLInputElement;
    fireEvent.focus(focusInput);
    fireEvent.change(focusInput, { target: { value: "" } });
    expect(focusInput.value).toBe("");

    fireEvent.change(focusInput, { target: { value: "40" } });
    fireEvent.blur(focusInput);

    expect(
      screen.getByRole("button", { name: /Pomodoro: Foco, 40:00, parado/i }),
    ).toBeInTheDocument();
  });
});
