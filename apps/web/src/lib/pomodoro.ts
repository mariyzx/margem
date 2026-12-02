export type PomodoroPhase = "focus" | "shortBreak" | "longBreak";
export type PomodoroStatus = "idle" | "running" | "paused";

export interface PomodoroSettings {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  cyclesBeforeLongBreak: number;
  soundEnabled: boolean;
}

export interface PomodoroState {
  phase: PomodoroPhase;
  status: PomodoroStatus;
  remainingMs: number;
  endsAt: number | null;
  completedFocusCount: number;
  settings: PomodoroSettings;
}

export interface PomodoroPreset {
  id: "classic" | "deep" | "short";
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
}

export const DEFAULT_POMODORO_SETTINGS: PomodoroSettings = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  cyclesBeforeLongBreak: 4,
  soundEnabled: true,
};

export const POMODORO_PRESETS: readonly PomodoroPreset[] = [
  { id: "classic", focusMinutes: 25, shortBreakMinutes: 5, longBreakMinutes: 15 },
  { id: "deep", focusMinutes: 50, shortBreakMinutes: 10, longBreakMinutes: 20 },
  { id: "short", focusMinutes: 15, shortBreakMinutes: 3, longBreakMinutes: 10 },
];

export const POMODORO_STORAGE_KEY = "margem:pomodoro";

const MINUTE_MS = 60_000;

function clampInt(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function normalizePomodoroSettings(input?: Partial<PomodoroSettings>): PomodoroSettings {
  return {
    focusMinutes: clampInt(
      input?.focusMinutes ?? DEFAULT_POMODORO_SETTINGS.focusMinutes,
      1,
      120,
      DEFAULT_POMODORO_SETTINGS.focusMinutes,
    ),
    shortBreakMinutes: clampInt(
      input?.shortBreakMinutes ?? DEFAULT_POMODORO_SETTINGS.shortBreakMinutes,
      1,
      60,
      DEFAULT_POMODORO_SETTINGS.shortBreakMinutes,
    ),
    longBreakMinutes: clampInt(
      input?.longBreakMinutes ?? DEFAULT_POMODORO_SETTINGS.longBreakMinutes,
      1,
      60,
      DEFAULT_POMODORO_SETTINGS.longBreakMinutes,
    ),
    cyclesBeforeLongBreak: clampInt(
      input?.cyclesBeforeLongBreak ?? DEFAULT_POMODORO_SETTINGS.cyclesBeforeLongBreak,
      1,
      10,
      DEFAULT_POMODORO_SETTINGS.cyclesBeforeLongBreak,
    ),
    soundEnabled: input?.soundEnabled ?? DEFAULT_POMODORO_SETTINGS.soundEnabled,
  };
}

export function phaseDurationMs(phase: PomodoroPhase, settings: PomodoroSettings): number {
  if (phase === "shortBreak") return settings.shortBreakMinutes * MINUTE_MS;
  if (phase === "longBreak") return settings.longBreakMinutes * MINUTE_MS;
  return settings.focusMinutes * MINUTE_MS;
}

export function nextBreakPhase(
  completedFocusCount: number,
  cyclesBeforeLongBreak: number,
): "shortBreak" | "longBreak" {
  if (completedFocusCount > 0 && completedFocusCount % cyclesBeforeLongBreak === 0) {
    return "longBreak";
  }
  return "shortBreak";
}

export function createInitialPomodoroState(
  settingsInput?: Partial<PomodoroSettings>,
): PomodoroState {
  const settings = normalizePomodoroSettings(settingsInput);
  return {
    phase: "focus",
    status: "idle",
    remainingMs: phaseDurationMs("focus", settings),
    endsAt: null,
    completedFocusCount: 0,
    settings,
  };
}

export function startPomodoro(state: PomodoroState, now: number): PomodoroState {
  if (state.status === "running") return state;
  const remaining =
    state.remainingMs > 0 ? state.remainingMs : phaseDurationMs(state.phase, state.settings);
  return {
    ...state,
    status: "running",
    remainingMs: remaining,
    endsAt: now + remaining,
  };
}

export function pausePomodoro(state: PomodoroState, now: number): PomodoroState {
  if (state.status !== "running") return state;
  const remaining = state.endsAt !== null ? Math.max(0, state.endsAt - now) : state.remainingMs;
  return {
    ...state,
    status: "paused",
    remainingMs: remaining,
    endsAt: null,
  };
}

export function resetPomodoro(state: PomodoroState): PomodoroState {
  return {
    ...state,
    status: "idle",
    remainingMs: phaseDurationMs(state.phase, state.settings),
    endsAt: null,
  };
}

export function switchPomodoroPhase(
  state: PomodoroState,
  phase: PomodoroPhase,
  autoStart: boolean,
  now: number,
): PomodoroState {
  const duration = phaseDurationMs(phase, state.settings);
  if (autoStart) {
    return {
      ...state,
      phase,
      status: "running",
      remainingMs: duration,
      endsAt: now + duration,
    };
  }
  return {
    ...state,
    phase,
    status: "idle",
    remainingMs: duration,
    endsAt: null,
  };
}

export function skipPomodoroPhase(state: PomodoroState, now: number): PomodoroState {
  const target: PomodoroPhase =
    state.phase === "focus"
      ? nextBreakPhase(state.completedFocusCount, state.settings.cyclesBeforeLongBreak)
      : "focus";
  return switchPomodoroPhase(state, target, false, now);
}

export function tickPomodoro(
  state: PomodoroState,
  now: number,
): { state: PomodoroState; completedPhase: PomodoroPhase | null } {
  if (state.status !== "running" || state.endsAt === null) {
    return { state, completedPhase: null };
  }

  const remaining = Math.max(0, state.endsAt - now);
  if (remaining > 0) {
    if (remaining === state.remainingMs) return { state, completedPhase: null };
    return {
      state: { ...state, remainingMs: remaining },
      completedPhase: null,
    };
  }

  if (state.phase === "focus") {
    const completedFocusCount = state.completedFocusCount + 1;
    const next = nextBreakPhase(completedFocusCount, state.settings.cyclesBeforeLongBreak);
    return {
      completedPhase: "focus",
      state: {
        ...state,
        phase: next,
        status: "idle",
        remainingMs: phaseDurationMs(next, state.settings),
        endsAt: null,
        completedFocusCount,
      },
    };
  }

  return {
    completedPhase: state.phase,
    state: {
      ...state,
      phase: "focus",
      status: "idle",
      remainingMs: phaseDurationMs("focus", state.settings),
      endsAt: null,
    },
  };
}

export function updatePomodoroSettings(
  state: PomodoroState,
  patch: Partial<PomodoroSettings>,
): PomodoroState {
  const settings = normalizePomodoroSettings({ ...state.settings, ...patch });
  if (state.status === "idle") {
    return {
      ...state,
      settings,
      remainingMs: phaseDurationMs(state.phase, settings),
    };
  }
  return { ...state, settings };
}

export function formatPomodoroTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function currentCyclePosition(state: PomodoroState): number {
  const total = state.settings.cyclesBeforeLongBreak;
  if (state.completedFocusCount === 0) return 1;
  if (state.phase === "longBreak") return total;
  return (state.completedFocusCount % total) + 1;
}

export function parsePomodoroState(raw: string | null, now: number): PomodoroState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PomodoroState>;
    const settings = normalizePomodoroSettings(parsed.settings);
    const phase: PomodoroPhase =
      parsed.phase === "shortBreak" || parsed.phase === "longBreak" ? parsed.phase : "focus";
    const status: PomodoroStatus =
      parsed.status === "running" || parsed.status === "paused" ? parsed.status : "idle";
    const completedFocusCount = clampInt(parsed.completedFocusCount ?? 0, 0, 999, 0);
    const defaultDuration = phaseDurationMs(phase, settings);

    if (
      status === "running" &&
      typeof parsed.endsAt === "number" &&
      Number.isFinite(parsed.endsAt)
    ) {
      const runningState: PomodoroState = {
        phase,
        status: "running",
        remainingMs: Math.max(0, parsed.endsAt - now),
        endsAt: parsed.endsAt,
        completedFocusCount,
        settings,
      };
      return tickPomodoro(runningState, now).state;
    }

    const remainingMs =
      status === "paused" &&
      typeof parsed.remainingMs === "number" &&
      Number.isFinite(parsed.remainingMs)
        ? Math.min(defaultDuration, Math.max(1000, parsed.remainingMs))
        : defaultDuration;

    return {
      phase,
      status: status === "running" ? "idle" : status,
      remainingMs,
      endsAt: null,
      completedFocusCount,
      settings,
    };
  } catch {
    return null;
  }
}
