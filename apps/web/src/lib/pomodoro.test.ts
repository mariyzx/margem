import { describe, expect, it } from "vitest";
import {
  createInitialPomodoroState,
  currentCyclePosition,
  formatPomodoroTime,
  parsePomodoroState,
  pausePomodoro,
  resetPomodoro,
  skipPomodoroPhase,
  startPomodoro,
  switchPomodoroPhase,
  tickPomodoro,
  updatePomodoroSettings,
} from "./pomodoro";

describe("pomodoro state machine", () => {
  it("starts, pauses, resumes, and resets cleanly", () => {
    const initial = createInitialPomodoroState();
    expect(initial.phase).toBe("focus");
    expect(initial.status).toBe("idle");
    expect(formatPomodoroTime(initial.remainingMs)).toBe("25:00");

    const started = startPomodoro(initial, 1_000);
    expect(started.status).toBe("running");
    expect(started.endsAt).toBe(1_000 + 25 * 60_000);

    const ticked = tickPomodoro(started, 61_000);
    expect(ticked.completedPhase).toBeNull();
    expect(formatPomodoroTime(ticked.state.remainingMs)).toBe("24:00");

    const paused = pausePomodoro(ticked.state, 61_500);
    expect(paused.status).toBe("paused");
    expect(paused.endsAt).toBeNull();
    expect(paused.remainingMs).toBe(25 * 60_000 - 60_500);

    const resumed = startPomodoro(paused, 100_000);
    expect(resumed.status).toBe("running");
    expect(resumed.endsAt).toBe(100_000 + paused.remainingMs);

    const reset = resetPomodoro(resumed);
    expect(reset.status).toBe("idle");
    expect(reset.endsAt).toBeNull();
    expect(reset.remainingMs).toBe(25 * 60_000);
  });

  it("completes focus and suggests long break after configured cycles", () => {
    let state = createInitialPomodoroState({
      focusMinutes: 1,
      shortBreakMinutes: 1,
      longBreakMinutes: 5,
      cyclesBeforeLongBreak: 2,
    });

    state = startPomodoro(state, 0);
    const firstDone = tickPomodoro(state, 60_000);
    expect(firstDone.completedPhase).toBe("focus");
    expect(firstDone.state.phase).toBe("shortBreak");
    expect(firstDone.state.status).toBe("idle");
    expect(firstDone.state.completedFocusCount).toBe(1);
    expect(currentCyclePosition(firstDone.state)).toBe(2);

    // Complete short break -> back to focus
    const breakStarted = startPomodoro(firstDone.state, 100_000);
    const breakDone = tickPomodoro(breakStarted, 160_000);
    expect(breakDone.completedPhase).toBe("shortBreak");
    expect(breakDone.state.phase).toBe("focus");

    // Second focus -> long break
    const secondFocus = startPomodoro(breakDone.state, 200_000);
    const secondDone = tickPomodoro(secondFocus, 260_000);
    expect(secondDone.completedPhase).toBe("focus");
    expect(secondDone.state.phase).toBe("longBreak");
    expect(secondDone.state.completedFocusCount).toBe(2);
    expect(currentCyclePosition(secondDone.state)).toBe(2);
  });

  it("allows starting a break or skipping a phase immediately", () => {
    const initial = createInitialPomodoroState();
    const breakNow = switchPomodoroPhase(initial, "shortBreak", true, 5_000);
    expect(breakNow.phase).toBe("shortBreak");
    expect(breakNow.status).toBe("running");
    expect(breakNow.endsAt).toBe(5_000 + 5 * 60_000);

    const skippedToFocus = skipPomodoroPhase(breakNow, 10_000);
    expect(skippedToFocus.phase).toBe("focus");
    expect(skippedToFocus.status).toBe("idle");
  });

  it("clamps settings and updates idle remainingMs", () => {
    const initial = createInitialPomodoroState();
    const updated = updatePomodoroSettings(initial, { focusMinutes: 500, shortBreakMinutes: 0 });
    expect(updated.settings.focusMinutes).toBe(120);
    expect(updated.settings.shortBreakMinutes).toBe(1);
    expect(updated.remainingMs).toBe(120 * 60_000);
  });

  it("parses persisted running state and settles elapsed timers", () => {
    const running = startPomodoro(createInitialPomodoroState({ focusMinutes: 10 }), 1_000);
    const serialized = JSON.stringify(running);

    const stillRunning = parsePomodoroState(serialized, 61_000);
    expect(stillRunning?.status).toBe("running");
    expect(formatPomodoroTime(stillRunning?.remainingMs ?? 0)).toBe("09:00");

    const alreadyFinished = parsePomodoroState(serialized, 1_000 + 10 * 60_000 + 5_000);
    expect(alreadyFinished?.status).toBe("idle");
    expect(alreadyFinished?.phase).toBe("shortBreak");
    expect(alreadyFinished?.completedFocusCount).toBe(1);
  });
});
