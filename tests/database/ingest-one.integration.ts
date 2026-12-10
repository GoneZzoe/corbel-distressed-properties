import assert from "node:assert/strict";
import { after, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { Pool } from "pg";
import { ingestOne, type ValidatedIngestRecord } from "../../src/server/ingest-one";

const socket = process.env.CORBEL_TEST_PG_SOCKET;
assert.ok(socket?.startsWith("/tmp/corbel-pg-"), "Run this suite with the disposable PostgreSQL runner.");

function pool(application_name: string) {
  return new Pool({
    host: socket,
    port: 5432,
    database: "postgres",
    user: "postgres",
    max: 1,
    application_name,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 12_000,
    idle_in_transaction_session_timeout: 15_000,
  });
}

const admin = pool("ingest-test-admin");
after(async () => admin.end());

function record(n: number, overrides: Partial<ValidatedIngestRecord> = {}): ValidatedIngestRecord {
  return {
    source: "synthetic-ingest",
    source_id: String(n).padStart(6, "0"),
    source_url: "https://gazette.example/notices/synthetic-ingest",
    address: `${n} Storybook Street`,
    city: "Fiction Borough",
    state: "ON",
    title: `Synthetic property ${n}`,
    location: "Fiction Borough, ON",
    price: 140000.25,
    beds: "unknown",
    ...overrides,
  };
}

function note(issuer: string, ref: string, date: string) {
  return `Evidence: explicit tax-sale notice. Issuer: ${issuer}. Notice: ${ref}. Observed (UTC): ${date}. Price is the advertised minimum tender in CAD.`;
}

async function create(input: ValidatedIngestRecord) {
  const result = await ingestOne(admin, input);
  assert.equal(result.status, "created");
  return result.id;
}

async function approve(id: string) {
  await admin.query("update public.properties set approval_status = 'approved' where id = $1", [id]);
}

async function snapshot(id: string) {
  const { rows } = await admin.query<{ snapshot: string }>(
    "select to_jsonb(p)::text as snapshot from public.properties p where id = $1", [id],
  );
  assert.ok(rows[0]);
  return rows[0].snapshot;
}

test("A: unchanged notice skips and preserves approval and display address", async () => {
  const input = record(701, { address: "Unit 101, 701 Storybook Street" });
  const id = await create(input);
  await approve(id);
  const before = await snapshot(id);
  assert.deepEqual(await ingestOne(admin, {
    ...input, address: " 701 STORYBOOK STREET #101 ", city: "fiction   borough", state: "Ontario",
  }), { status: "skipped", id, reason: "unchanged" });
  assert.equal(await snapshot(id), before);
});

test("B: changed price updates and returns the existing row to pending", async () => {
  const input = record(702);
  const id = await create(input);
  await approve(id);
  await admin.query("update public.properties set distressed_score = 42 where id = $1", [id]);
  assert.deepEqual(await ingestOne(admin, { ...input, price: 149999.99 }), {
    status: "updated", id, reason: "business_fields_changed",
  });
  const { rows } = await admin.query(
    "select price, approval_status, distressed_score from public.properties where id = $1", [id],
  );
  assert.deepEqual(rows, [{ price: "149999.99", approval_status: "pending", distressed_score: "42" }]);
});

test("C: a new property is created with server defaults and text source ID", async () => {
  const input = record(703);
  const id = await create(input);
  const { rows } = await admin.query(`
    select approval_status, is_private, visibility_level, property_status, distressed_score,
      market_metrics ->> 'source_id' as source_id
    from public.properties where id = $1
  `, [id]);
  assert.deepEqual(rows, [{
    approval_status: "pending", is_private: true, visibility_level: "realtor_only",
    property_status: "active", distressed_score: null, source_id: input.source_id,
  }]);
});

test("D: same source and address with another notice ID rejects without writes", async () => {
  const input = record(704);
  const id = await create(input);
  await approve(id);
  const before = await snapshot(id);
  assert.deepEqual(await ingestOne(admin, { ...input, source_id: "different-notice" }), {
    status: "rejected", reason: "unknown_notice_replacement",
  });
  assert.equal(await snapshot(id), before);
});

test("the tender deadline persists and changes approval only when its instant changes", async () => {
  const input = record(721);
  const id = await create({ ...input, tender_deadline_at: "2099-02-01T15:00:00-05:00" });

  async function deadlineAndApproval() {
    const { rows } = await admin.query(
      "select tender_deadline_at, approval_status from public.properties where id = $1", [id],
    );
    return rows[0];
  }

  assert.deepEqual(await deadlineAndApproval(), {
    tender_deadline_at: new Date("2099-02-01T20:00:00Z"), approval_status: "pending",
  });
  await approve(id);
  assert.deepEqual(await ingestOne(admin, { ...input, tender_deadline_at: "2099-02-02T20:00:00Z" }), {
    status: "updated", id, reason: "business_fields_changed",
  });
  assert.deepEqual(await deadlineAndApproval(), {
    tender_deadline_at: new Date("2099-02-02T20:00:00Z"), approval_status: "pending",
  });

  await approve(id);
  const before = await snapshot(id);
  assert.deepEqual(await ingestOne(admin, { ...input, tender_deadline_at: "2099-02-02T15:00:00-05:00" }), {
    status: "skipped", id, reason: "unchanged",
  });
  assert.deepEqual(await ingestOne(admin, input), { status: "skipped", id, reason: "unchanged" });
  assert.equal(await snapshot(id), before);

  assert.deepEqual(await ingestOne(admin, { ...input, price: input.price + 1 }), {
    status: "updated", id, reason: "business_fields_changed",
  });
  assert.deepEqual(await deadlineAndApproval(), {
    tender_deadline_at: new Date("2099-02-02T20:00:00Z"), approval_status: "pending",
  });
});

test("E: conflicting source and address identities reject and preserve both rows", async () => {
  const left = record(705);
  const right = record(706);
  const leftId = await create(left);
  const rightId = await create(right);
  await approve(leftId);
  await approve(rightId);
  const before = await Promise.all([snapshot(leftId), snapshot(rightId)]);
  assert.deepEqual(await ingestOne(admin, { ...left, address: right.address, price: 150000 }), {
    status: "rejected", reason: "identity_conflict",
  });
  assert.deepEqual(await Promise.all([snapshot(leftId), snapshot(rightId)]), before);
});

test("F: equivalent cross-source facts skip, conflicting facts reject, and original provenance survives", async () => {
  const input = record(707, { distressed_notes: note("Fiction Borough", "notice-a", "2026-12-08") });
  const id = await create(input);
  await approve(id);
  const before = await snapshot(id);
  const alternative = {
    ...input,
    source: "different-synthetic-source",
    source_id: "different-notice",
    source_url: "https://gazette.example/notices/alternative",
    title: "Alternate display title",
    distressed_notes: note("Imaginary Borough", "notice-b", "2026-12-09"),
  };
  assert.deepEqual(await ingestOne(admin, alternative), {
    status: "skipped", id, reason: "equivalent_cross_source",
  });
  assert.deepEqual(await ingestOne(admin, { ...alternative, delinquent_tax_balance: 75 }), {
    status: "rejected", reason: "cross_source_conflict",
  });
  assert.deepEqual(await ingestOne(admin, { ...alternative, distressed_notes: "Published evidence of disconnection." }), {
    status: "rejected", reason: "cross_source_conflict",
  });
  assert.equal(await snapshot(id), before);
});

test("re-observation across UTC days preserves the approved row, while a business note change updates", async () => {
  const signal = {
    type: "tax_sale" as const, source_url: "https://gazette.example/notices/reobserved", observed_at: "2026-12-08",
  };
  const input = record(708, {
    distressed_notes: note("Fiction Borough", "reobserved", signal.observed_at),
    pre_foreclosure_signals: [signal],
  });
  const id = await create(input);
  await approve(id);
  const before = await snapshot(id);
  const reobserved = {
    ...input,
    distressed_notes: note("Fiction Borough", "reobserved", "2026-12-09"),
    pre_foreclosure_signals: [{ ...signal, observed_at: "2026-12-09" }],
  };
  assert.deepEqual(await ingestOne(admin, reobserved), { status: "skipped", id, reason: "unchanged" });
  assert.equal(await snapshot(id), before);
  assert.equal((await ingestOne(admin, {
    ...reobserved, distressed_notes: "The published notice now states the building is vacant.",
  })).status, "updated");
  assert.equal((await admin.query("select approval_status from public.properties where id = $1", [id])).rows[0].approval_status, "pending");
});

test("addresses with identical generated slugs can both be created", async () => {
  const left = await create(record(709, { city: "Fiction Point" }));
  const right = await create(record(709, { city: "Fiction-Point", source_id: "other-slug-notice" }));
  assert.notEqual(left, right);
  const { rows } = await admin.query(
    "select slug from public.properties where id in ($1, $2) order by slug", [left, right],
  );
  assert.deepEqual(rows, [{ slug: "709-storybook-street-fiction-point-on" }, { slug: "709-storybook-street-fiction-point-on-2" }]);
});

async function waitForBlockedOn(observer: Pool, applicationName: string, blocker: number) {
  const end = performance.now() + 8_000;
  do {
    const { rows } = await observer.query<{ blocked: boolean }>(`
      select exists (
        select 1 from pg_stat_activity
        where application_name = $1 and $2::int = any(pg_blocking_pids(pid))
      ) as blocked
    `, [applicationName, blocker]);
    if (rows[0].blocked) return;
    await delay(20);
  } while (performance.now() < end);
  assert.fail(`${applicationName} did not wait on the expected backend`);
}

test("two independent connections ingest the same new property as created and skipped", async () => {
  const first = pool("ingest-test-first");
  const second = pool("ingest-test-second");
  const gate = await admin.connect();
  const input = record(710);
  const pending: ReturnType<typeof ingestOne>[] = [];
  try {
    await gate.query(`
      create function public.synthetic_commit_gate() returns trigger language plpgsql as $$
      begin
        perform pg_advisory_xact_lock(710);
        return new;
      end;
      $$;
      create constraint trigger synthetic_commit_gate after insert on public.properties
      deferrable initially deferred for each row
      when (new.slug = '710-storybook-street-fiction-borough-on')
      execute function public.synthetic_commit_gate();
    `);
    await gate.query("select pg_advisory_lock(710)");
    const firstPid = (await first.query("select pg_backend_pid() as pid")).rows[0].pid as number;
    const secondPid = (await second.query("select pg_backend_pid() as pid")).rows[0].pid as number;
    assert.notEqual(firstPid, secondPid);
    let firstSettled = false;
    const a = ingestOne(first, input);
    pending.push(a);
    void a.then(() => { firstSettled = true; }, () => { firstSettled = true; });
    // Use a separate observer pool because the one-slot admin connection owns the gate.
    const observer = pool("ingest-test-observer");
    try {
      const gatePid = (await gate.query("select pg_backend_pid() as pid")).rows[0].pid as number;
      await waitForBlockedOn(observer, "ingest-test-first", gatePid);
      assert.equal(firstSettled, false, "A returned success before its commit completed");
      const b = ingestOne(second, input);
      pending.push(b);
      void b.catch(() => {});
      await waitForBlockedOn(observer, "ingest-test-second", firstPid);
      await gate.query("select pg_advisory_unlock(710)");
      const [resultA, resultB] = await Promise.all([a, b]);
      assert.equal(resultA.status, "created");
      assert.deepEqual(resultB, { status: "skipped", id: resultA.id, reason: "unchanged" });
      const { rows } = await gate.query("select id from public.properties where address = $1", [input.address]);
      assert.deepEqual(rows, [{ id: resultA.id }]);
    } finally {
      await observer.end();
    }
  } finally {
    await gate.query("select pg_advisory_unlock_all()");
    await Promise.allSettled(pending);
    gate.release();
    await Promise.all([first.end(), second.end()]);
  }
});

test("a failed commit returns no success and leaves no row", async () => {
  await admin.query(`
    create function public.synthetic_fail_commit() returns trigger language plpgsql as $$
    begin
      raise exception 'synthetic commit failure';
    end;
    $$;
    create constraint trigger synthetic_fail_commit after insert on public.properties
    deferrable initially deferred for each row
    when (new.slug = '711-storybook-street-fiction-borough-on')
    execute function public.synthetic_fail_commit();
  `);
  const input = record(711);
  await assert.rejects(ingestOne(admin, input), /synthetic commit failure/);
  assert.equal((await admin.query("select id from public.properties where address = $1", [input.address])).rowCount, 0);
  await create(record(712));
});

test("a known source ID cannot move an existing record to a different canonical address", async () => {
  const input = record(713);
  const id = await create(input);
  const before = await snapshot(id);
  assert.deepEqual(await ingestOne(admin, { ...input, address: "813 Storybook Street" }), {
    status: "rejected", reason: "source_address_changed",
  });
  assert.equal(await snapshot(id), before);
});

test("address fallback can update two ID-less notices from one source, but cannot establish an ID replacement", async () => {
  const input = record(714, { source_id: null });
  const id = await create(input);
  const changed = { ...input, price: 150000 };
  assert.deepEqual(await ingestOne(admin, changed), {
    status: "updated", id, reason: "business_fields_changed",
  });
  const before = await snapshot(id);
  assert.deepEqual(await ingestOne(admin, { ...changed, source_id: "newly-supplied" }), {
    status: "rejected", reason: "unknown_notice_replacement",
  });
  assert.equal(await snapshot(id), before);
});
