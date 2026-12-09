import { mapPayload } from "./map-payload";
import type { IngestionPayload, ScraperReport } from "./model";
import { normalizeNotice } from "./normalize";
import { parseSyntheticNotices } from "./parse";
import { buildReport } from "./report";
import { noticeIdentity, validateNotice } from "./validate";

export function extractProperties(
  html: string,
  now: Date = new Date(),
): { payloads: IngestionPayload[]; report: ScraperReport } {
  if (!Number.isFinite(now.getTime())) throw new Error("The verification clock is invalid.");

  const rows = parseSyntheticNotices(html).map(normalizeNotice).map((record) => ({
    record,
    issues: validateNotice(record, now),
  }));
  const groups = new Map<string, (typeof rows)[number][]>();

  for (const row of rows) {
    const key = noticeIdentity(row.record);
    if (key === null) {
      row.issues.add("invalidRecords");
      continue;
    }
    const group = groups.get(key);
    if (group) {
      row.issues.add("duplicateRecords");
      group.push(row);
    } else {
      groups.set(key, [row]);
    }
  }

  for (const group of groups.values()) {
    const first = JSON.stringify(group[0].record);
    if (group.some(({ record }) => JSON.stringify(record) !== first)) {
      for (const row of group) row.issues.add("conflictingRecords");
    }
  }

  const observedOn = now.toISOString().slice(0, 10);
  return {
    payloads: rows.filter(({ issues }) => issues.size === 0)
      .map(({ record }) => mapPayload(record, observedOn)),
    report: buildReport(1, rows.map(({ issues }) => issues)),
  };
}
