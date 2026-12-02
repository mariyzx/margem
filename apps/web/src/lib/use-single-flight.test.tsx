import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useSingleFlight } from "./use-single-flight";

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useSingleFlight", () => {
  it("ignores a second run with the same key while the first is running", async () => {
    const { result } = renderHook(() => useSingleFlight());
    const first = deferred<string>();
    let calls = 0;
    const action = () => {
      calls += 1;
      return first.promise;
    };
    let firstRun!: Promise<string | undefined>;
    let secondRun!: Promise<string | undefined>;
    act(() => {
      firstRun = result.current.run("note", action);
      secondRun = result.current.run("note", action);
    });
    expect(calls).toBe(1);
    expect(result.current.isBusy("note")).toBe(true);
    expect(result.current.anyBusy).toBe(true);
    await expect(secondRun).resolves.toBeUndefined();
    await act(async () => {
      first.resolve("done");
      await firstRun;
    });
    await expect(firstRun).resolves.toBe("done");
    expect(result.current.isBusy("note")).toBe(false);
    expect(result.current.anyBusy).toBe(false);
  });

  it("runs different keys at the same time", () => {
    const { result } = renderHook(() => useSingleFlight());
    const a = deferred();
    const b = deferred();
    act(() => {
      void result.current.run("a", () => a.promise);
      void result.current.run("b", () => b.promise);
    });
    expect(result.current.isBusy("a")).toBe(true);
    expect(result.current.isBusy("b")).toBe(true);
  });

  it("frees the key and rethrows when the action fails", async () => {
    const { result } = renderHook(() => useSingleFlight());
    await act(async () => {
      await expect(
        result.current.run("x", () => Promise.reject(new Error("boom"))),
      ).rejects.toThrow("boom");
    });
    expect(result.current.isBusy("x")).toBe(false);
    let calls = 0;
    await act(async () => {
      await result.current.run("x", async () => {
        calls += 1;
      });
    });
    expect(calls).toBe(1);
  });
});
