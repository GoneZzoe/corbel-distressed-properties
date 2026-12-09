import type { Exclusion, ScraperReport } from "./model";

export function buildReport(pagesRead: number, records: ReadonlySet<Exclusion>[]): ScraperReport {
  const report: ScraperReport = {
    pagesRead,
    recordsFound: records.length,
    missingAddresses: 0,
    missingPrices: 0,
    invalidPrices: 0,
    invalidRecords: 0,
    duplicateRecords: 0,
    conflictingRecords: 0,
    expiredNotices: 0,
    withdrawnNotices: 0,
    unverifiedNotices: 0,
    missingDistressEvidence: 0,
    eligibleRecords: 0,
    excludedRecords: 0,
  };

  for (const reasons of records) {
    if (reasons.size === 0) report.eligibleRecords++;
    else report.excludedRecords++;
    for (const reason of reasons) report[reason]++;
  }
  return report;
}
