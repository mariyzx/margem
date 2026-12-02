"use client";

import { FocusScope } from "@margem/ui";
import * as React from "react";

type KeyDownHandler = React.KeyboardEventHandler<HTMLElement>;

interface FocusScopeTargetProps {
  targetRef: React.RefObject<HTMLElement | null>;
  keyDownRef: React.RefObject<KeyDownHandler | null>;
  ref?: React.Ref<HTMLElement | null>;
  onKeyDown?: KeyDownHandler;
}

function FocusScopeTarget({ targetRef, keyDownRef, ref, onKeyDown }: FocusScopeTargetProps) {
  React.useImperativeHandle<HTMLElement | null, HTMLElement | null>(ref, () => targetRef.current, [
    targetRef,
  ]);
  React.useImperativeHandle<KeyDownHandler | null, KeyDownHandler | null>(
    keyDownRef,
    () => (event) => {
      const alreadyHandled = event.defaultPrevented;
      onKeyDown?.(event);
      if (event.key !== "Tab" || alreadyHandled || !event.defaultPrevented) return;
      document.activeElement?.scrollIntoView?.({ block: "nearest", behavior: "instant" });
    },
    [onKeyDown],
  );
  return null;
}

interface ModalFocusScopeProps extends Pick<FocusScopeTargetProps, "targetRef" | "keyDownRef"> {
  initialFocusRef: React.RefObject<HTMLElement | null>;
}

export function ModalFocusScope({ targetRef, keyDownRef, initialFocusRef }: ModalFocusScopeProps) {
  return (
    <FocusScope
      asChild
      loop
      trapped
      onMountAutoFocus={(event) => {
        event.preventDefault();
        initialFocusRef.current?.focus({ preventScroll: true });
      }}
      onUnmountAutoFocus={(event) => event.preventDefault()}
    >
      <FocusScopeTarget targetRef={targetRef} keyDownRef={keyDownRef} />
    </FocusScope>
  );
}
