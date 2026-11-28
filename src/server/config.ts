import { resolve } from 'node:path';
import { z } from 'zod';

const envSchema = z.object({
  DATA_DIR: z.string().min(1).default('.data'),
  MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(10).default(10),
  SCHEMA_VERSION: z.string().min(1).default('1'),
  ENGINE_VERSION: z.string().min(1).default('0.1.0'),
});

export function serverConfig(env: NodeJS.ProcessEnv = process.env) {
  const config = envSchema.parse(env);
  return {
    dataDir: resolve(config.DATA_DIR),
    maxUploadBytes: config.MAX_UPLOAD_MB * 1024 * 1024,
    schemaVersion: config.SCHEMA_VERSION,
    engineVersion: config.ENGINE_VERSION,
  };
}
