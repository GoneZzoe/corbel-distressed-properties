import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import { ingestBatchSchema, ingestPropertySchema, sourceIdSchema, sourceSchema } from "@/lib/ingestion-schema";
import { ingestOneInTransaction, withIngestTransaction, type IngestOneResult } from "./ingest-one";

type ItemResult = {
  source_id: string | null;
  status: IngestOneResult["status"];
  reason: IngestOneResult["reason"] | "invalid_property";
};
type Counts = Record<ItemResult["status"], number>;
type AuditResult = "committed" | "predicted" | "unauthorized" | "forbidden" | "invalid_request" | "server_error";

interface Audit {
  requestId: string;
  source: string | null;
  keyId: string | null;
  dryRun: boolean | null;
}

interface ApiKey {
  id: string;
  source: string;
  revoked: boolean;
}

let pool: Pool | undefined;

function getPool(): Pool {
  const connectionString = process.env.INGEST_DATABASE_URL;
  if (!connectionString) throw new Error("INGEST_DATABASE_URL is required.");
  return pool ??= new Pool({
    connectionString,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 15_000,
    idle_in_transaction_session_timeout: 20_000,
  });
}

function countResults(results: ItemResult[]): Counts {
  const counts = { created: 0, updated: 0, skipped: 0, rejected: 0 };
  for (const result of results) counts[result.status]++;
  return counts;
}

async function writeAudit(
  db: Pool | PoolClient,
  audit: Audit,
  result: AuditResult,
  counts = countResults([]),
): Promise<void> {
  await db.query(
    `insert into public.ingestion_requests
      (request_id, source, key_id, dry_run, result, created_count, updated_count, skipped_count, rejected_count)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [audit.requestId, audit.source, audit.keyId, audit.dryRun, result,
      counts.created, counts.updated, counts.skipped, counts.rejected],
  );
}

async function findApiKey(db: Pool, header: string | null): Promise<ApiKey | undefined> {
  const match = header?.match(/^Bearer ([A-Za-z0-9_-]{43})$/i);
  if (!match) return undefined;
  const hash = createHash("sha256").update(match[1]).digest();
  const { rows } = await db.query<ApiKey>(
    "select id, source, revoked_at is not null as revoked from public.ingestion_api_keys where key_hash = $1",
    [hash],
  );
  return rows[0];
}

function field(value: unknown, key: string): unknown {
  return value !== null && typeof value === "object" && Object.hasOwn(value, key)
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

async function processItems(client: PoolClient, source: string, properties: unknown[]): Promise<ItemResult[]> {
  const results: ItemResult[] = [];
  for (const item of properties) {
    const parsed = ingestPropertySchema.safeParse(item);
    if (!parsed.success) {
      const sourceId = sourceIdSchema.safeParse(field(item, "source_id"));
      results.push({ source_id: sourceId.data ?? null, status: "rejected", reason: "invalid_property" });
      continue;
    }
    const { status, reason } = await ingestOneInTransaction(client, { ...parsed.data, source });
    results.push({ source_id: parsed.data.source_id ?? null, status, reason });
  }
  return results;
}

export async function handleIngestBatch(request: Request): Promise<Response> {
  const audit: Audit = { requestId: randomUUID(), source: null, keyId: null, dryRun: null };
  const error = (status: number, code: AuditResult) => Response.json(
    { request_id: audit.requestId, error: code },
    { status, headers: status === 401 ? { "WWW-Authenticate": "Bearer" } : undefined },
  );
  let db: Pool | undefined;
  try {
    db = getPool();
    const key = await findApiKey(db, request.headers.get("authorization"));
    audit.keyId = key?.id ?? null;
    audit.source = key?.source ?? null;
    if (!key || key.revoked) {
      await writeAudit(db, audit, "unauthorized");
      return error(401, "unauthorized");
    }

    const body: unknown = await request.json().catch(() => undefined);
    const requestedSource = sourceSchema.safeParse(field(body, "source"));
    const dryRun = field(body, "dry_run");
    if (typeof dryRun === "boolean") audit.dryRun = dryRun;
    if (requestedSource.success && requestedSource.data !== key.source) {
      await writeAudit(db, audit, "forbidden");
      return error(403, "forbidden");
    }

    const batch = ingestBatchSchema.safeParse(body);
    if (!batch.success) {
      await writeAudit(db, audit, "invalid_request");
      return error(400, "invalid_request");
    }

    const { source, dry_run, properties } = batch.data;
    const outcome = await withIngestTransaction(db, dry_run, async (client) => {
      const results = await processItems(client, source, properties);
      const counts = countResults(results);
      if (!dry_run) await writeAudit(client, audit, "committed", counts);
      return { results, counts };
    });
    if (dry_run) await writeAudit(db, audit, "predicted", outcome.counts);
    return Response.json({ request_id: audit.requestId, dry_run, ...outcome });
  } catch {
    // A database outage can also prevent the failure audit. Never expose provisional item results.
    if (db) await writeAudit(db, audit, "server_error").catch(() => undefined);
    return error(500, "server_error");
  }
}
