import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { buildExampleWorkbook } from '@/server/examples/workbook';
import { findDemoSample, type DemoSampleSpec } from '@/lib/demo-catalog';

export function getOfficialWorkbookBytes(spec: DemoSampleSpec): Promise<Uint8Array | null> | Uint8Array | null {
  if (spec.isBuiltIn || spec.fileName === 'sample') {
    return buildExampleWorkbook(false);
  }

  // Participant provenance does not establish public redistribution rights.
  if (process.env.PROCESSLENS_OFFICIAL_DEMO_AUTHORIZED !== '1') return null;
  const candidateDirs = [
    process.env.PROCESSLENS_WORKBOOK_DIR,
    path.join(process.cwd(), 'tests/fixtures/public'),
    path.resolve('tests/fixtures/public'),
  ].filter((d): d is string => typeof d === 'string' && d.length > 0 && existsSync(d));

  for (const dir of candidateDirs) {
    const fullPath = path.join(dir, spec.fileName);
    if (existsSync(fullPath)) {
      return new Uint8Array(readFileSync(fullPath));
    }
  }

  return null;
}

export async function resolveWorkbookBytes(sampleId: string): Promise<{ spec: DemoSampleSpec; bytes: Uint8Array } | null> {
  const spec = findDemoSample(sampleId);
  if (!spec) {
    return null;
  }
  const bytes = await getOfficialWorkbookBytes(spec);
  if (!bytes || bytes.byteLength === 0) {
    return null;
  }
  return { spec, bytes };
}
