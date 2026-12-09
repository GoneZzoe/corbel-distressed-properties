import type { IngestionPayload, NormalizedProperty } from "./model";

const UNKNOWN_BEDS: IngestionPayload["beds"] = "unknown";
const MINIMUM_TENDER_NOTE = "Price is the advertised minimum tender in CAD.";

export function mapPayload(record: NormalizedProperty): IngestionPayload {
  if (record.civicAddress === null || record.minimumTender.kind !== "valid") {
    throw new Error("A validated civic address and minimum tender are required.");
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
    tender_deadline_at: new Date(record.deadline).toISOString(),
    price: record.minimumTender.cents / 100,
    currency: "CAD",
    beds: UNKNOWN_BEDS,
    distressed_notes: MINIMUM_TENDER_NOTE,
    delinquent_tax_balance: record.taxArrears.kind === "valid" ? record.taxArrears.cents / 100 : null,
    distressed_score: null,
  };
}
