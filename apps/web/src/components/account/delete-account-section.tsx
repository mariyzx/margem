"use client";

import { isAccountDeletionConfirmed } from "@margem/shared";
import { Button, Field } from "@margem/ui";
import { useRouter } from "next/navigation";
import * as React from "react";
import { createPortal } from "react-dom";
import { ApiError, deleteAccount } from "../../lib/api";
import { messages } from "../../messages/pt-br";
import { ModalFocusScope } from "../modal-focus-scope";

const copy = messages.account.delete;

export function DeleteAccountSection({ email }: { email: string }) {
  const [open, setOpen] = React.useState(false);
  const openRef = React.useRef<HTMLButtonElement>(null);
  const wasOpen = React.useRef(false);

  React.useEffect(() => {
    if (wasOpen.current && !open) openRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  return (
    <section
      aria-labelledby="delete-account-title"
      className="rounded-lg border border-margin-rule bg-paper px-5 py-4 shadow-sm"
    >
      <h2 id="delete-account-title" className="text-sm font-semibold text-ink">
        {copy.title}
      </h2>
      <p className="mt-1 text-sm text-ink-muted">{copy.description}</p>
      <Button
        ref={openRef}
        type="button"
        variant="danger"
        size="sm"
        className="mt-4 min-h-11 md:min-h-0"
        onClick={() => setOpen(true)}
      >
        {copy.openButton}
      </Button>
      {open ? <DeleteAccountDialog email={email} onClose={() => setOpen(false)} /> : null}
    </section>
  );
}

function DeleteAccountDialog({ email, onClose }: { email: string; onClose: () => void }) {
  const router = useRouter();
  const [typed, setTyped] = React.useState("");
  const [deleting, setDeleting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const dialogRef = React.useRef<HTMLDivElement>(null);
  const keyDownRef = React.useRef<React.KeyboardEventHandler<HTMLElement>>(null);
  const fieldRef = React.useRef<HTMLInputElement>(null);
  const titleId = React.useId();
  const descriptionId = React.useId();
  const confirmed = isAccountDeletionConfirmed(typed, email);

  function close() {
    if (!deleting) onClose();
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!confirmed || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteAccount(typed);
      router.replace("/entrar");
    } catch (failure) {
      setError(
        failure instanceof ApiError && failure.status === 400 ? copy.mismatchError : copy.error,
      );
      setDeleting(false);
    }
  }

  return createPortal(
    <>
      <div className="fixed inset-0 z-40 bg-(--shade-pop)" aria-hidden="true" onClick={close} />
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        onKeyDown={(event) => {
          keyDownRef.current?.(event);
          if (event.key !== "Escape" || event.defaultPrevented) return;
          event.preventDefault();
          close();
        }}
        className="fixed inset-x-4 top-1/2 z-50 mx-auto max-w-md -translate-y-1/2 rounded-lg bg-paper p-5 text-ink shadow-pop"
      >
        <h2 id={titleId} className="text-lg font-semibold">
          {copy.dialogTitle}
        </h2>
        <p id={descriptionId} className="mt-2 text-sm text-ink-muted">
          {copy.dialogDescription}
        </p>
        <form className="mt-4 flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
          <Field
            ref={fieldRef}
            label={copy.confirmLabel(email)}
            type="email"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={typed}
            disabled={deleting}
            error={error ?? undefined}
            onChange={(event) => {
              setTyped(event.target.value);
              setError(null);
            }}
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="min-h-11 md:min-h-0"
              disabled={deleting}
              onClick={close}
            >
              {copy.cancelButton}
            </Button>
            <Button
              type="submit"
              variant="danger"
              size="sm"
              className="min-h-11 md:min-h-0"
              disabled={!confirmed || deleting}
            >
              {deleting ? copy.deletingButton : copy.confirmButton}
            </Button>
          </div>
        </form>
      </div>
      <ModalFocusScope targetRef={dialogRef} keyDownRef={keyDownRef} initialFocusRef={fieldRef} />
    </>,
    document.body,
  );
}
