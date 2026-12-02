"use client";

import { cn } from "@margem/config/cn";
import {
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Toast,
  ToastClose,
  ToastDescription,
  ToastTitle,
} from "@margem/ui";
import {
  Coffee,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  Timer,
  Volume2,
  VolumeX,
} from "lucide-react";
import * as React from "react";
import {
  currentCyclePosition,
  formatPomodoroTime,
  POMODORO_PRESETS,
  type PomodoroPhase,
} from "../lib/pomodoro";
import { usePomodoro } from "../lib/use-pomodoro";
import { messages } from "../messages/pt-br";

const PHASES: readonly PomodoroPhase[] = ["focus", "shortBreak", "longBreak"];

interface DurationFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  onCommit: (minutes: number) => void;
}

function DurationField({ label, value, min, max, onCommit }: DurationFieldProps) {
  const [draft, setDraft] = React.useState(() => String(value));
  const [focused, setFocused] = React.useState(false);

  React.useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [focused, value]);

  function commit(raw: string) {
    const parsed = Number(raw);
    if (raw.trim() !== "" && Number.isFinite(parsed) && parsed >= min) {
      const clamped = Math.min(max, Math.round(parsed));
      onCommit(clamped);
      setDraft(String(clamped));
      return;
    }
    setDraft(String(value));
  }

  return (
    <label className="flex flex-col justify-between gap-1 text-xs text-ink-muted">
      <span>{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        value={draft}
        onFocus={() => setFocused(true)}
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          const parsed = Number(next);
          if (next.trim() !== "" && Number.isFinite(parsed) && parsed >= min && parsed <= max) {
            onCommit(Math.round(parsed));
          }
        }}
        onBlur={(e) => {
          setFocused(false);
          commit(e.target.value);
        }}
        className="h-8 w-full rounded-md border border-margin-rule bg-paper px-2 text-xs text-ink tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic"
      />
    </label>
  );
}

export function PomodoroTimer() {
  const {
    state,
    lastCompletedPhase,
    dismissCompleted,
    toggle,
    reset,
    skip,
    startBreak,
    startFocus,
    selectPhase,
    updateSettings,
  } = usePomodoro();
  const [open, setOpen] = React.useState(false);
  const [settingsOpen, setSettingsOpen] = React.useState(false);

  const formattedTime = formatPomodoroTime(state.remainingMs);
  const phaseLabel = messages.pomodoro.phases[state.phase];
  const statusLabel = messages.pomodoro.statuses[state.status];
  const isBreak = state.phase !== "focus";
  const isRunning = state.status === "running";
  const isPaused = state.status === "paused";
  const cyclePos = currentCyclePosition(state);

  const primaryActionLabel = isRunning
    ? messages.pomodoro.pause
    : isPaused
      ? messages.pomodoro.resume
      : messages.pomodoro.start;

  const toastAction =
    lastCompletedPhase === "focus"
      ? {
          title: messages.pomodoro.focusDoneTitle,
          description: messages.pomodoro.focusDoneDescription,
          buttonLabel: messages.pomodoro.startBreak,
          onAction: () => startBreak(),
        }
      : lastCompletedPhase !== null
        ? {
            title: messages.pomodoro.breakDoneTitle,
            description: messages.pomodoro.breakDoneDescription,
            buttonLabel: messages.pomodoro.startNextFocus,
            onAction: () => startFocus(),
          }
        : null;

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={messages.pomodoro.triggerLabel(phaseLabel, formattedTime, statusLabel)}
            title={messages.pomodoro.triggerLabel(phaseLabel, formattedTime, statusLabel)}
            className={cn(
              "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-md border px-2.5 text-sm font-medium transition-colors duration-fast ease-margem-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic md:min-h-9",
              isRunning && !isBreak && "border-bic/30 bg-selected/70 text-ink",
              isRunning && isBreak && "border-correct/30 bg-correct/10 text-correct",
              isPaused && "border-margin-rule bg-margin text-ink",
              !isRunning &&
                !isPaused &&
                "border-transparent text-ink-muted hover:bg-hover hover:text-ink",
            )}
          >
            {isBreak ? (
              <Coffee
                className={cn("h-4 w-4 shrink-0", isRunning ? "text-correct" : "text-ink-muted")}
                strokeWidth={1.5}
                aria-hidden="true"
              />
            ) : (
              <Timer
                className={cn("h-4 w-4 shrink-0", isRunning ? "text-bic" : "text-ink-muted")}
                strokeWidth={1.5}
                aria-hidden="true"
              />
            )}
            <span className="tabular-nums">{formattedTime}</span>
          </button>
        </PopoverTrigger>

        <PopoverContent
          align="end"
          className="w-80 p-4"
          aria-label={messages.pomodoro.label}
        >
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div
                role="group"
                aria-label={messages.pomodoro.label}
                className="grid flex-1 grid-cols-3 rounded-md bg-ground p-0.5"
              >
                {PHASES.map((phase) => {
                  const active = state.phase === phase;
                  return (
                    <button
                      key={phase}
                      type="button"
                      aria-pressed={active}
                      onClick={() => selectPhase(phase)}
                      className={cn(
                        "rounded px-2 py-1.5 text-xs font-medium transition-colors duration-fast ease-margem-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic",
                        active ? "bg-paper text-ink shadow-xs" : "text-ink-muted hover:text-ink",
                      )}
                    >
                      {messages.pomodoro.phases[phase]}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                aria-expanded={settingsOpen}
                aria-label={messages.pomodoro.settingsToggle}
                title={messages.pomodoro.settingsToggle}
                onClick={() => setSettingsOpen((prev) => !prev)}
                className={cn(
                  "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors duration-fast ease-margem-out hover:bg-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic",
                  settingsOpen && "bg-selected text-ink",
                )}
              >
                <SlidersHorizontal className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-col items-center gap-1 rounded-md border border-line bg-margin/60 py-3">
              <span
                className={cn(
                  "text-xs font-medium",
                  isBreak ? "text-correct" : "text-ink-muted",
                )}
              >
                {phaseLabel}
              </span>
              <div className="font-sans text-3xl font-semibold tracking-tight text-ink tabular-nums">
                {formattedTime}
              </div>
              <div className="flex items-center gap-2 text-xs text-ink-muted">
                <span>
                  {messages.pomodoro.cycleProgress(cyclePos, state.settings.cyclesBeforeLongBreak)}
                </span>
                {state.completedFocusCount > 0 ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{messages.pomodoro.completedCount(state.completedFocusCount)}</span>
                  </>
                ) : null}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={toggle}
                className="flex-1"
              >
                {isRunning ? (
                  <Pause className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                ) : (
                  <Play className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                )}
                {primaryActionLabel}
              </Button>

              {isBreak ? (
                <Button type="button" variant="secondary" size="sm" onClick={startFocus}>
                  {messages.pomodoro.startFocus}
                </Button>
              ) : (
                <Button type="button" variant="secondary" size="sm" onClick={() => startBreak()}>
                  <Coffee className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  {messages.pomodoro.startBreak}
                </Button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-line pt-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={reset}
                aria-label={messages.pomodoro.reset}
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                {messages.pomodoro.reset}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={skip}
                aria-label={messages.pomodoro.skip}
              >
                <SkipForward className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                {messages.pomodoro.skip}
              </Button>
            </div>

            {settingsOpen ? (
              <div className="flex flex-col gap-3 border-t border-line pt-3">
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-ink-muted">
                    {messages.pomodoro.presetsLabel}
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {POMODORO_PRESETS.map((preset) => {
                      const isCurrent =
                        state.settings.focusMinutes === preset.focusMinutes &&
                        state.settings.shortBreakMinutes === preset.shortBreakMinutes &&
                        state.settings.longBreakMinutes === preset.longBreakMinutes;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          aria-pressed={isCurrent}
                          onClick={() =>
                            updateSettings({
                              focusMinutes: preset.focusMinutes,
                              shortBreakMinutes: preset.shortBreakMinutes,
                              longBreakMinutes: preset.longBreakMinutes,
                            })
                          }
                          className={cn(
                            "rounded-md border px-2 py-1.5 text-xs font-medium transition-colors duration-fast ease-margem-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic",
                            isCurrent
                              ? "border-bic bg-selected text-ink"
                              : "border-margin-rule bg-paper text-ink-muted hover:bg-hover hover:text-ink",
                          )}
                        >
                          {messages.pomodoro.presets[preset.id]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <DurationField
                    label={messages.pomodoro.focusMinutesLabel}
                    value={state.settings.focusMinutes}
                    min={1}
                    max={120}
                    onCommit={(focusMinutes) => updateSettings({ focusMinutes })}
                  />
                  <DurationField
                    label={messages.pomodoro.shortBreakMinutesLabel}
                    value={state.settings.shortBreakMinutes}
                    min={1}
                    max={60}
                    onCommit={(shortBreakMinutes) => updateSettings({ shortBreakMinutes })}
                  />
                  <DurationField
                    label={messages.pomodoro.longBreakMinutesLabel}
                    value={state.settings.longBreakMinutes}
                    min={1}
                    max={60}
                    onCommit={(longBreakMinutes) => updateSettings({ longBreakMinutes })}
                  />
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={state.settings.soundEnabled}
                  onClick={() => updateSettings({ soundEnabled: !state.settings.soundEnabled })}
                  className="flex items-center justify-between rounded-md border border-line px-2.5 py-1.5 text-xs text-ink transition-colors duration-fast ease-margem-out hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic"
                >
                  <span className="flex items-center gap-2">
                    {state.settings.soundEnabled ? (
                      <Volume2 className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.5} aria-hidden="true" />
                    ) : (
                      <VolumeX className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.5} aria-hidden="true" />
                    )}
                    {messages.pomodoro.soundLabel}
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors duration-fast ease-margem-out",
                      state.settings.soundEnabled ? "bg-bic" : "bg-margin-rule",
                    )}
                  >
                    <span
                      className={cn(
                        "h-3 w-3 rounded-full bg-paper transition-transform duration-fast ease-margem-out",
                        state.settings.soundEnabled && "translate-x-3",
                      )}
                    />
                  </span>
                </button>
              </div>
            ) : null}
          </div>
        </PopoverContent>
      </Popover>

      <Toast
        open={Boolean(toastAction)}
        onOpenChange={(isOpen) => {
          if (!isOpen) dismissCompleted();
        }}
        variant="success"
      >
        {toastAction ? (
          <div className="flex flex-1 flex-col gap-2">
            <div>
              <ToastTitle>{toastAction.title}</ToastTitle>
              <ToastDescription>{toastAction.description}</ToastDescription>
            </div>
            <div>
              <Button type="button" variant="secondary" size="sm" onClick={toastAction.onAction}>
                {toastAction.buttonLabel}
              </Button>
            </div>
          </div>
        ) : null}
        <ToastClose />
      </Toast>
    </>
  );
}
