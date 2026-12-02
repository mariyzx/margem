import * as React from "react";
import { afterAll, vi } from "vitest";

const originalPushState = window.history.pushState;
const originalReplaceState = window.history.replaceState;
const listeners = new Set<() => void>();

const currentHref = () =>
  `${window.location.pathname}${window.location.search}${window.location.hash}`;
const setLocation = (href: string) =>
  originalReplaceState.call(window.history, null, "", new URL(href, window.location.origin));

let entries = [currentHref()];
let index = 0;
let shown = new URL(window.location.href);
let held = false;

function notify() {
  if (held) return;
  shown = new URL(window.location.href);
  listeners.forEach((listener) => listener());
}

function push(href: string) {
  setLocation(href);
  entries = [...entries.slice(0, index + 1), currentHref()];
  index++;
  notify();
}

function replace(href: string) {
  setLocation(href);
  entries[index] = currentHref();
  notify();
}

function sendEvents(previous: URL) {
  window.dispatchEvent(new PopStateEvent("popstate"));
  const samePage =
    previous.pathname === window.location.pathname && previous.search === window.location.search;
  if (samePage && previous.hash !== window.location.hash) {
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  }
}

function traverse(step: number) {
  const href = entries[index + step];
  if (href === undefined) throw new Error("There is no history entry there");
  const previous = new URL(window.location.href);
  index += step;
  setLocation(href);
  sendEvents(previous);
  notify();
}

window.history.pushState = (_data, _title, href) => push(String(href));
window.history.replaceState = (_data, _title, href) => replace(String(href));

afterAll(() => {
  window.history.pushState = originalPushState;
  window.history.replaceState = originalReplaceState;
});

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const navigation = {
  go(href: string) {
    const previous = new URL(window.location.href);
    push(href);
    if (previous.pathname === window.location.pathname) sendEvents(previous);
  },
  back: () => traverse(-1),
  forward: () => traverse(1),
  href: currentHref,
  entries: () => [...entries],
  hold() {
    held = true;
    return () => {
      held = false;
      notify();
    };
  },
  reset(href = "/") {
    setLocation(href);
    entries = [currentHref()];
    index = 0;
    held = false;
    shown = new URL(window.location.href);
  },
};

export const router = {
  push: vi.fn((href: string, _options?: { scroll?: boolean }) => push(href)),
  replace: vi.fn((href: string, _options?: { scroll?: boolean }) => replace(href)),
};

export const useRouter = () => router;
export const usePathname = () => React.useSyncExternalStore(subscribe, () => shown.pathname);
export function useSearchParams() {
  const search = React.useSyncExternalStore(subscribe, () => shown.search);
  return React.useMemo(() => new URLSearchParams(search), [search]);
}
export function useParams() {
  const pathname = usePathname();
  return { notebookId: decodeURIComponent(pathname.split("/")[2] ?? "") };
}

interface LinkStubProps extends React.ComponentProps<"a"> {
  href: string;
  scroll?: boolean;
  onNavigate?: (event: { preventDefault: () => void }) => void;
}

export function LinkStub({ href, scroll, onNavigate, ...props }: LinkStubProps) {
  return (
    <a
      {...props}
      href={href}
      data-scroll={String(scroll)}
      onClick={(event) => {
        event.preventDefault();
        if (
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey ||
          event.button === 1
        ) {
          return;
        }
        let prevented = false;
        onNavigate?.({ preventDefault: () => (prevented = true) });
        if (!prevented) push(href);
      }}
    />
  );
}
