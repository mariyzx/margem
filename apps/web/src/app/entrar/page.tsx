"use client";

import { Button, Toast, ToastClose, ToastTitle } from "@margem/ui";
import Link from "next/link";
import * as React from "react";
import { Wordmark } from "../../components/wordmark";
import { ThemeToggle } from "../../components/theme-toggle";
import { messages } from "../../messages/pt-br";
const GOOGLE_LOGIN_URL = `${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001"}/auth/google`;

export default function SignInPage() {
  const [googleError, setGoogleError] = React.useState(false);

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("error") === "google") {
      setGoogleError(true);
    }
  }, []);

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
      <div className="rounded-lg border border-margin-rule bg-paper p-8 shadow-sm">
        <div className="mb-6 flex flex-col items-start gap-2">
          <div className="flex w-full items-center justify-between">
            <Wordmark />
            <ThemeToggle />
          </div>
          <h1 className="font-sans text-lg font-medium text-ink">{messages.auth.title}</h1>
          <p className="text-sm text-ink-muted">{messages.auth.subtitle}</p>
        </div>

        <Button asChild variant="secondary" className="w-full">
          <a href={GOOGLE_LOGIN_URL}>
            <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
              />
            </svg>
            <span>{messages.auth.continueWithGoogle}</span>
          </a>
        </Button>
      </div>

      <Link
        href="/privacidade"
        className="mt-4 self-center text-xs text-ink-muted underline underline-offset-4"
      >
        {messages.auth.privacyLink}
      </Link>

      <Toast open={googleError} onOpenChange={setGoogleError} variant="danger">
        <ToastTitle>{messages.auth.googleError}</ToastTitle>
        <ToastClose />
      </Toast>
    </main>
  );
}
