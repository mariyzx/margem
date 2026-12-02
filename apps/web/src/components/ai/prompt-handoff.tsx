"use client";

import type { AiPromptTarget } from "@margem/shared";
import { Button } from "@margem/ui";
import { ExternalLink } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { fetchAiSettings } from "../../lib/api";
import { HANDOFF_TARGETS, needsAccountInvite } from "../../lib/prompt-handoff";
import { useSingleFlight } from "../../lib/use-single-flight";
import { messages } from "../../messages/pt-br";
import { useShell } from "../shell-context";

const text = messages.handoff;
const DEFAULT_TARGET: AiPromptTarget = "claude";

interface HandoffSettings {
  target: AiPromptTarget;
  inviteToConnect: boolean;
}

function useHandoffSettings(): HandoffSettings {
  const [state, setState] = React.useState<HandoffSettings>({
    target: DEFAULT_TARGET,
    inviteToConnect: false,
  });
  React.useEffect(() => {
    let active = true;
    fetchAiSettings()
      .then((settings) => {
        if (active) {
          setState({
            target: settings.promptTarget,
            inviteToConnect: needsAccountInvite(settings),
          });
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  return state;
}

type CopyState = "idle" | "copied" | "failed";

interface PromptHandoffProps {
  prompt: string | null;
}

export function PromptHandoff({ prompt }: PromptHandoffProps) {
  const { cancelOpening } = useShell();
  const settings = useHandoffSettings();
  const target = HANDOFF_TARGETS[settings.target];
  const [copy, setCopy] = React.useState<CopyState>("idle");
  const fieldId = React.useId();
  const flight = useSingleFlight();

  React.useEffect(() => {
    setCopy("idle");
  }, [prompt]);

  async function copyAndOpen() {
    if (!prompt) return;
    try {
      await navigator.clipboard.writeText(prompt);
      setCopy("copied");
    } catch {
      setCopy("failed");
    } finally {
      window.open(target.url, "_blank", "noopener,noreferrer");
    }
  }

  function handleClick() {
    return flight.run("handoff", copyAndOpen);
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border border-margin-rule bg-paper p-3">
      {settings.inviteToConnect ? (
        <div className="flex flex-col gap-1 border-b border-margin-rule pb-2">
          <p className="text-xs leading-relaxed text-ink">{text.connectInvite}</p>
          <Link
            href="/configuracoes/ia"
            scroll={false}
            onNavigate={cancelOpening}
            className="inline-flex min-h-11 items-center self-start text-xs font-medium text-bic underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic md:min-h-0"
          >
            {text.connectAccount}
          </Link>
        </div>
      ) : null}
      <p className="text-xs leading-relaxed text-ink-muted">{text.intro}</p>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="self-start"
        loading={prompt === null || flight.isBusy("handoff")}
        disabled={prompt === null}
        onClick={() => void handleClick()}
      >
        {prompt === null ? text.preparing : text.copyAndOpen(target.name)}
        {prompt === null ? null : (
          <ExternalLink className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
        )}
      </Button>
      <p role="status" className="text-xs text-ink-muted empty:hidden">
        {copy === "copied" ? text.copied(target.name) : copy === "failed" ? text.copyFailed : ""}
      </p>
      {prompt ? (
        <details open={copy === "failed"} className="text-xs">
          <summary className="min-h-11 cursor-pointer py-3.5 font-medium text-ink-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic md:min-h-0 md:py-0">
            {text.showPrompt}
          </summary>
          <label htmlFor={fieldId} className="sr-only">
            {text.promptLabel}
          </label>
          <textarea
            id={fieldId}
            readOnly
            value={prompt}
            rows={8}
            onFocus={(event) => event.currentTarget.select()}
            className="mt-2 w-full resize-y rounded-md border border-margin-rule bg-margin p-2 font-mono text-[11px] leading-relaxed text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic"
          />
        </details>
      ) : null}
      {settings.inviteToConnect ? null : (
        <Link
          href="/configuracoes/ia"
          scroll={false}
          onNavigate={cancelOpening}
          className="inline-flex min-h-11 items-center self-start text-xs font-medium text-bic underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bic md:min-h-0"
        >
          {text.changeTarget}
        </Link>
      )}
    </div>
  );
}
