import assert from "node:assert/strict";
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { promisify } from "node:util";
import { Pool } from "pg";
import { mapIngestRequest } from "../../scraper/map-request";
import { extractProperties } from "../../scraper/pipeline";
import { ingestOne } from "../../src/server/ingest-one";
import { listVisibleProperties } from "../../src/server/property-review";

const run = promisify(execFile);
const socket = process.env.CORBEL_TEST_PG_SOCKET;
assert.ok(typeof socket === "string" && socket.startsWith("/tmp/corbel-pg-"));
const database = "realtor_review";
const db = new Pool({ host: socket, database, user: "postgres", port: 5432 });
const connection = new URL(`postgresql://postgres@localhost/${database}`);
connection.searchParams.set("host", socket);
const realtorPassword = "synthetic-realtor-test-only";
const viewerPassword = "synthetic-viewer-test-only";
const auth = (username: string, password: string) => `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
const realtor = auth("realtor", realtorPassword);
const viewer = auth("viewer", viewerPassword);
const html = readFileSync(new URL("../fixtures/synthetic-tax-sale.html", import.meta.url), "utf8");
const { payloads } = extractProperties(html, new Date("2026-12-08T18:00:00Z"));
const { source, properties: [property] } = mapIngestRequest([payloads[0]], false);

let server: ChildProcess | undefined;
let endpoint: string;

before(async () => {
  server = spawn(process.execPath, [
    "node_modules/next/dist/bin/next", "dev", "--webpack", "--hostname", "127.0.0.1", "--port", "0",
  ], {
    detached: true,
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1", NO_COLOR: "1",
      REALTOR_DATABASE_URL: connection.href,
      REALTOR_DEMO_REALTOR_PASSWORD: realtorPassword, REALTOR_DEMO_VIEWER_PASSWORD: viewerPassword },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const child = server;
  endpoint = await new Promise<string>((resolve, reject) => {
    let output = "";
    const timer = setTimeout(() => reject(new Error(`Next startup timed out.\n${output}`)), 25_000);
    child.once("error", (error) => { clearTimeout(timer); reject(error); });
    child.once("exit", (code) => { clearTimeout(timer); reject(new Error(`Next exited (${code}).\n${output}`)); });
    const collect = (chunk: Buffer) => {
      output += chunk.toString();
      const local = output.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if (local && output.includes("Ready")) {
        clearTimeout(timer);
        resolve(`${local}/realtor`);
      }
    };
    child.stdout?.on("data", collect);
    child.stderr?.on("data", collect);
  });
});

after(async () => {
  if (server?.pid && server.exitCode === null && server.signalCode === null) {
    const exit = once(server, "exit");
    process.kill(-server.pid, "SIGTERM");
    await exit;
  }
  await db.end();
});

async function review(...args: string[]) {
  return run("pnpm", ["--silent", "review:properties", ...args], {
    env: { ...process.env, APPROVAL_DATABASE_URL: connection.href },
    timeout: 10_000,
  });
}

async function page(authorization?: string, extra: Record<string, string> = {}) {
  const response = await fetch(endpoint, {
    headers: { ...(authorization ? { authorization } : {}), ...extra },
    signal: AbortSignal.timeout(25_000),
  });
  assert.match(response.headers.get("cache-control") ?? "", /\bno-store\b/);
  return { status: response.status, text: await response.text(), headers: response.headers };
}

async function assertVisibility(expected: boolean) {
  const res = await page(realtor);
  assert.equal(res.status, 200);
  assert.equal(res.text.includes(property.address), expected);
  if (!expected) assert.match(res.text, /No approved properties with a current tender deadline/);
  return res.text;
}

test("CLI and protected page enforce the complete review lifecycle", async () => {
  const input = { ...property, source };
  const created = await ingestOne(db, input);
  assert.equal(created.status, "created");
  const { id } = created;
  await assertVisibility(false);

  const pending = JSON.parse((await review("list")).stdout);
  assert.deepEqual(pending, [{ id, address: property.address, city: property.city, state: property.state }]);
  const first = JSON.parse((await review("view", id)).stdout);
  assert.equal(first.address, property.address);
  assert.equal(Number(first.minimum_tender_cad), property.price);
  assert.equal(first.evidence, property.distressed_notes);
  assert.equal(first.source_url, property.source_url);
  assert.equal(first.tender_deadline_at, property.tender_deadline_at);
  assert.ok(first.review_version);
  assert.match((await review("approve", id, first.review_version)).stdout, /Property approved/);
  const approvedHtml = await assertVisibility(true);
  for (const label of ["Synthetic data", "Minimum tender", "CAD", "Published tax arrears", "Tender deadline"]) {
    assert.ok(approvedHtml.includes(label), label);
  }

  for (const [authorization, expected] of [[undefined, 401], [viewer, 403]] as const) {
    for (const headers of [{ "x-role": "realtor" }, { RSC: "1", "x-role": "realtor" }]) {
      const response = await page(authorization, headers as Record<string, string>);
      assert.equal(response.status, expected);
      if (expected === 401) assert.match(response.headers.get("www-authenticate") ?? "", /^Basic /);
      for (const hidden of [property.address, property.source_url, property.distressed_notes, "Minimum tender"]) {
        assert.ok(hidden && !response.text.includes(hidden));
      }
    }
  }

  async function current() {
    const { rows } = await db.query("select approval_status, review_version from public.properties where id = $1", [id]);
    return rows[0];
  }

  assert.equal((await ingestOne(db, input)).status, "skipped");
  assert.deepEqual(await current(), { approval_status: "approved", review_version: first.review_version });
  await assertVisibility(true);

  assert.equal((await ingestOne(db, { ...input, price: input.price + 1 })).status, "updated");
  await assertVisibility(false);
  const revised = JSON.parse((await review("view", id)).stdout);
  assert.notEqual(revised.review_version, first.review_version);
  assert.equal(Number(revised.minimum_tender_cad), property.price + 1);
  await assert.rejects(review("approve", id, first.review_version), /view it again/);
  assert.deepEqual(await current(), { approval_status: "pending", review_version: revised.review_version });
  assert.match((await review("approve", id, revised.review_version)).stdout, /Property approved/);
  await assertVisibility(true);
  await assert.rejects(review("approve", id, revised.review_version), /no longer pending/);

  const deadline = new Date(first.tender_deadline_at);
  assert.deepEqual((await listVisibleProperties(db, new Date(deadline.getTime() - 1))).map((row) => row.id), [id]);
  assert.deepEqual(await listVisibleProperties(db, deadline), []);
  assert.deepEqual(await listVisibleProperties(db, new Date(deadline.getTime() + 1)), []);

  await db.query("update public.properties set property_status = 'inactive' where id = $1", [id]);
  await assertVisibility(false);
  await db.query("update public.properties set property_status = 'active', is_private = false where id = $1", [id]);
  await assertVisibility(false);
  await db.query("update public.properties set is_private = true, visibility_level = 'admin_only' where id = $1", [id]);
  await assertVisibility(false);
  await db.query("update public.properties set visibility_level = 'realtor_only', tender_deadline_at = null where id = $1", [id]);
  await assertVisibility(false);
  await db.query("update public.properties set tender_deadline_at = statement_timestamp() where id = $1", [id]);
  await assertVisibility(false);
  assert.equal((await current()).approval_status, "approved");
});
