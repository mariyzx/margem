import type * as React from "react";
import { AppShell } from "../../components/app-shell";
import { WorkspaceProvider } from "../../lib/use-workspace";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <WorkspaceProvider>
      <AppShell>{children}</AppShell>
    </WorkspaceProvider>
  );
}
