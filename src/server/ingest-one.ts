import "server-only";
import type { Pool, PoolClient } from "pg";

interface Signal {
  type: string;
  source_url: string;
  observed_at: string;
}

export interface ValidatedIngestRecord {
  source: string;
  source_id?: string | null;
  source_url?: string | null;
  title: string;
  location: string;
  address: string;
  city: string;
  state: string;
  price: number;
  beds: string;
  zip?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  area?: number | null;
  distressed_notes?: string | null;
  delinquent_tax_balance?: number | null;
  pre_foreclosure_signals?: (Signal & { type: "tax_sale" | "power_of_sale" })[] | null;
  utility_shutoff_indicators?: Signal[] | null;
  vacancy_score?: number | null;
  tender_deadline_at?: string | null;
}

export type IngestOneResult =
  | { status: "created"; id: string; reason: "new_property" }
  | { status: "updated"; id: string; reason: "business_fields_changed" }
  | { status: "skipped"; id: string; reason: "unchanged" | "equivalent_cross_source" }
  | { status: "rejected"; reason:
      "identity_conflict" | "source_address_changed" | "unknown_notice_replacement" | "cross_source_conflict" };

const input = `
  with incoming as (
    select * from jsonb_to_record($1::jsonb) as payload(
      source text, source_id text, source_url text, title text, location text,
      address text, city text, state text, price numeric, beds text, zip text,
      latitude numeric, longitude numeric, area integer, distressed_notes text,
      delinquent_tax_balance numeric, pre_foreclosure_signals jsonb,
      utility_shutoff_indicators jsonb, vacancy_score numeric,
      tender_deadline_at timestamptz
    )
  )
`;

const factFields = [
  "price", "beds", "zip", "latitude", "longitude", "area", "delinquent_tax_balance", "vacancy_score",
];
const signalFields = ["pre_foreclosure_signals", "utility_shutoff_indicators"];
const updateFields = [...factFields, ...signalFields, "title", "location", "distressed_notes"];

const insertProperty = `
  ${input}
  insert into public.properties (${updateFields.join(", ")}, tender_deadline_at,
    address, city, state, slug, market_metrics)
  select ${updateFields.join(", ")}, tender_deadline_at, address, city, state, $2,
    jsonb_strip_nulls(jsonb_build_object('source', source, 'source_id', source_id, 'source_url', source_url))
  from incoming
  on conflict do nothing
  returning id
`;

const sameSource = `(p.market_metrics ->> 'source') collate "C" = i.source collate "C"`;
const sourceMatch = `(${sameSource} and i.source_id is not null
  and (p.market_metrics ->> 'source_id') collate "C" = i.source_id collate "C")`;
const addressMatch = `(
  public.property_identity_province(p.state) collate "C" = public.property_identity_province(i.state) collate "C"
  and public.property_identity_text(p.city) collate "C" = public.property_identity_text(i.city) collate "C"
  and public.property_identity_address(p.address) collate "C" = public.property_identity_address(i.address) collate "C"
)`;

function signalTypes(column: string) {
  return `array(select distinct signal ->> 'type' from jsonb_array_elements(${column}) as item(signal) order by 1)`;
}

const facts = (alias: string) => [
  ...factFields.map((field) => `${alias}.${field}`),
  ...signalFields.map((field) => signalTypes(`${alias}.${field}`)),
].join(", ");

const findMatches = `
  ${input}
  select p.id, ${sameSource} as same_source, ${sourceMatch} as source_match,
    ${addressMatch} as address_match, p.market_metrics ->> 'source_id' as stored_source_id,
    row(${facts("p")}) is not distinct from row(${facts("i")})
      and (i.tender_deadline_at is null or p.tender_deadline_at is not distinct from i.tender_deadline_at)
      as same_facts,
    row(p.title, p.location) is not distinct from row(i.title, i.location) as same_display,
    p.distressed_notes
  from public.properties as p cross join incoming as i
  where ${sourceMatch} or ${addressMatch}
  order by p.id
  for update of p
`;

const updateProperty = `
  ${input}
  update public.properties as p
  set ${updateFields.map((field) => `${field} = incoming.${field}`).join(", ")},
    tender_deadline_at = coalesce(incoming.tender_deadline_at, p.tender_deadline_at),
    approval_status = 'pending'
  from incoming
  where p.id = $2::uuid
`;

interface Match {
  id: string;
  same_source: boolean;
  source_match: boolean | null;
  address_match: boolean;
  stored_source_id: string | null;
  same_facts: boolean;
  same_display: boolean;
  distressed_notes: string | null;
}

const generatedNote = /^(Evidence: .+?\.) (Issuer: [A-Za-z .'-]+\. Notice: [A-Za-z0-9-]+\.) (Published:|Observed \(UTC\):) (\d{4}-\d{2}-\d{2})\. (Price is the advertised minimum tender in CAD\.)$/;

function noteForComparison(note: string | null, crossSource: boolean): string | null {
  const generated = note?.match(generatedNote);
  if (!generated) return note;
  const [, evidence, provenance, dateKind, date, price] = generated;
  if (crossSource) return `${evidence} ${price}`;
  if (dateKind === "Observed (UTC):") return `${evidence} ${provenance} ${price}`;
  return `${evidence} ${provenance} ${dateKind} ${date}. ${price}`;
}

function slugBase(record: ValidatedIngestRecord): string {
  return `${record.address}-${record.city}-${record.state}`
    .normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").slice(0, 120).replace(/^-+|-+$/g, "") || "property";
}

async function persist(client: PoolClient, record: ValidatedIngestRecord): Promise<IngestOneResult> {
  const payload = JSON.stringify(record);
  const base = slugBase(record);

  for (let suffix = 1; ; suffix++) {
    const slug = suffix === 1 ? base : `${base}-${suffix}`;
    const inserted = await client.query<{ id: string }>(insertProperty, [payload, slug]);
    if (inserted.rows[0]) return { status: "created", id: inserted.rows[0].id, reason: "new_property" };

    // READ COMMITTED takes a new snapshot after the unique index finishes waiting.
    const { rows } = await client.query<Match>(findMatches, [payload]);
    if (rows.length > 1) return { status: "rejected", reason: "identity_conflict" };
    const match = rows[0];
    if (!match) continue; // Only the slug collided, or the conflicting row disappeared.

    const { id } = match;
    if (!match.address_match) return { status: "rejected", reason: "source_address_changed" };
    if (!match.same_source) {
      const sameNotes = noteForComparison(match.distressed_notes, true) ===
        noteForComparison(record.distressed_notes ?? null, true);
      return match.same_facts && sameNotes
        ? { status: "skipped", id, reason: "equivalent_cross_source" }
        : { status: "rejected", reason: "cross_source_conflict" };
    }
    if (!match.source_match && (match.stored_source_id !== null || record.source_id != null)) {
      return { status: "rejected", reason: "unknown_notice_replacement" };
    }
    const sameNotes = noteForComparison(match.distressed_notes, false) ===
      noteForComparison(record.distressed_notes ?? null, false);
    if (match.same_facts && match.same_display && sameNotes) {
      return { status: "skipped", id, reason: "unchanged" };
    }

    await client.query(updateProperty, [payload, id]);
    return { status: "updated", id, reason: "business_fields_changed" };
  }
}

/** Persists one validated record using a server-owned pool and a single checked-out connection. */
export async function ingestOne(pool: Pool, record: ValidatedIngestRecord): Promise<IngestOneResult> {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query("begin isolation level read committed");
    const result = await persist(client, record);
    const commit = await client.query("commit");
    if (commit.command !== "COMMIT") throw new Error("The ingest transaction did not commit.");
    return result;
  } catch (error) {
    try {
      await client.query("rollback");
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    client.release(discard);
  }
}
