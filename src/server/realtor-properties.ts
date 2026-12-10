import "server-only";
import { headers } from "next/headers";
import { Pool } from "pg";
import { listVisibleProperties } from "./property-review";
import { demoRole } from "./realtor-auth";

let reader: Pool | undefined;

export async function readRealtorProperties() {
  if (demoRole((await headers()).get("authorization")) !== "realtor") return null;

  const connectionString = process.env.REALTOR_DATABASE_URL;
  if (!connectionString) throw new Error("REALTOR_DATABASE_URL is required.");
  reader ??= new Pool({ connectionString, connectionTimeoutMillis: 5_000, statement_timeout: 10_000 });
  return listVisibleProperties(reader);
}
