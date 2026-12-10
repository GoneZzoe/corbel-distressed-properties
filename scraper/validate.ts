import { z } from "zod";
import type { Exclusion, NormalizedProperty } from "./model";

const reference = z.string().regex(/^[A-Za-z0-9-]{1,80}$/);
const identity = z.object({
  noticeRef: reference,
  itemRef: reference,
  municipality: z.string().regex(/^[A-Za-z][A-Za-z .'-]{0,99}$/),
  parcelRefs: z.array(reference).refine((refs) => new Set(refs).size === refs.length),
});
const metadata = z.object({
  sourceUrl: z.string().regex(/^https:\/\/gazette\.example\/[a-z0-9/-]+$/),
  publishedOn: z.iso.date().nullable(),
  status: z.enum(["scheduled", "withdrawn", "unverified"]),
});

export function noticeIdentity(record: NormalizedProperty): string | null {
  const result = identity.safeParse(record);
  if (!result.success) return null;
  const { municipality, noticeRef, itemRef } = result.data;
  return noticeSourceId(municipality, noticeRef, itemRef);
}

export function noticeSourceId(municipality: string, noticeRef: string, itemRef: string): string {
  return JSON.stringify([municipality.toLowerCase(), noticeRef, itemRef]);
}

export function hasPositiveTaxArrears(record: NormalizedProperty): boolean {
  return record.taxArrears.kind === "valid" && record.taxArrears.cents > 0;
}

export function hasDistressEvidence(record: NormalizedProperty): boolean {
  return record.explicitlyTaxSale || hasPositiveTaxArrears(record);
}

export function validateNotice(record: NormalizedProperty, now: Date): Set<Exclusion> {
  const issues = new Set<Exclusion>();
  if (!record.civicAddress) issues.add("missingAddresses");
  if (record.minimumTender.kind === "missing") issues.add("missingPrices");
  if (
    record.minimumTender.kind === "invalid" ||
    (record.minimumTender.kind === "valid" && record.minimumTender.cents <= 0)
  ) {
    issues.add("invalidPrices");
  }
  const optionalAmounts = [record.taxArrears, record.assessedValue, record.finalSalePrice];
  if (record.deadlineAt === null || !metadata.safeParse(record).success || optionalAmounts.some(
    (amount) => amount.kind === "invalid" || (amount.kind === "valid" && amount.cents < 0),
  )) {
    issues.add("invalidRecords");
  }

  if (record.deadlineAt !== null && Date.parse(record.deadlineAt) <= now.getTime()) {
    issues.add("expiredNotices");
  }
  if (record.status === "withdrawn") issues.add("withdrawnNotices");
  if (record.status === "unverified") issues.add("unverifiedNotices");
  if (!hasDistressEvidence(record)) issues.add("missingDistressEvidence");
  return issues;
}
