import { z } from "zod";
import type { Exclusion, NormalizedProperty } from "./model";

const reference = z.string().regex(/^[A-Za-z0-9-]{1,80}$/);
const deadlineSchema = z.iso.datetime({ offset: true, precision: 0 });
const metadata = z.object({
  sourceUrl: z.string().regex(/^https:\/\/gazette\.example\/[a-z0-9/-]+$/),
  noticeRef: reference,
  itemRef: reference,
  municipality: z.string().regex(/^[A-Za-z][A-Za-z .'-]{0,99}$/),
  parcelRefs: z.array(reference).min(1).refine((refs) => new Set(refs).size === refs.length),
  publishedOn: z.iso.date().nullable(),
  deadline: deadlineSchema,
  status: z.enum(["scheduled", "withdrawn", "unverified"]),
});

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
  if (!metadata.safeParse(record).success || optionalAmounts.some(
    (amount) => amount.kind === "invalid" || (amount.kind === "valid" && amount.cents < 0),
  )) {
    issues.add("invalidRecords");
  }

  if (deadlineSchema.safeParse(record.deadline).success && Date.parse(record.deadline) <= now.getTime()) {
    issues.add("expiredNotices");
  }
  if (record.status === "withdrawn") issues.add("withdrawnNotices");
  if (record.status === "unverified") issues.add("unverifiedNotices");
  return issues;
}
