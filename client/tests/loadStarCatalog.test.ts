import { afterEach, describe, expect, it, vi } from "vitest";
import { loadStarCatalog } from "../src/data/loadStarCatalog";

/**
 * Three fabricated stars in the pipeline's ROW-interleaved layout:
 * [ra0, dec0, dist0, mag0, bv0, pmra0, pmde0, ra1, …] — exactly what
 * build_catalog.py packs via struct.pack("<7f", …) per row.
 *
 * Every value is a dyadic rational, so Float32 round-trips are lossless
 * and assertions can use strict equality.
 */
type Row = [number, number, number, number, number, number, number];

const ROWS: Row[] = [
  [10, 20, 5, 1.5, 0, 100, -200],
  [110, -30.5, 12.25, 3.25, 0.75, 50, 25],
  [210.5, 45.25, 100, 6, 1.5, 0, 0],
];

const BYTE_LENGTH = ROWS.length * 7 * 4; // 84

const MANIFEST = {
  version: 1,
  starCount: ROWS.length,
  skippedRows: 0,
  namedCount: 2,
  fields: ["raDeg", "decDeg", "distPc", "mag", "bv", "pmRaMasYr", "pmDecMasYr"],
  recordSizeBytes: 28,
};

const NAMED: Record<string, string> = { "0": "Alpha", "2": "Betelgeuse" };

function interleave(rows: Row[]): ArrayBuffer {
  const flat = new Float32Array(rows.length * 7);
  rows.forEach((r, i) => flat.set(r, i * 7));
  return flat.buffer;
}

/** Response whose body streams the buffer in two chunks via getReader(). */
function streamResponse(buffer: ArrayBuffer, contentLength: number | null): Response {
  const bytes = new Uint8Array(buffer.slice(0));
  const mid = Math.floor(bytes.byteLength / 2);
  const chunks = [bytes.subarray(0, mid), bytes.subarray(mid)];
  let next = 0;
  const headers = new Headers();
  if (contentLength !== null) headers.set("content-length", String(contentLength));
  return {
    ok: true,
    status: 200,
    headers,
    body: {
      getReader() {
        return {
          read: async (): Promise<ReadableStreamReadResult<Uint8Array>> =>
            next < chunks.length
              ? { done: false, value: chunks[next++] }
              : { done: true, value: undefined },
        };
      },
    },
  } as unknown as Response;
}

function jsonResponse(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as unknown as Response;
}

interface FetchOpts {
  contentLength?: number | null;
  manifest?: unknown;
}

/** Stub global fetch with manifest → stars.bin → named.json under /catalog. */
function installFetch(opts: FetchOpts = {}) {
  const urlsRequested: string[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    urlsRequested.push(url);
    if (url.endsWith("/manifest.json")) return jsonResponse(opts.manifest ?? MANIFEST);
    if (url.endsWith("/stars.bin")) {
      const contentLength = opts.contentLength === undefined ? BYTE_LENGTH : opts.contentLength;
      return streamResponse(interleave(ROWS), contentLength);
    }
    if (url.endsWith("/named.json")) return jsonResponse(NAMED);
    throw new Error(`unexpected fetch ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { fetchMock, urlsRequested };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("loadStarCatalog", () => {
  it("deinterleaves every field into its own array and builds the name map", async () => {
    installFetch();
    const cat = await loadStarCatalog("/catalog");

    expect(cat.count).toBe(3);
    // Spot-check each field across all three rows — proves stride-7 deinterleave.
    expect(Array.from(cat.raDeg)).toEqual([10, 110, 210.5]);
    expect(Array.from(cat.decDeg)).toEqual([20, -30.5, 45.25]);
    expect(Array.from(cat.distPc)).toEqual([5, 12.25, 100]);
    expect(Array.from(cat.mag)).toEqual([1.5, 3.25, 6]);
    expect(Array.from(cat.bv)).toEqual([0, 0.75, 1.5]);
    expect(Array.from(cat.pmRaMasYr)).toEqual([100, 50, 0]);
    expect(Array.from(cat.pmDecMasYr)).toEqual([-200, 25, 0]);

    for (const arr of [
      cat.raDeg, cat.decDeg, cat.distPc, cat.mag, cat.bv, cat.pmRaMasYr, cat.pmDecMasYr,
    ]) {
      expect(arr.length).toBe(3);
    }

    expect(cat.names.get(0)).toBe("Alpha");
    expect(cat.names.get(2)).toBe("Betelgeuse");
    expect(cat.names.size).toBe(2); // row 1 is unnamed — no invented entries
  });

  it("requests manifest, then stars.bin, then named.json under baseUrl", async () => {
    const { urlsRequested } = installFetch();
    await loadStarCatalog("/catalog");
    expect(urlsRequested).toEqual([
      "/catalog/manifest.json",
      "/catalog/stars.bin",
      "/catalog/named.json",
    ]);
  });

  it("reports monotonic streaming progress ending at the full byte count", async () => {
    installFetch({ contentLength: BYTE_LENGTH });
    const calls: Array<[number, number | null]> = [];
    await loadStarCatalog("/catalog", (loaded, total) => calls.push([loaded, total]));

    expect(calls.length).toBeGreaterThanOrEqual(2); // streamed in multiple chunks
    for (let i = 1; i < calls.length; i++) {
      expect(calls[i][0]).toBeGreaterThanOrEqual(calls[i - 1][0]);
    }
    const [lastLoaded, lastTotal] = calls[calls.length - 1];
    expect(lastLoaded).toBe(BYTE_LENGTH);
    expect(lastTotal).toBe(BYTE_LENGTH);
    for (const [, total] of calls) expect(total).toBe(BYTE_LENGTH);
  });

  it("passes null totals when Content-Length is absent", async () => {
    installFetch({ contentLength: null });
    const totals: Array<number | null> = [];
    await loadStarCatalog("/catalog", (_loaded, total) => totals.push(total));
    expect(totals.length).toBeGreaterThan(0);
    for (const t of totals) expect(t).toBeNull();
  });

  it("throws 'catalog corrupt' when byte count ≠ starCount × 28", async () => {
    installFetch({
      manifest: { ...MANIFEST, starCount: 4 }, // lies: only 84 bytes arrive
      contentLength: BYTE_LENGTH,
    });
    await expect(loadStarCatalog("/catalog")).rejects.toThrow(
      `catalog corrupt: expected ${4 * 28} bytes, got ${BYTE_LENGTH}`,
    );
  });

  it("throws when the manifest is missing (non-OK response)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL): Promise<Response> => {
        const url = String(input);
        if (url.endsWith("/manifest.json")) {
          return { ok: false, status: 404 } as unknown as Response;
        }
        throw new Error(`unexpected fetch ${url}`);
      }),
    );
    await expect(loadStarCatalog("/catalog")).rejects.toThrow(
      "catalog manifest missing or invalid",
    );
  });

  it("throws when the manifest is not valid JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL): Promise<Response> => {
        const url = String(input);
        if (url.endsWith("/manifest.json")) {
          return {
            ok: true,
            status: 200,
            json: async () => {
              throw new SyntaxError("Unexpected token");
            },
          } as unknown as Response;
        }
        throw new Error(`unexpected fetch ${url}`);
      }),
    );
    await expect(loadStarCatalog("/catalog")).rejects.toThrow(
      "catalog manifest missing or invalid",
    );
  });

  it("throws 'catalog corrupt' when manifest field order breaks the pipeline contract", async () => {
    installFetch({
      manifest: { ...MANIFEST, fields: ["decDeg", "raDeg", "distPc", "mag", "bv", "pmRaMasYr", "pmDecMasYr"] },
    });
    await expect(loadStarCatalog("/catalog")).rejects.toThrow(/catalog corrupt/);
  });

  it("throws 'catalog corrupt' when recordSizeBytes ≠ 28", async () => {
    installFetch({ manifest: { ...MANIFEST, recordSizeBytes: 32 } });
    await expect(loadStarCatalog("/catalog")).rejects.toThrow(/catalog corrupt/);
  });

  it("rejects when stars.bin has no readable body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL): Promise<Response> => {
        const url = String(input);
        if (url.endsWith("/manifest.json")) return jsonResponse(MANIFEST);
        if (url.endsWith("/stars.bin")) {
          return { ok: true, status: 200, headers: new Headers(), body: null } as unknown as Response;
        }
        throw new Error(`unexpected fetch ${url}`);
      }),
    );
    await expect(loadStarCatalog("/catalog")).rejects.toThrow(/no readable body/);
  });
});
