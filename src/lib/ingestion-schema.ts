import { z } from "zod";

const text = (max: number) => z.string().min(1).max(max)
  .refine((value) => value.trim().length > 0 && value.isWellFormed() && !value.includes("\0"));
const sourceUrl = z.string().max(2048).regex(/^https?:\/\/[^\s\x00]+$/).refine((value) => value.isWellFormed());
const canadianProvinces = new Set([
  "ab", "bc", "mb", "nb", "nl", "ns", "nt", "nu", "on", "pe", "qc", "sk", "yt",
  "alberta", "british columbia", "manitoba", "new brunswick", "newfoundland and labrador",
  "nova scotia", "northwest territories", "nunavut", "ontario", "prince edward island",
  "quebec", "québec", "saskatchewan", "yukon",
]);

export const sourceSchema = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
export const sourceIdSchema = text(512).refine((value) => value === value.trim() && !/[\r\n]/.test(value));

const signal = z.strictObject({
  type: text(100),
  source_url: sourceUrl,
  observed_at: z.iso.date().refine((value) => !value.startsWith("0000-")),
});

const deadline = z.iso.datetime({ offset: true }).refine((value) =>
  !value.startsWith("0000-") && !/[+-](?:1[6-9]|2[0-3]):\d{2}$/.test(value) && Number.isFinite(Date.parse(value)),
);

export const ingestPropertySchema = z.strictObject({
  source_id: sourceIdSchema.nullish(),
  source_url: sourceUrl.nullish(),
  title: text(512),
  location: text(512),
  address: text(512),
  city: text(256),
  state: text(100).refine((value) =>
    canadianProvinces.has(value.replace(/[ \t\n\r\f\v]+/g, " ").replace(/^ | $/g, "").toLowerCase()),
  ),
  price: z.number().positive(),
  beds: text(100),
  zip: text(32).nullish(),
  latitude: z.number().min(-90).max(90).nullish(),
  longitude: z.number().min(-180).max(180).nullish(),
  area: z.int().positive().max(2_147_483_647).nullish(),
  distressed_notes: text(4096).nullish(),
  delinquent_tax_balance: z.number().nonnegative().nullish(),
  pre_foreclosure_signals: z.array(signal.extend({ type: z.enum(["tax_sale", "power_of_sale"]) })).max(100).nullish(),
  utility_shutoff_indicators: z.array(signal).max(100).nullish(),
  vacancy_score: z.number().min(0).max(100).nullish(),
  tender_deadline_at: deadline.nullish(),
});

export const ingestBatchSchema = z.strictObject({
  source: sourceSchema,
  dry_run: z.boolean(),
  properties: z.array(z.unknown()).min(1).max(100),
});

export type IngestProperty = z.infer<typeof ingestPropertySchema>;
export type IngestBatch = Omit<z.infer<typeof ingestBatchSchema>, "properties"> & { properties: IngestProperty[] };
