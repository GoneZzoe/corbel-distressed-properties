import { load } from "cheerio";
import type { ExtractedNotice } from "./model";

const fields = [
  "address", "minimumTender", "taxArrears", "assessedValue", "finalSalePrice",
] as const;

function unexpectedStructure(): never {
  throw new Error("Unexpected synthetic tax-sale HTML structure (expected version 1).");
}

export function parseSyntheticNotices(html: string): ExtractedNotice[] {
  const $ = load(html, { onParseError: unexpectedStructure });
  const root = $('body > main[data-format="synthetic-tax-sale-v1"]');
  const sections = root.children();
  if (root.length !== 1 || sections.length === 0 || !sections.toArray().every(
    (section) => $(section).is("section[data-source-url][data-deadline][data-status]"),
  )) {
    unexpectedStructure();
  }

  return sections.toArray().flatMap((section) => {
    const notice = $(section);
    const articles = notice.children();
    if (articles.length === 0 || !articles.toArray().every(
      (item) => $(item).is("article"),
    )) {
      unexpectedStructure();
    }

    return articles.toArray().map((article) => {
      const item = $(article);
      const children = item.children();
      if (!children.length || item.contents().toArray().some(
        (node) => node.type === "text" && node.data.trim() !== "",
      )) {
        unexpectedStructure();
      }
      const knownFields = new Set(fields);
      for (const child of children.toArray()) {
        const node = $(child);
        const field = node.attr("data-field") as (typeof fields)[number];
        if (!node.is("span") || !knownFields.delete(field) || node.children().length) {
          unexpectedStructure();
        }
      }

      const data = Object.fromEntries(
        fields.map((field) => [field, item.children(`span[data-field="${field}"]`).text()]),
      ) as Pick<ExtractedNotice, (typeof fields)[number]>;

      const parcelRefs = item.attr("data-parcel-refs")?.trim();
      return {
        ...data,
        sourceUrl: notice.attr("data-source-url")!,
        noticeRef: notice.attr("data-notice-ref") ?? "",
        itemRef: item.attr("data-item-ref") ?? "",
        municipality: notice.attr("data-municipality") ?? "",
        parcelRefs: parcelRefs ? parcelRefs.split(",") : [],
        publishedOn: notice.attr("data-published-on") ?? "",
        deadline: notice.attr("data-deadline")!,
        status: notice.attr("data-status")!,
        explicitlyTaxSale: notice.attr("data-sale-type") === "tax_sale",
      };
    });
  });
}
