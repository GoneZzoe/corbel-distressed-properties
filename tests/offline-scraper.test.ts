import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { normalizeNotice, parseCad } from "../scraper/normalize";
import { parseSyntheticNotices } from "../scraper/parse";
import { extractProperties } from "../scraper/pipeline";

const fixture = readFileSync(new URL("./fixtures/synthetic-tax-sale.html", import.meta.url), "utf8");
const now = new Date("2026-12-08T18:00:00Z");

describe("synthetic source parsing", () => {
  test("extracts separate municipality sections and preserves string identifiers", () => {
    const records = parseSyntheticNotices(fixture);
    expect(records).toHaveLength(13);
    expect(records[0]).toMatchObject({
      itemRef: "0001",
      municipality: "Imaginary Township",
      noticeRef: "SYN-FUTURE-A",
      minimumTender: "CAD 12,345.67",
    });
    expect(new Set(records.map((record) => record.municipality)).size).toBe(2);
  });

  test.each([
    ["removed version marker", fixture.replace("synthetic-tax-sale-v1", "synthetic-tax-sale-v2")],
    ["unexpected record element", fixture.replaceAll("article", "aside")],
    ["unknown field", fixture.replace('data-field="address"', 'data-field="different-field"')],
    ["duplicate field", fixture.replace('data-field="taxArrears"', 'data-field="address"')],
    ["empty source container", '<!doctype html><main data-format="synthetic-tax-sale-v1"></main>'],
    ["malformed HTML", fixture.replace("<!doctype html>", "")],
  ])("fails visibly for %s", (_label, html) => {
    expect(() => parseSyntheticNotices(html)).toThrow("Unexpected synthetic tax-sale HTML structure");
  });
});

describe("exact CAD parsing", () => {
  test.each([
    ["$12,345.67", 1234567],
    ["CAD 12.3", 1230],
    ["0001", 100],
    ["0.01", 1],
    ["0", 0],
    ["-$1.99", -199],
    ["45035996273704.95", 4503599627370495],
  ])("parses %s exactly", (input, cents) => {
    expect(parseCad(input)).toEqual({ kind: "valid", cents });
  });

  test.each(["1,00", "1.005", "1.", ".99", "1e3", "1 234", "USD 10", "10–20", "+10", "45035996273704.96"])(
    "rejects %s without rounding or guessing",
    (input) => expect(parseCad(input)).toEqual({ kind: "invalid" }),
  );

  test("distinguishes an empty value from malformed input", () => {
    expect(parseCad(" ")).toEqual({ kind: "missing" });
  });
});

describe("normalization and eligibility", () => {
  test("keeps missing fields distinct and separates financial concepts", () => {
    const [first, , missing] = parseSyntheticNotices(fixture);
    expect(normalizeNotice(first)).toMatchObject({
      minimumTender: { kind: "valid", cents: 1234567 },
      taxArrears: { kind: "valid", cents: 25009 },
      assessedValue: { kind: "valid", cents: 6000000 },
      finalSalePrice: { kind: "valid", cents: 1800000 },
    });
    expect(normalizeNotice(missing)).toMatchObject({
      civicAddress: null,
      minimumTender: { kind: "missing" },
      taxArrears: { kind: "missing" },
    });
  });

  test.each(["Lot B Concession X", "0 Fable Road", "Unassigned", "8 Fable Road / 10 Fable Road"])(
    "rejects ambiguous or absent civic address %s",
    (address) => {
      const [record] = parseSyntheticNotices(fixture);
      expect(normalizeNotice({ ...record, address }).civicAddress).toBeNull();
    },
  );

  test("keeps a bundled tender intact and only maps allowed payload fields", () => {
    const { payloads } = extractProperties(fixture, now);
    expect(payloads).toHaveLength(2);
    expect(payloads[0]).toEqual({
      source: "synthetic_ontario_tax_sale",
      source_url: "https://gazette.example/notices/future-a",
      notice_ref: "SYN-FUTURE-A",
      source_item_ref: "0001",
      parcel_refs: ["SYN-PARCEL-A"],
      civic_address: "12 Fiction Lantern Lane",
      municipality: "Imaginary Township",
      province: "ON",
      published_on: "2026-12-01",
      tender_deadline_at: "2099-02-01T20:00:00.000Z",
      price: 12345.67,
      currency: "CAD",
      beds: "unknown",
      distressed_notes: "Evidence: explicit tax-sale notice; published positive delinquent tax balance. Issuer: Imaginary Township. Notice: SYN-FUTURE-A. Published: 2026-12-01. Price is the advertised minimum tender in CAD.",
      delinquent_tax_balance: 250.09,
      distressed_score: null,
      pre_foreclosure_signals: [{
        type: "tax_sale",
        source_url: "https://gazette.example/notices/future-a",
        observed_at: "2026-12-08",
      }],
    });
    expect(payloads[1]).toMatchObject({
      parcel_refs: ["SYN-PARCEL-G", "SYN-PARCEL-H"],
      price: 8000.50,
      delinquent_tax_balance: null,
      distressed_notes: "Evidence: explicit tax-sale notice. Issuer: Imaginary Township. Notice: SYN-FUTURE-A. Published: 2026-12-01. Price is the advertised minimum tender in CAD.",
    });
  });

  test("emits the signal only from explicit notice evidence and dates the observation in UTC", () => {
    const observation = new Date("2026-12-07T19:30:00-05:00");
    const explicit = extractProperties(fixture, observation).payloads[0];
    expect(explicit.published_on).toBe("2026-12-01");
    expect(explicit.pre_foreclosure_signals?.[0].observed_at).toBe("2026-12-08");
    for (const attr of ["", 'data-sale-type="possible_tax_sale"']) {
      const unlabelled = fixture.replace('data-sale-type="tax_sale"', attr);
      const { payloads, report } = extractProperties(unlabelled, observation);
      expect(payloads).toHaveLength(1);
      expect(payloads[0]).toMatchObject({ delinquent_tax_balance: 250.09 });
      expect(payloads[0]).not.toHaveProperty("pre_foreclosure_signals");
      expect(report.missingDistressEvidence).toBe(11);
    }
  });

  test("notes identify tax arrears without claiming a tax sale and label an observation date", () => {
    const unlabelled = fixture.replace('data-sale-type="tax_sale"', "")
      .replace('data-published-on="2026-12-01"', "");
    const { payloads } = extractProperties(unlabelled, now);
    expect(payloads).toHaveLength(1);
    expect(payloads[0]).toMatchObject({
      published_on: null,
      distressed_notes: "Evidence: published positive delinquent tax balance. Issuer: Imaginary Township. Notice: SYN-FUTURE-A. Observed (UTC): 2026-12-08. Price is the advertised minimum tender in CAD.",
    });
  });

  test.each(["0.00", "-0.01", "unknown"])("treats %s arrears as no evidence without an explicit tax sale", (balance) => {
    const unlabelled = fixture.replace('data-sale-type="tax_sale"', "").replaceAll("250.09", balance);
    const { payloads, report } = extractProperties(unlabelled, now);
    expect(payloads).toEqual([]);
    expect(report.missingDistressEvidence).toBe(13);
  });

  test("checks before, at, and after the offset-adjusted deadline", () => {
    const deadline = new Date("2099-02-01T20:00:00Z");
    expect(extractProperties(fixture, new Date(deadline.getTime() - 1)).payloads).toHaveLength(2);
    const result = extractProperties(fixture, deadline);
    expect(result.payloads).toEqual([]);
    expect(result.report.expiredNotices).toBe(12);
    expect(extractProperties(fixture, new Date(deadline.getTime() + 1))).toEqual(result);
  });

  test("rejects impossible calendar dates and date-only deadlines", () => {
    const invalid = fixture.replace("2099-02-01T15:00:00-05:00", "2099-02-30T15:00:00-05:00")
      .replace("2099-03-01T15:00:00-05:00", "2099-03-01");
    const result = extractProperties(invalid, now);
    expect(result.report.invalidRecords).toBe(10);
    expect(result.report.expiredNotices).toBe(1);
    expect(result.payloads).toEqual([]);
  });

  test("keeps explicit units and their leading zeros through deduplication and mapping", () => {
    const units = fixture
      .replace(">12 Fiction Lantern Lane", ">Apt 001a, 12 Fiction Lantern Lane")
      .replace(">12 Fiction Lantern Lane", ">12 Fiction Lantern Lane #001A")
      .replace("44 Fiction Lantern Lane", "12 Fiction Lantern Lane, Suite 002");
    const { payloads, report } = extractProperties(units, now);
    expect(report).toMatchObject({ duplicateRecords: 1, conflictingRecords: 0 });
    expect(payloads.filter(({ municipality }) => municipality === "Imaginary Township")).toMatchObject([
      { civic_address: "12 Fiction Lantern Lane, Unit 001A", source_item_ref: "0001" },
      { civic_address: "12 Fiction Lantern Lane, Unit 002", source_item_ref: "0007" },
    ]);
  });

  test("does not coerce distinct numeric-looking notice item identifiers", () => {
    const distinct = fixture.replace('data-item-ref="0001" data-parcel-refs="SYN-PARCEL-A"', 'data-item-ref="1" data-parcel-refs="SYN-PARCEL-A"');
    const { payloads, report } = extractProperties(distinct, now);
    expect(report).toMatchObject({ duplicateRecords: 0, conflictingRecords: 0 });
    expect(payloads.slice(0, 2).map(({ source_item_ref }) => source_item_ref)).toEqual(["1", "0001"]);
  });

  test("does not group rows with missing identifiers or affect a fully identified row", () => {
    const incomplete = fixture
      .replace('data-item-ref="0002"', "")
      .replace('data-item-ref="0003"', 'data-item-ref=" "');
    const { payloads, report } = extractProperties(incomplete, now);
    expect(report).toMatchObject({ invalidRecords: 2, duplicateRecords: 1, conflictingRecords: 0 });
    expect(payloads[0].source_item_ref).toBe("0001");
    expect(payloads).toHaveLength(2);
  });

  test.each(["", 'data-parcel-refs=" "'])("accepts a uniquely identified notice with no parcel references (%j)", (attribute) => {
    const { payloads, report } = extractProperties(fixture.replace('data-parcel-refs="SYN-PARCEL-G,SYN-PARCEL-H"', attribute), now);
    expect(payloads[1]).toMatchObject({ source_item_ref: "0007", parcel_refs: [] });
    expect(report.invalidRecords).toBe(0);
  });

  test.each(["SYN-PARCEL-G,SYN-PARCEL-G", "SYN-PARCEL-G,", "SYN/PARCEL/G"])(
    "rejects malformed or duplicated supplied parcel references (%s)",
    (refs) => {
      const { payloads, report } = extractProperties(fixture.replace("SYN-PARCEL-G,SYN-PARCEL-H", refs), now);
      expect(payloads.map(({ source_item_ref }) => source_item_ref)).toEqual(["0001"]);
      expect(report.invalidRecords).toBe(1);
    },
  );

  test("preserves adjacent cent values at the JSON mapping limit", () => {
    const large = fixture.replace("CAD 12,345.67", "45035996273704.95")
      .replace("$12,345.67", "45035996273704.95")
      .replace("8,000.50", "45035996273704.94");
    const { payloads } = extractProperties(large, now);
    const prices = JSON.parse(JSON.stringify(payloads.map(({ price }) => price))) as number[];
    expect(prices.slice(0, 2).map((price) => parseCad(String(price)))).toEqual([
      { kind: "valid", cents: 4503599627370495 },
      { kind: "valid", cents: 4503599627370494 },
    ]);
  });

  test("does not confuse a relisted property with a duplicate and quarantines conflicting duplicates", () => {
    const conflicting = fixture.replace("$12,345.67", "$13,000.00");
    const result = extractProperties(conflicting, now);
    expect(result.report).toMatchObject({
      duplicateRecords: 1,
      conflictingRecords: 2,
      eligibleRecords: 1,
    });
    expect(result.payloads.every(({ notice_ref }) => notice_ref !== "SYN-PAST")).toBe(true);
  });

  test("counts overlapping exclusion reasons independently and excluded rows once", () => {
    const { report } = extractProperties(fixture, now);
    expect(report.recordsFound).toBe(report.eligibleRecords + report.excludedRecords);
    expect(report).toEqual({
      pagesRead: 1,
      recordsFound: 13,
      missingAddresses: 3,
      missingPrices: 1,
      invalidPrices: 3,
      invalidRecords: 0,
      duplicateRecords: 1,
      conflictingRecords: 0,
      expiredNotices: 1,
      withdrawnNotices: 1,
      unverifiedNotices: 1,
      missingDistressEvidence: 4,
      eligibleRecords: 2,
      excludedRecords: 11,
    });
  });
});
