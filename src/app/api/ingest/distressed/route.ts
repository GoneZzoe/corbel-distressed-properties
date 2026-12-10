import { handleIngestBatch } from "@/server/ingest-batch";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  return handleIngestBatch(request);
}
