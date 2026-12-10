import "server-only";
import type { Pool } from "pg";

interface PropertyDetails {
  id: string;
  address: string;
  city: string;
  state: string;
  minimum_tender_cad: `${number}`;
  evidence: string | null;
  delinquent_tax_balance_cad: `${number}` | null;
  source: string;
  source_url: string | null;
  tender_deadline_at: Date | null;
}

type PendingProperty = PropertyDetails & { review_version: string };

const details = `
  id, address, city, state, price as minimum_tender_cad,
  distressed_notes as evidence, delinquent_tax_balance as delinquent_tax_balance_cad,
  market_metrics ->> 'source' as source, market_metrics ->> 'source_url' as source_url,
  tender_deadline_at
`;

export async function listPendingProperties(db: Pool) {
  const { rows } = await db.query<Pick<PendingProperty, "id" | "address" | "city" | "state">>(`
    select id, address, city, state from public.properties
    where approval_status = 'pending' order by city, address, id
  `);
  return rows;
}

export async function viewPendingProperty(db: Pool, id: string) {
  const { rows } = await db.query<PendingProperty>(`
    select ${details}, review_version from public.properties
    where id = $1 and approval_status = 'pending'
  `, [id]);
  return rows[0];
}

export async function approvePendingProperty(db: Pool, id: string, reviewedVersion: string) {
  const result = await db.query(`
    update public.properties set approval_status = 'approved'
    where id = $1 and review_version = $2 and approval_status = 'pending'
  `, [id, reviewedVersion]);
  return result.rowCount === 1;
}

export async function listVisibleProperties(db: Pool, asOf?: Date) {
  const { rows } = await db.query<PropertyDetails & { tender_deadline_at: Date }>(`
    select ${details} from public.properties
    where approval_status = 'approved'
      and property_status = 'active'
      and is_private and visibility_level = 'realtor_only'
      and tender_deadline_at > coalesce($1::timestamptz, statement_timestamp())
    order by tender_deadline_at, address, id
  `, [asOf ?? null]);
  return rows;
}
