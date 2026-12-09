import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, downloadDataExport } from "./api";

describe("downloadDataExport", () => {
  const fetchMock = vi.fn<typeof fetch>();
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    fetchMock.mockReset();
  });

  it("asks for the export with the session cookie and keeps the server file name", async () => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(
      new Response('{"version":1}', {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Content-Disposition": 'attachment; filename="margem-export-2026-12-09.json"',
        },
      }),
    );

    const result = await downloadDataExport();

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toMatch(/\/me\/export$/);
    expect(init).toMatchObject({ method: "GET", credentials: "include" });
    expect(result.fileName).toBe("margem-export-2026-12-09.json");
    expect(await result.blob.text()).toBe('{"version":1}');
  });

  it("names the file by today's date when the header is not readable", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-09T15:00:00Z"), toFake: ["Date"] });
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));

    const result = await downloadDataExport();

    expect(result.fileName).toBe("margem-export-2026-12-09.json");
  });

  it("fails with the status when the export is refused", async () => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(new Response(null, { status: 429 }));

    const error = await downloadDataExport().catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(429);
  });
});
