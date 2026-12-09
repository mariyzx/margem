"use client";

import { Button } from "@margem/ui";
import { Download } from "lucide-react";
import * as React from "react";
import { ApiError, downloadDataExport } from "../../lib/api";
import { messages } from "../../messages/pt-br";

type Outcome = "done" | "tooMany" | "error" | null;

function saveFile(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function ExportDataSection() {
  const [busy, setBusy] = React.useState(false);
  const [outcome, setOutcome] = React.useState<Outcome>(null);
  const copy = messages.account.export;

  async function handleExport() {
    setBusy(true);
    setOutcome(null);
    try {
      const { blob, fileName } = await downloadDataExport();
      saveFile(blob, fileName);
      setOutcome("done");
    } catch (failure) {
      setOutcome(failure instanceof ApiError && failure.status === 429 ? "tooMany" : "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="account-export-title"
      className="rounded-lg border border-margin-rule bg-paper px-5 py-4 shadow-sm"
    >
      <h2 id="account-export-title" className="text-sm font-semibold text-ink">
        {copy.title}
      </h2>
      <p className="mt-1 mb-4 text-xs text-ink-muted">{copy.description}</p>
      <Button type="button" variant="secondary" loading={busy} onClick={() => void handleExport()}>
        {busy ? null : <Download className="size-4" strokeWidth={1.5} aria-hidden="true" />}
        <span>{busy ? copy.preparing : copy.button}</span>
      </Button>
      {outcome === "done" ? (
        <p role="status" className="mt-3 text-xs text-correct">
          {copy.done}
        </p>
      ) : null}
      {outcome === "tooMany" || outcome === "error" ? (
        <p role="alert" className="mt-3 text-xs text-danger">
          {outcome === "tooMany" ? copy.tooMany : copy.error}
        </p>
      ) : null}
    </section>
  );
}
