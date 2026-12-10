import { parseArgs } from "node:util";
import { mapIngestRequest } from "./map-request";
import { extractProperties } from "./pipeline";
import { readLocalHtml } from "./source";

export async function submitFixture(input: string, port: number, key: string | undefined) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Choose a local port from 1 to 65535.");
  }
  if (!key || !/^[A-Za-z0-9_-]{43}$/.test(key)) {
    throw new Error("Set INGEST_API_KEY to the synthetic source key.");
  }

  const { payloads } = extractProperties(await readLocalHtml(input));
  const batch = mapIngestRequest(payloads, false);
  const response = await fetch(`http://127.0.0.1:${port}/api/ingest/distressed`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(batch),
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) return { http_status: response.status };
  return { http_status: response.status, response: await response.json() as unknown };
}

async function main() {
  const { values } = parseArgs({ options: {
    input: { type: "string" },
    port: { type: "string", default: "3000" },
  } });
  if (!values.input) {
    console.error("Usage: pnpm scrape:submit --input <local-fixture> [--port <port>]");
    process.exitCode = 1;
    return;
  }
  if (!process.env.INGEST_API_KEY) {
    console.error("Set INGEST_API_KEY to the synthetic source key.");
    process.exitCode = 1;
    return;
  }

  const result = await submitFixture(values.input, Number(values.port), process.env.INGEST_API_KEY);
  console.log(JSON.stringify(result, null, 2));
  if (result.http_status !== 200) process.exitCode = 1;
}

if (import.meta.main) {
  main().catch(() => {
    console.error("Unable to submit the synthetic fixture. Check the input, loopback server, port, and configured key.");
    process.exitCode = 1;
  });
}
