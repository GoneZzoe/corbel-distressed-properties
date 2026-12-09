export interface ExtractedNotice {
  sourceUrl: string;
  noticeRef: string;
  itemRef: string;
  municipality: string;
  parcelRefs: string[];
  address: string;
  minimumTender: string;
  taxArrears: string;
  assessedValue: string;
  finalSalePrice: string;
  publishedOn: string;
  deadline: string;
  status: string;
  explicitlyTaxSale: boolean;
}

export type Money = { kind: "missing" | "invalid" } | { kind: "valid"; cents: number };

export interface NormalizedProperty {
  sourceUrl: string;
  noticeRef: string;
  itemRef: string;
  municipality: string;
  parcelRefs: string[];
  civicAddress: string | null;
  minimumTender: Money;
  taxArrears: Money;
  assessedValue: Money;
  finalSalePrice: Money;
  publishedOn: string | null;
  deadlineAt: string | null;
  status: string;
  explicitlyTaxSale: boolean;
}

export interface IngestionPayload {
  source: "synthetic_ontario_tax_sale";
  source_url: string;
  notice_ref: string;
  source_item_ref: string;
  parcel_refs: string[];
  civic_address: string;
  municipality: string;
  province: "ON";
  published_on: string | null;
  tender_deadline_at: string;
  price: number;
  currency: "CAD";
  beds: "unknown";
  distressed_notes: string;
  delinquent_tax_balance: number | null;
  distressed_score: null;
  pre_foreclosure_signals?: {
    type: "tax_sale";
    source_url: string;
    observed_at: string;
  }[];
}

export interface ScraperReport {
  pagesRead: number;
  recordsFound: number;
  missingAddresses: number;
  missingPrices: number;
  invalidPrices: number;
  invalidRecords: number;
  duplicateRecords: number;
  conflictingRecords: number;
  expiredNotices: number;
  withdrawnNotices: number;
  unverifiedNotices: number;
  missingDistressEvidence: number;
  eligibleRecords: number;
  excludedRecords: number;
}

export type Exclusion = Exclude<keyof ScraperReport,
  "pagesRead" | "recordsFound" | "eligibleRecords" | "excludedRecords">;
