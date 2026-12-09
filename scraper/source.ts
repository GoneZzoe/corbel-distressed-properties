import { readFile } from "node:fs/promises";

export async function readLocalHtml(path: string): Promise<string> {
  if (/^[a-z][a-z\d+.-]*:/i.test(path)) {
    throw new Error("Input must be a local file path.");
  }

  return readFile(path, "utf8");
}
