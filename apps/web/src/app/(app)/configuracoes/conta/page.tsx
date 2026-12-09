"use client";

import type { AuthUser } from "@margem/shared";
import { Skeleton } from "@margem/ui";
import { useRouter } from "next/navigation";
import * as React from "react";
import { DeleteAccountSection } from "../../../../components/delete-account-section";
import { ScreenHeading, ScreenMain, ScreenTitle } from "../../../../components/screen-title";
import { fetchCurrentUser } from "../../../../lib/api";
import { messages } from "../../../../messages/pt-br";

export default function AccountSettingsPage() {
  const router = useRouter();
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [loadFailed, setLoadFailed] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    fetchCurrentUser()
      .then((loaded) => {
        if (!active) return;
        if (!loaded) {
          router.replace("/entrar");
          return;
        }
        setUser(loaded);
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <ScreenMain>
      <ScreenTitle windowName={messages.account.title}>{messages.account.title}</ScreenTitle>
      <div className="mx-auto flex w-full max-w-2xl flex-col">
        <ScreenHeading className="text-3xl">{messages.account.title}</ScreenHeading>
        <p className="mt-2 mb-8 text-sm text-ink-muted">{messages.account.intro}</p>

        {loadFailed ? (
          <p role="alert" className="text-sm text-danger">
            {messages.account.loadError}
          </p>
        ) : !user ? (
          <div aria-busy="true">
            <Skeleton className="h-32 w-full" />
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            <DeleteAccountSection email={user.email} />
          </div>
        )}
      </div>
    </ScreenMain>
  );
}
