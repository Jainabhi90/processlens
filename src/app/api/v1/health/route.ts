import { ENGINE_VERSION, SCHEMA_VERSION } from "@/contracts";
import { ok } from "@/server/http";

export const runtime = "nodejs";

export function GET() {
  return ok(
    { status: "ok" },
    {
      datasetId: null,
      schemaVersion: SCHEMA_VERSION,
      engineVersion: ENGINE_VERSION,
    },
  );
}
