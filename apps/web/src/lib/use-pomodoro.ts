"use client";

import * as React from "react";
import {
  createInitialPomodoroState,
  nextBreakPhase,
  parsePomodoroState,
  pausePomodoro,
  POMODORO_STORAGE_KEY,
  resetPomodoro,
  skipPomodoroPhase,
  startPomodoro,
  switchPomodoroPhase,
  tickPomodoro,
  updatePomodoroSettings,
  type PomodoroPhase,
  type PomodoroSettings,
  type PomodoroState,
} from "./pomodoro";

function playCompletionChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25];
    notes.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + index * 0.14);
      gain.gain.setValueAtTime(0.001, now + index * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.08, now + index * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + index * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + index * 0.14);
      osc.stop(now + index * 0.14 + 0.36);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 1000);
  } catch {
    // Audio playback may be blocked by browser autoplay policy or unavailable in tests.
  }
}

export interface UsePomodoroReturn {
  state: PomodoroState;
  lastCompletedPhase: PomodoroPhase | null;
  dismissCompleted: () => void;
  start: () => void;
  pause: () => void;
  toggle: () => void;
  reset: () => void;
  skip: () => void;
  startBreak: (kind?: "shortBreak" | "longBreak") => void;
  startFocus: () => void;
  selectPhase: (phase: PomodoroPhase) => void;
  updateSettings: (patch: Partial<PomodoroSettings>) => void;
}

export function usePomodoro(): UsePomodoroReturn {
  const [state, setState] = React.useState<PomodoroState>(() => createInitialPomodoroState());
  const stateRef = React.useRef(state);
  const [hydrated, setHydrated] = React.useState(false);
  const [lastCompletedPhase, setLastCompletedPhase] = React.useState<PomodoroPhase | null>(null);

  React.useInsertionEffect(() => {
    stateRef.current = state;
  }, [state]);

  React.useEffect(() => {
    const restored = parsePomodoroState(
      window.localStorage.getItem(POMODORO_STORAGE_KEY),
      Date.now(),
    );
    if (restored) {
      setState(restored);
    }
    setHydrated(true);
  }, []);

  React.useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(POMODORO_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota or private-mode errors.
    }
  }, [hydrated, state]);

  const syncTick = React.useCallback(() => {
    const current = stateRef.current;
    if (current.status !== "running") return;
    const result = tickPomodoro(current, Date.now());
    if (result.state !== current) {
      stateRef.current = result.state;
      setState(result.state);
    }
    if (result.completedPhase) {
      setLastCompletedPhase(result.completedPhase);
      if (result.state.settings.soundEnabled) {
        playCompletionChime();
      }
    }
  }, []);

  React.useEffect(() => {
    if (state.status !== "running") return;
    const intervalId = window.setInterval(syncTick, 250);
    const onVisibility = () => {
      if (document.visibilityState === "visible") syncTick();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [state.status, syncTick]);

  const start = React.useCallback(() => {
    setLastCompletedPhase(null);
    setState((prev) => startPomodoro(prev, Date.now()));
  }, []);

  const pause = React.useCallback(() => {
    setState((prev) => pausePomodoro(prev, Date.now()));
  }, []);

  const toggle = React.useCallback(() => {
    setLastCompletedPhase(null);
    setState((prev) =>
      prev.status === "running" ? pausePomodoro(prev, Date.now()) : startPomodoro(prev, Date.now()),
    );
  }, []);

  const reset = React.useCallback(() => {
    setLastCompletedPhase(null);
    setState((prev) => resetPomodoro(prev));
  }, []);

  const skip = React.useCallback(() => {
    setLastCompletedPhase(null);
    setState((prev) => skipPomodoroPhase(prev, Date.now()));
  }, []);

  const startBreak = React.useCallback((kind?: "shortBreak" | "longBreak") => {
    setLastCompletedPhase(null);
    setState((prev) => {
      const target =
        kind ?? nextBreakPhase(prev.completedFocusCount, prev.settings.cyclesBeforeLongBreak);
      return switchPomodoroPhase(prev, target, true, Date.now());
    });
  }, []);

  const startFocus = React.useCallback(() => {
    setLastCompletedPhase(null);
    setState((prev) => switchPomodoroPhase(prev, "focus", true, Date.now()));
  }, []);

  const selectPhase = React.useCallback((phase: PomodoroPhase) => {
    setLastCompletedPhase(null);
    setState((prev) => switchPomodoroPhase(prev, phase, false, Date.now()));
  }, []);

  const updateSettings = React.useCallback((patch: Partial<PomodoroSettings>) => {
    setState((prev) => updatePomodoroSettings(prev, patch));
  }, []);

  const dismissCompleted = React.useCallback(() => {
    setLastCompletedPhase(null);
  }, []);

  return {
    state,
    lastCompletedPhase,
    dismissCompleted,
    start,
    pause,
    toggle,
    reset,
    skip,
    startBreak,
    startFocus,
    selectPhase,
    updateSettings,
  };
}
