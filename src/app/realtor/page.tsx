import type { Metadata } from "next";
import { readRealtorProperties } from "@/server/realtor-properties";

export const metadata: Metadata = { title: "Distressed properties | Corbel" };
export const dynamic = "force-dynamic";

const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD", currencyDisplay: "code" });
const date = new Intl.DateTimeFormat("en-CA", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

function sourceLink(value: string | null): string | undefined {
  const url = value ? URL.parse(value) : null;
  if (url && (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) {
    return url.href;
  }
}

export default async function RealtorPage() {
  const properties = await readRealtorProperties();
  if (properties === null) return <main className="p-8">Realtor access is required.</main>;

  return (
    <main className="min-h-screen bg-[#f4f5ef] text-[#182720]">
      <header className="border-b border-[#d6dfd5] bg-[#102c23] text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5 sm:px-10">
          <span className="text-2xl font-semibold tracking-tight">Corbel</span>
          <span className="text-sm text-[#cbddd0]">Realtor dashboard</span>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-6 py-10 sm:px-10 sm:py-14">
        <h1 className="font-serif text-4xl tracking-tight sm:text-5xl">Distressed properties</h1>
        {properties.length === 0 ? (
          <p className="mt-8 rounded-xl border border-[#d6dfd5] bg-white p-7 text-[#44584b]">
            No approved properties with a current tender deadline.
          </p>
        ) : (
          <ul className="mt-8 grid gap-5">
            {properties.map((property) => {
              const href = sourceLink(property.source_url);
              const deadline = property.tender_deadline_at;
              return (
                <li key={property.id} className="rounded-xl border border-[#d6dfd5] bg-white p-6 sm:p-8">
                  <article>
                    <div className="flex flex-wrap justify-between gap-5">
                      <div>
                        {property.source.startsWith("synthetic_") && (
                          <p className="mb-2 text-sm font-semibold text-[#405c4b]">Synthetic data</p>
                        )}
                        <h2 className="text-2xl font-semibold tracking-tight">{property.address}</h2>
                        <p className="mt-1 text-[#44584b]">{property.city}, {property.state}</p>
                      </div>
                      <div className="rounded-lg bg-[#e8f1e9] px-4 py-3">
                        <p className="text-sm font-medium text-[#405c4b]">Minimum tender</p>
                        <p className="mt-1 text-xl font-semibold">{money.format(property.minimum_tender_cad)}</p>
                      </div>
                    </div>
                    <dl className="mt-6 grid gap-5 border-t border-[#d6dfd5] pt-5 text-sm sm:grid-cols-3">
                      <div>
                        <dt className="font-semibold">Tender deadline</dt>
                        <dd className="mt-1 text-[#44584b]">
                          <time dateTime={deadline.toISOString()}>{date.format(deadline)} UTC</time>
                        </dd>
                      </div>
                      <div>
                        <dt className="font-semibold">Published tax arrears</dt>
                        <dd className="mt-1 text-[#44584b]">{property.delinquent_tax_balance_cad === null
                          ? "Unreported" : money.format(property.delinquent_tax_balance_cad)}</dd>
                      </div>
                      <div>
                        <dt className="font-semibold">Source</dt>
                        <dd className="mt-1 break-words text-[#44584b]">{href
                          ? <a className="underline underline-offset-4" href={href} rel="noreferrer">{new URL(href).hostname}</a>
                          : property.source}</dd>
                      </div>
                    </dl>
                    <h3 className="mt-5 text-sm font-semibold">Evidence</h3>
                    <p className="mt-1 max-w-3xl text-sm leading-relaxed text-[#44584b]">
                      {property.evidence ?? "No evidence summary recorded."}
                    </p>
                  </article>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
