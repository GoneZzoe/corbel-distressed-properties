import { spawnSync } from "node:child_process";
import { closeSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const root = fileURLToPath(new URL("../", import.meta.url));
const fixture = fileURLToPath(new URL("./fixtures/synthetic-tax-sale.html", import.meta.url));
const freezeClock = 'import { mock } from "node:test"; mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-08T00:30:00Z") });';
const clockOption = `--import=data:text/javascript,${encodeURIComponent(freezeClock)}`;

function runScrape(temp: string, args: string[]) {
  // Capture with regular files because some sandboxes block subprocess pipe sockets.
  const capture = mkdtempSync(join(tmpdir(), "offline-scraper-capture-"));
  const stdoutPath = join(capture, "stdout");
  const stderrPath = join(capture, "stderr");
  const stdout = openSync(stdoutPath, "w");
  const stderr = openSync(stderrPath, "w");
  try {
    const result = spawnSync("pnpm", ["scrape", ...args], {
      cwd: root,
      env: { ...process.env, TMPDIR: temp, NODE_OPTIONS: clockOption },
      stdio: ["ignore", stdout, stderr],
      timeout: 8_000,
    });
    if (result.error) throw result.error;
    return {
      status: result.status,
      stdout: readFileSync(stdoutPath, "utf8"),
      stderr: readFileSync(stderrPath, "utf8"),
    };
  } finally {
    closeSync(stdout);
    closeSync(stderr);
    rmSync(capture, { recursive: true, force: true });
  }
}

test("dry-run writes neither output nor tool cache and leaves the input unchanged", () => {
  const temp = mkdtempSync(join(tmpdir(), "offline-scraper-test-"));
  try {
    const original = readFileSync(fixture);
    const run = runScrape(temp, ["--input", fixture, "--output", join(temp, "nested/output.json"), "--dry-run"]);
    expect(run.stderr).not.toContain("Scrape failed");
    expect(run.status).toBe(0);
    expect(JSON.parse(run.stdout)).toMatchObject({ missingDistressEvidence: 4, eligibleRecords: 2, excludedRecords: 11 });
    expect(readdirSync(temp)).toEqual([]);
    expect(readFileSync(fixture)).toEqual(original);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}, 10_000);

test("writes payloads only to a new local file and never overwrites it", () => {
  const temp = mkdtempSync(join(tmpdir(), "offline-scraper-test-"));
  try {
    const output = join(temp, "nested/output.json");
    const args = ["--input", fixture, "--output", output];
    const run = runScrape(temp, args);
    expect(run.status).toBe(0);
    const original = readFileSync(output, "utf8");
    const payloads = JSON.parse(original);
    expect(payloads).toHaveLength(2);
    expect(payloads[0].pre_foreclosure_signals[0].observed_at).toBe("2026-12-08");
    expect(readdirSync(join(temp, "nested"))).toEqual(["output.json"]);
    expect(runScrape(temp, args).status).toBe(1);
    expect(readFileSync(output, "utf8")).toBe(original);
    expect(readdirSync(join(temp, "nested"))).toEqual(["output.json"]);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}, 10_000);

test("reports malformed input visibly and rejects URL inputs", () => {
  const temp = mkdtempSync(join(tmpdir(), "offline-scraper-test-"));
  try {
    const malformed = join(temp, "changed.html");
    writeFileSync(malformed, "<!doctype html><main>SYNTHETIC-RAW-CONTENT</main>");
    const badPage = runScrape(temp, ["--input", malformed, "--output", join(temp, "output.json")]);
    expect(badPage.status).toBe(1);
    expect(badPage.stderr).toContain("Unexpected synthetic tax-sale HTML structure");
    expect(badPage.stdout + badPage.stderr).not.toContain("SYNTHETIC-RAW-CONTENT");
    const remote = runScrape(temp, ["--input", "https://gazette.example/notices/demo", "--dry-run"]);
    expect(remote.status).toBe(1);
    expect(remote.stderr).toContain("Input must be a local file path.");
    expect(readdirSync(temp)).toEqual(["changed.html"]);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}, 10_000);
