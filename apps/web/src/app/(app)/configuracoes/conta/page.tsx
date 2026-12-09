"use client";

import { Skeleton } from "@margem/ui";
import { useRouter } from "next/navigation";
import * as React from "react";
import { ExportDataSection } from "../../../../components/account/export-data-section";
import { ScreenHeading, ScreenMain, ScreenTitle } from "../../../../components/screen-title";
import { fetchCurrentUser } from "../../../../lib/api";
import { messages } from "../../../../messages/pt-br";

export default function AccountPage() {
  const router = useRouter();
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    fetchCurrentUser()
      .then((user) => {
        if (!active) return;
        if (!user) {
          router.replace("/entrar");
          return;
        }
        setReady(true);
      })
      .catch(() => {
        if (active) setReady(true);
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
        {ready ? (
          <div className="flex flex-col gap-6">
            <ExportDataSection />
          </div>
        ) : (
          <div aria-busy="true">
            <Skeleton className="h-32 w-full" />
          </div>
        )}
      </div>
    </ScreenMain>
  );
}
