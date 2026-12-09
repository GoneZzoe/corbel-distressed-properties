import type { IngestionPayload, NormalizedProperty } from "./model";
import { hasPositiveTaxArrears } from "./validate";

const UNKNOWN_BEDS: IngestionPayload["beds"] = "unknown";

function buildDistressedNotes(record: NormalizedProperty, observedOn: string): string {
  const evidence = [];
  if (record.explicitlyTaxSale) evidence.push("explicit tax-sale notice");
  if (hasPositiveTaxArrears(record)) evidence.push("published positive delinquent tax balance");
  const date = record.publishedOn ? `Published: ${record.publishedOn}` : `Observed (UTC): ${observedOn}`;
  return `Evidence: ${evidence.join("; ")}. Issuer: ${record.municipality}. Notice: ${record.noticeRef}. ${date}. Price is the advertised minimum tender in CAD.`;
}

export function mapPayload(record: NormalizedProperty, observedOn: string): IngestionPayload {
  if (record.civicAddress === null || record.minimumTender.kind !== "valid" || record.deadlineAt === null) {
    throw new Error("A validated civic address, minimum tender, and deadline are required.");
  }

  return {
    source: "synthetic_ontario_tax_sale",
    source_url: record.sourceUrl,
    notice_ref: record.noticeRef,
    source_item_ref: record.itemRef,
    parcel_refs: record.parcelRefs,
    civic_address: record.civicAddress,
    municipality: record.municipality,
    province: "ON",
    published_on: record.publishedOn,
    tender_deadline_at: record.deadlineAt,
    price: record.minimumTender.cents / 100,
    currency: "CAD",
    beds: UNKNOWN_BEDS,
    distressed_notes: buildDistressedNotes(record, observedOn),
    delinquent_tax_balance: record.taxArrears.kind === "valid" ? record.taxArrears.cents / 100 : null,
    distressed_score: null,
    ...(record.explicitlyTaxSale ? {
      pre_foreclosure_signals: [{
        type: "tax_sale",
        source_url: record.sourceUrl,
        observed_at: observedOn,
      }],
    } : {}),
  };
}
