import { link, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { extractProperties } from "./pipeline";
import { readLocalHtml } from "./source";

async function publishJson(path: string, json: string): Promise<void> {
  const target = resolve(path);
  const parent = dirname(target);
  await mkdir(parent, { recursive: true });
  const staging = await mkdtemp(join(parent, ".scrape-"));
  try {
    const file = join(staging, "output.json");
    await writeFile(file, json, { mode: 0o600 });
    await link(file, target);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

async function run(): Promise<void> {
  const { values } = parseArgs({
    options: {
      input: { type: "string" },
      output: { type: "string" },
      "dry-run": { type: "boolean" },
    },
  });

  const { input, output, "dry-run": dryRun } = values;
  if (!input || (!dryRun && !output)) {
    throw new Error("Usage: pnpm scrape --input <file> (--dry-run | --output <new-json-file>)");
  }

  const { payloads, report } = extractProperties(await readLocalHtml(input));
  if (!dryRun && output) {
    await publishJson(output, JSON.stringify(payloads, null, 2) + "\n");
  }
  console.log(JSON.stringify(report, null, 2));
}

run().catch((error: unknown) => {
  // OS and CLI errors may include file names or untrusted input text.
  const code = (error as NodeJS.ErrnoException | null)?.code;
  const message = error instanceof Error && !code ? error.message : "Unable to read input, parse arguments, or write a new output file.";
  console.error(`Scrape failed: ${message}`);
  process.exitCode = 1;
});
