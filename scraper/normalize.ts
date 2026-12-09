import { z } from "zod";
import type { ExtractedNotice, Money, NormalizedProperty } from "./model";

// Below 2^52 cents, converting to decimal CAD keeps adjacent cent values distinct.
const maxCents = Math.floor(Number.MAX_SAFE_INTEGER / 2);
const deadlineSchema = z.iso.datetime({ offset: true, precision: 0 });

export function parseCad(raw: string): Money {
  const text = raw.trim();
  if (!text) return { kind: "missing" };

  const match = /^(-?)(?:CAD |\$)?(\d+|[1-9]\d{0,2}(?:,\d{3})+)(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return { kind: "invalid" };

  const [, sign, dollars, fraction = ""] = match;
  const cents = Number(dollars.replaceAll(",", "") + fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents > maxCents) return { kind: "invalid" };
  return { kind: "valid", cents: sign && cents !== 0 ? -cents : cents };
}

function normalizeCivicAddress(raw: string): string | null {
  const address = raw.trim().replace(/[ \t]+/g, " ");
  const withUnitPrefix = /^(?:unit|apt\.?|suite) ([A-Z0-9]+),? (.+)$/i.exec(address);
  const withUnitSuffix = /^(.+?)(?:,)? (?:(?:unit|apt\.?|suite) |#\s*)([A-Z0-9]+)$/i.exec(address);
  const street = withUnitPrefix?.[2] ?? withUnitSuffix?.[1] ?? address;
  const unit = withUnitPrefix?.[1] ?? withUnitSuffix?.[2];
  const civicPattern = /^[1-9]\d{0,5}[A-Z]? [A-Z][A-Z0-9.'’-]*(?: [A-Z][A-Z0-9.'’-]*)* (?:ST|STREET|RD|ROAD|AVE|AVENUE|DR|DRIVE|LN|LANE|CT|COURT|BLVD|BOULEVARD|WAY|CRES|CRESCENT|PL|PLACE|TRL|TRAIL)\.?(?: (?:N|S|E|W|NE|NW|SE|SW))?$/i;
  if (!civicPattern.test(street)) return null;
  return unit ? `${street}, Unit ${unit.toUpperCase()}` : street;
}

export function normalizeNotice(input: ExtractedNotice): NormalizedProperty {
  const deadline = deadlineSchema.safeParse(input.deadline.trim());
  return {
    sourceUrl: input.sourceUrl.trim(),
    noticeRef: input.noticeRef.trim(),
    itemRef: input.itemRef.trim(),
    municipality: input.municipality.trim(),
    parcelRefs: input.parcelRefs.map((ref) => ref.trim()).sort(),
    civicAddress: normalizeCivicAddress(input.address),
    minimumTender: parseCad(input.minimumTender),
    taxArrears: parseCad(input.taxArrears),
    assessedValue: parseCad(input.assessedValue),
    finalSalePrice: parseCad(input.finalSalePrice),
    publishedOn: input.publishedOn.trim() || null,
    deadlineAt: deadline.success ? new Date(deadline.data).toISOString() : null,
    status: input.status.trim(),
    explicitlyTaxSale: input.explicitlyTaxSale,
  };
}
