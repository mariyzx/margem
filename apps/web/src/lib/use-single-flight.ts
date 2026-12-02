"use client";

import * as React from "react";

export interface SingleFlight {
  run<T>(key: string, action: () => Promise<T>): Promise<T | undefined>;
  isBusy(key: string): boolean;
  anyBusy: boolean;
}

export function useSingleFlight(): SingleFlight {
  const runningRef = React.useRef(new Set<string>());
  const [busy, setBusy] = React.useState<ReadonlySet<string>>(() => new Set());

  const run = React.useCallback(
    async <T>(key: string, action: () => Promise<T>): Promise<T | undefined> => {
      if (runningRef.current.has(key)) return undefined;
      runningRef.current.add(key);
      setBusy(new Set(runningRef.current));
      try {
        return await action();
      } finally {
        runningRef.current.delete(key);
        setBusy(new Set(runningRef.current));
      }
    },
    [],
  );

  const isBusy = React.useCallback((key: string) => busy.has(key), [busy]);

  return { run, isBusy, anyBusy: busy.size > 0 };
}
