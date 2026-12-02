import { afterEach, expect, it, vi } from "vitest";
import { fetchNote } from "./api";

afterEach(() => vi.unstubAllGlobals());

it.each([404, 500])("reports status %i when a note cannot be opened", async (status) => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status })),
  );
  await expect(fetchNote("n1")).rejects.toMatchObject({ name: "ApiError", status });
});
