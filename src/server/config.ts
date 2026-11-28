import { resolve } from "node:path";
import { z } from "zod";

const envSchema = z.object({
  DATA_DIR: z.string().min(1).default(".data"),
  MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(10).default(10),
  MAX_EVENT_ROWS: z.coerce.number().int().min(1).max(50000).default(50000),
  MAX_EXPANDED_MB: z.coerce.number().int().min(1).max(200).default(100),
  MAX_ARCHIVE_ENTRIES: z.coerce.number().int().min(1).max(10000).default(2000),
});
export function serverConfig(env: Record<string, string | undefined> = process.env) {
  const config = envSchema.parse(env);
  return {
    dataDir: resolve(config.DATA_DIR),
    maxUploadBytes: Math.min(config.MAX_UPLOAD_MB, env.VERCEL ? 4 : 10) * 1024 * 1024,
    maxEventRows: config.MAX_EVENT_ROWS,
    maxExpandedBytes: config.MAX_EXPANDED_MB * 1024 * 1024,
    maxArchiveEntries: config.MAX_ARCHIVE_ENTRIES,
  };
}
