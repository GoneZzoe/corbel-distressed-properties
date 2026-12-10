import { ingestBatchSchema, ingestPropertySchema, type IngestBatch } from "../src/lib/ingestion-schema";
import type { IngestionPayload } from "./model";
import { noticeSourceId } from "./validate";

export function mapIngestRequest(payloads: readonly IngestionPayload[], dryRun: boolean): IngestBatch {
  ingestBatchSchema.shape.properties.parse(payloads);
  const source = payloads[0]?.source;
  if (!source || payloads.some((payload) => payload.source !== source)) {
    throw new Error("An ingestion request requires payloads from one source.");
  }

  return {
    source,
    dry_run: dryRun,
    properties: payloads.map((payload) => ingestPropertySchema.parse({
      source_id: noticeSourceId(payload.municipality, payload.notice_ref, payload.source_item_ref),
      source_url: payload.source_url,
      title: payload.civic_address,
      location: `${payload.municipality}, ${payload.province}`,
      address: payload.civic_address,
      city: payload.municipality,
      state: payload.province,
      price: payload.price,
      beds: payload.beds,
      tender_deadline_at: payload.tender_deadline_at,
      distressed_notes: payload.distressed_notes,
      delinquent_tax_balance: payload.delinquent_tax_balance,
      pre_foreclosure_signals: payload.pre_foreclosure_signals,
    })),
  };
}
