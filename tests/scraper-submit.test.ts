import { fileURLToPath } from "node:url";
import { afterEach, expect, test, vi } from "vitest";
import { ingestBatchSchema, ingestPropertySchema } from "../src/lib/ingestion-schema";
import { submitFixture } from "../scraper/submit";

const fixture = fileURLToPath(new URL("./fixtures/synthetic-tax-sale.html", import.meta.url));
const key = Buffer.alloc(32, 19).toString("base64url");

afterEach(() => vi.unstubAllGlobals());

test("submits mapped synthetic properties to the loopback API with the supplied bearer key", async () => {
  const reply = { results: [] };
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json(reply));
  vi.stubGlobal("fetch", fetch);

  expect(await submitFixture(fixture, 3100, key)).toEqual({ http_status: 200, response: reply });
  expect(fetch).toHaveBeenCalledExactlyOnceWith("http://127.0.0.1:3100/api/ingest/distressed", expect.objectContaining({
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    redirect: "error",
  }));
  const options = fetch.mock.calls[0][1];
  const body = ingestBatchSchema.parse(JSON.parse(String(options?.body)));
  expect(body.source).toBe("synthetic_ontario_tax_sale");
  expect(body.dry_run).toBe(false);
  expect(body.properties.map((row) => ingestPropertySchema.parse(row))).toEqual(expect.arrayContaining([
    expect.objectContaining({ source_id: '["imaginary township","SYN-FUTURE-A","0001"]',
      address: "12 Fiction Lantern Lane", tender_deadline_at: "2099-02-01T20:00:00.000Z" }),
  ]));
});

test("does not send a request without a valid key or expose a failed response body", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response(key, { status: 401 }));
  vi.stubGlobal("fetch", fetch);

  await expect(submitFixture(fixture, 3000, undefined)).rejects.toThrow("INGEST_API_KEY");
  expect(fetch).not.toHaveBeenCalled();
  expect(await submitFixture(fixture, 3000, key)).toEqual({ http_status: 401 });
});
