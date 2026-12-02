"use client";

import * as React from "react";

export function useHasChanged(value: unknown): boolean {
  const [initial] = React.useState(value);
  const [changed, setChanged] = React.useState(false);
  if (!changed && value !== initial) setChanged(true);
  return changed;
}
