import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, deleteAccount } from "./api";

describe("deleteAccount", () => {
  const fetchMock = vi.fn<typeof fetch>();
  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("sends the typed confirmation to DELETE /me with the session cookie", async () => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    await deleteAccount("ana@exemplo.com");

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toMatch(/\/me$/);
    expect(init?.method).toBe("DELETE");
    expect(init?.credentials).toBe("include");
    expect(JSON.parse(String(init?.body))).toEqual({ confirmation: "ana@exemplo.com" });
  });

  it("throws an ApiError carrying the status when the API refuses", async () => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ code: "confirmation_mismatch" }), { status: 400 }),
    );

    await expect(deleteAccount("x@y.z")).rejects.toMatchObject({
      constructor: ApiError,
      status: 400,
    });
  });
});
