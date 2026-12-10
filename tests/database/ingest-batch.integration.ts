import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { Pool } from "pg";
import { mapIngestRequest } from "../../scraper/map-request";
import { extractProperties } from "../../scraper/pipeline";

const socket = process.env.CORBEL_TEST_PG_SOCKET;
assert.ok(typeof socket === "string" && socket.startsWith("/tmp/corbel-pg-"),
  "Run this suite with the disposable PostgreSQL runner.");
const database = "batch_ingest";
const db = new Pool({ host: socket, database, user: "postgres", port: 5432 });
const fixture = readFileSync(new URL("../fixtures/synthetic-tax-sale.html", import.meta.url), "utf8");
const { payloads } = extractProperties(fixture, new Date("2026-12-08T18:00:00Z"));
const request = mapIngestRequest([payloads[0], payloads[0]], false);
const [property] = request.properties;
const key = Buffer.alloc(32, 1).toString("base64url");
const revokedKey = Buffer.alloc(32, 2).toString("base64url");
const unknownKey = Buffer.alloc(32, 3).toString("base64url");
let keyId: string;
let revokedKeyId: string;
let next: ChildProcess | undefined;
let nextOutput = "";
let endpoint: string;

async function registerKey(secret: string, revokedAt: Date | null) {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.ingestion_api_keys (source, key_hash, revoked_at) values ($1, $2, $3) returning id",
    [request.source, createHash("sha256").update(secret).digest(), revokedAt],
  );
  return rows[0].id;
}

before(async () => {
  keyId = await registerKey(key, null);
  revokedKeyId = await registerKey(revokedKey, new Date());
  const url = new URL(`postgresql://postgres@localhost/${database}`);
  url.searchParams.set("host", socket);
  next = spawn(process.execPath, [
    "node_modules/next/dist/bin/next", "dev", "--webpack", "--hostname", "127.0.0.1", "--port", "0",
  ], {
    detached: true,
    env: { ...process.env, INGEST_DATABASE_URL: url.href, NEXT_TELEMETRY_DISABLED: "1", NO_COLOR: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const server = next;
  endpoint = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Next.js startup timed out.\n${nextOutput}`)), 25_000);
    server.once("error", (error) => { clearTimeout(timer); reject(error); });
    server.once("exit", (code) => { clearTimeout(timer); reject(new Error(`Next.js exited (${code}).\n${nextOutput}`)); });
    const onOutput = (chunk: Buffer) => {
      nextOutput += chunk.toString();
      const url = nextOutput.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (url) {
        clearTimeout(timer);
        resolve(`${url[0]}/api/ingest/distressed`);
      }
    };
    server.stdout?.on("data", onOutput);
    server.stderr?.on("data", onOutput);
  });
});

after(async () => {
  if (next?.pid && next.exitCode === null && next.signalCode === null) {
    const exited = once(next, "exit");
    process.kill(-next.pid, "SIGTERM");
    await exited;
  }
  await db.end();
  for (const secret of [key, revokedKey, unknownKey]) assert.ok(!nextOutput.includes(secret), "A key reached server logs.");
  assert.ok(!nextOutput.includes("synthetic-untrusted-request-marker"), "The request body reached server logs.");
});

async function post(body: unknown, secret: string | null = key) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(secret === null ? {} : { Authorization: `Bearer ${secret}` }),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25_000),
  });
  return { status: response.status, body: await response.json() };
}

async function propertyCount() {
  const { rows } = await db.query<{ count: number }>("select count(*)::int as count from public.properties");
  return rows[0].count;
}

function counts(created = 0, updated = 0, skipped = 0, rejected = 0) {
  return { created, updated, skipped, rejected };
}

async function assertAudit(
  requestId: string,
  expected: { source: string | null; key_id: string | null; dry_run: boolean | null; result: string },
  tally = counts(),
) {
  const { rows } = await db.query(
    `select source, key_id, dry_run, result, created_count, updated_count, skipped_count, rejected_count
     from public.ingestion_requests where request_id = $1`,
    [requestId],
  );
  assert.deepEqual(rows, [{
    ...expected, created_count: tally.created, updated_count: tally.updated,
    skipped_count: tally.skipped, rejected_count: tally.rejected,
  }]);
}

const item = (status: string, reason: string, source_id = property.source_id) => ({ source_id, status, reason });

test("offline scraper payload duplicated in dry-run, first real submission, and repeat", async () => {
  assert.equal(await propertyCount(), 0);
  assert.equal((await db.query("select 1 from public.ingestion_requests")).rowCount, 0);
  const skipped = item("skipped", "unchanged");
  const created = item("created", "new_property");
  const runs = [
    { dryRun: true, result: "predicted", results: [created, skipped], tally: counts(1, 0, 1), rows: 0 },
    { dryRun: false, result: "committed", results: [created, skipped], tally: counts(1, 0, 1), rows: 1 },
    { dryRun: false, result: "committed", results: [skipped, skipped], tally: counts(0, 0, 2), rows: 1 },
  ];

  for (const [index, run] of runs.entries()) {
    const response = await post({ ...request, dry_run: run.dryRun });
    assert.equal(response.status, 200);
    assert.deepEqual(response.body.results, run.results);
    assert.deepEqual(response.body.counts, run.tally);
    assert.equal(response.body.dry_run, run.dryRun);
    assert.equal(await propertyCount(), run.rows);
    await assertAudit(response.body.request_id, {
      source: request.source, key_id: keyId, dry_run: run.dryRun, result: run.result,
    }, run.tally);
    assert.equal((await db.query("select 1 from public.ingestion_requests")).rowCount, index + 1);
    console.log(JSON.stringify({ http: response.status, dryRun: run.dryRun, result: run.result,
      results: run.results, propertyRows: run.rows, auditCounts: run.tally }));
  }

  const { rows } = await db.query(
    "select approval_status, is_private, visibility_level, distressed_score, tender_deadline_at from public.properties",
  );
  assert.deepEqual(rows, [{
    approval_status: "pending", is_private: true, visibility_level: "realtor_only",
    distressed_score: null, tender_deadline_at: new Date(payloads[0].tender_deadline_at),
  }]);
});

test("missing, unknown and revoked keys return 401, and a source mismatch returns 403", async () => {
  for (const input of [
    { secret: null, keyId: null, source: null },
    { secret: unknownKey, keyId: null, source: null },
    { secret: revokedKey, keyId: revokedKeyId, source: request.source },
  ]) {
    const response = await post(request, input.secret);
    assert.equal(response.status, 401);
    assert.equal(response.body.error, "unauthorized");
    await assertAudit(response.body.request_id, {
      source: input.source, key_id: input.keyId, dry_run: null, result: "unauthorized",
    });
  }
  const response = await post({ ...request, source: "other_source" });
  assert.equal(response.status, 403);
  assert.equal(response.body.error, "forbidden");
  await assertAudit(response.body.request_id, {
    source: request.source, key_id: keyId, dry_run: false, result: "forbidden",
  });
  assert.equal(await propertyCount(), 1);
});

test("100 items are processed, while 101 reject the envelope with no item results", async () => {
  const accepted = await post({ ...request, properties: Array(100).fill(property) });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.results.length, 100);
  assert.ok(accepted.body.results.every((result: { status: string }) => result.status === "skipped"));
  await assertAudit(accepted.body.request_id, {
    source: request.source, key_id: keyId, dry_run: false, result: "committed",
  }, counts(0, 0, 100));

  const rejected = await post({ ...request, properties: Array(101).fill(property) });
  assert.equal(rejected.status, 400);
  assert.equal(rejected.body.error, "invalid_request");
  assert.equal(rejected.body.results, undefined);
  await assertAudit(rejected.body.request_id, {
    source: request.source, key_id: keyId, dry_run: false, result: "invalid_request",
  });
  assert.equal(await propertyCount(), 1);
});

test("invalid and privileged fields reject only their items and preserve result order", async () => {
  const nextProperty = { ...property, source_id: "synthetic-mixed", address: "901 Storybook Street" };
  const response = await post({
    ...request,
    properties: [
      { ...property, price: "synthetic-untrusted-request-marker" },
      { ...property, source_id: 123 },
      { ...property, approval_status: "approved" },
      { ...property, is_private: false },
      { ...property, visibility_level: "public" },
      nextProperty,
      { ...nextProperty, price: nextProperty.price + 1, tender_deadline_at: undefined },
      { ...nextProperty, tender_deadline_at: "2099-02-01T15:00:00-05:00", price: nextProperty.price + 1 },
      null,
    ],
  });
  const tally = counts(1, 1, 1, 6);
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.counts, tally);
  assert.deepEqual(response.body.results, [
    item("rejected", "invalid_property"),
    item("rejected", "invalid_property", null),
    item("rejected", "invalid_property"),
    item("rejected", "invalid_property"),
    item("rejected", "invalid_property"),
    item("created", "new_property", nextProperty.source_id),
    item("updated", "business_fields_changed", nextProperty.source_id),
    item("skipped", "unchanged", nextProperty.source_id),
    item("rejected", "invalid_property", null),
  ]);
  await assertAudit(response.body.request_id, {
    source: request.source, key_id: keyId, dry_run: false, result: "committed",
  }, tally);
  assert.equal(await propertyCount(), 2);
});

test("a deferred commit failure rolls back every property and the success audit", async () => {
  await db.query(`
    create function public.fail_synthetic_ingest_commit() returns trigger language plpgsql as $$
    begin
      raise exception 'synthetic commit failure';
    end;
    $$;
    create constraint trigger fail_synthetic_ingest_commit after insert on public.properties
      deferrable initially deferred for each row
      when (new.address = '903 Storybook Street')
      execute function public.fail_synthetic_ingest_commit();
  `);
  try {
    const response = await post({
      ...request,
      properties: [
        { ...property, price: property.price + 1 },
        { ...property, source_id: "synthetic-rollback", address: "903 Storybook Street" },
      ],
    });
    assert.equal(response.status, 500);
    assert.deepEqual(response.body, { request_id: response.body.request_id, error: "server_error" });
    assert.equal(await propertyCount(), 2);
    const { rows } = await db.query(
      "select price from public.properties where market_metrics ->> 'source_id' = $1", [property.source_id],
    );
    assert.equal(Number(rows[0].price), property.price);
    await assertAudit(response.body.request_id, {
      source: request.source, key_id: keyId, dry_run: false, result: "server_error",
    });
  } finally {
    await db.query("drop trigger fail_synthetic_ingest_commit on public.properties; drop function public.fail_synthetic_ingest_commit()");
  }
});
