import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { POST } from "@/app/api/ingest/distressed/route";

const { connect, poolQuery, clientQuery, release } = vi.hoisted(() => ({
  connect: vi.fn(),
  poolQuery: vi.fn(),
  clientQuery: vi.fn(),
  release: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("pg", () => ({
  Pool: class {
    connect = connect;
    query = poolQuery;
  },
}));

const source = "synthetic_route";
const key = Buffer.alloc(32, 7).toString("base64url");
const wrongKey = Buffer.alloc(32, 8).toString("base64url");
const keyId = "e285f650-f078-4c85-a7fe-8c8e3737cc85";
const id = "5a648175-4419-4425-9aad-96855502da87";
const property = {
  source_id: "synthetic-0001",
  title: "Synthetic tender",
  location: "Fiction Borough, ON",
  address: "10 Storybook Street",
  city: "Fiction Borough",
  state: "ON",
  price: 100_000,
  beds: "unknown",
};

const created = { source_id: property.source_id, status: "created", reason: "new_property" };
const skipped = { source_id: property.source_id, status: "skipped", reason: "unchanged" };
const insertProperty = expect.stringContaining("insert into public.properties");
const findProperty = expect.stringContaining("for update of p");
const insertAudit = expect.stringContaining("insert into public.ingestion_requests");

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("INGEST_DATABASE_URL", "postgresql://synthetic/unused");
  connect.mockResolvedValue({ query: clientQuery, release });
});

afterEach(() => vi.unstubAllEnvs());

async function post(secret: string | null, properties: unknown[] = [property], dryRun = false) {
  const response = await POST(new Request("http://localhost/api/ingest/distressed", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(secret === null ? {} : { Authorization: `Bearer ${secret}` }),
    },
    body: JSON.stringify({ source, dry_run: dryRun, properties }),
  }));
  return { response, body: await response.json() };
}

function allowKeyLookup() {
  poolQuery.mockResolvedValueOnce({ rows: [{ id: keyId, source, revoked: false }] });
}

function newPropertyResults() {
  clientQuery
    .mockResolvedValueOnce({ command: "BEGIN" })
    .mockResolvedValueOnce({ rows: [{ id }] });
}

function expectUnauthorized(response: Response, body: unknown) {
  expect(response.status).toBe(401);
  expect(response.headers.get("WWW-Authenticate")).toBe("Bearer");
  expect(body).toEqual({ request_id: expect.any(String), error: "unauthorized" });
  expect(connect).not.toHaveBeenCalled();
  expect(clientQuery).not.toHaveBeenCalled();
}

test("POST rejects a missing API key before opening a property transaction", async () => {
  const { response, body } = await post(null);

  expectUnauthorized(response, body);
  expect(poolQuery).toHaveBeenCalledExactlyOnceWith(insertAudit, [
    body.request_id, null, null, null, "unauthorized", 0, 0, 0, 0,
  ]);
});

test("POST rejects an unknown API key after looking up its hash", async () => {
  poolQuery.mockResolvedValueOnce({ rows: [] });

  const { response, body } = await post(wrongKey);

  expectUnauthorized(response, body);
  expect(poolQuery).toHaveBeenCalledTimes(2);
  expect(poolQuery).toHaveBeenNthCalledWith(1, expect.stringContaining("where key_hash = $1"), [
    createHash("sha256").update(wrongKey).digest(),
  ]);
  expect(poolQuery).toHaveBeenNthCalledWith(2, insertAudit, [
    body.request_id, null, null, null, "unauthorized", 0, 0, 0, 0,
  ]);
});

test("POST commits valid items from a mixed batch and audits ordered rejections", async () => {
  allowKeyLookup();
  newPropertyResults();
  clientQuery.mockResolvedValueOnce({ command: "INSERT" }).mockResolvedValueOnce({ command: "COMMIT" });

  const { response, body } = await post(key, [
    { ...property, source_id: 17 },
    property,
    { ...property, source_id: "synthetic-forbidden", approval_status: "approved" },
  ]);

  expect(response.status).toBe(200);
  expect(body.results).toEqual([
    { source_id: null, status: "rejected", reason: "invalid_property" },
    created,
    { source_id: "synthetic-forbidden", status: "rejected", reason: "invalid_property" },
  ]);
  expect(body.counts).toEqual({ created: 1, updated: 0, skipped: 0, rejected: 2 });
  expect(clientQuery).toHaveBeenCalledTimes(4);
  expect(clientQuery).toHaveBeenNthCalledWith(2, insertProperty, [
    JSON.stringify({ ...property, source }), expect.any(String),
  ]);
  expect(clientQuery).toHaveBeenNthCalledWith(3, insertAudit, [
    body.request_id, source, keyId, false, "committed", 1, 0, 0, 2,
  ]);
  expect(clientQuery).toHaveBeenNthCalledWith(4, "commit");
});

test("POST skips the same batch on its second submission", async () => {
  allowKeyLookup();
  allowKeyLookup();
  newPropertyResults();
  clientQuery
    .mockResolvedValueOnce({ command: "INSERT" })
    .mockResolvedValueOnce({ command: "COMMIT" })
    .mockResolvedValueOnce({ command: "BEGIN" })
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [{
      id, same_source: true, source_match: true, address_match: true, stored_source_id: property.source_id,
      same_facts: true, same_display: true, distressed_notes: null,
    }] })
    .mockResolvedValueOnce({ command: "INSERT" })
    .mockResolvedValueOnce({ command: "COMMIT" });

  const first = await post(key);
  const second = await post(key);

  expect(first.response.status).toBe(200);
  expect(first.body.results).toEqual([created]);
  expect(second.response.status).toBe(200);
  expect(second.body.results).toEqual([skipped]);
  expect(second.body.request_id).not.toBe(first.body.request_id);
  expect(clientQuery).toHaveBeenCalledTimes(9);
  expect(clientQuery).toHaveBeenNthCalledWith(3, insertAudit, [
    first.body.request_id, source, keyId, false, "committed", 1, 0, 0, 0,
  ]);
  expect(clientQuery).toHaveBeenNthCalledWith(4, "commit");
  expect(clientQuery).toHaveBeenNthCalledWith(7, findProperty, [JSON.stringify({ ...property, source })]);
  expect(clientQuery).toHaveBeenNthCalledWith(8, insertAudit, [
    second.body.request_id, source, keyId, false, "committed", 0, 0, 1, 0,
  ]);
  expect(clientQuery).toHaveBeenNthCalledWith(9, "commit");
});

test("POST dry-run rolls back the property write before recording its prediction", async () => {
  allowKeyLookup();
  newPropertyResults();
  clientQuery.mockResolvedValueOnce({ command: "ROLLBACK" });

  const { response, body } = await post(key, [property], true);

  expect(response.status).toBe(200);
  expect(body.dry_run).toBe(true);
  expect(body.results).toEqual([created]);
  expect(body.counts).toEqual({ created: 1, updated: 0, skipped: 0, rejected: 0 });
  expect(clientQuery).toHaveBeenCalledTimes(3);
  expect(clientQuery).toHaveBeenNthCalledWith(2, insertProperty, [
    JSON.stringify({ ...property, source }), expect.any(String),
  ]);
  expect(clientQuery).toHaveBeenNthCalledWith(3, "rollback");
  expect(clientQuery).not.toHaveBeenCalledWith("commit");
  expect(poolQuery).toHaveBeenNthCalledWith(2, insertAudit, [
    body.request_id, source, keyId, true, "predicted", 1, 0, 0, 0,
  ]);
  expect(clientQuery.mock.invocationCallOrder[2]).toBeLessThan(poolQuery.mock.invocationCallOrder[1]);
});
