// Reconciles AG-05 2098874's old Q3 to canonical Q3.2. Connection reopen != process restart.
import {expect,it} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDatabase} from '../../../src/server/database';
import {DatasetService} from '../../../src/server/datasets/service';
import {unseenWorkbook} from '../../helpers/unseen-workbook';
it('Q3.2 database reopen preserves the entire canonical snapshot, provenance and health',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'processlens-ag05-reopen-'));
  const path=join(dir,'acceptance.sqlite');
  let db=createDatabase(path);
  try {
    const service=new DatasetService(()=>db);
    const report=await service.importWorkbook(await unseenWorkbook(),{name:'Persisted unseen intake',scenario:'it-incident'});
    expect(report.status).toBe('ready');
    const before=(await service.getDatasetSnapshot(report.datasetId!))!;
    expect(before.dataset.sourceRecords.length).toBeGreaterThan(0);
    expect(before.metadata.health).toEqual(report);
    db.close();db=createDatabase(path);
    const reloaded=(await new DatasetService(()=>db).getDatasetSnapshot(report.datasetId!))!;
    expect(reloaded).toEqual(before);
    expect(reloaded.metadata.health).toEqual(report);
    expect(reloaded.conformance.some(c=>c.flags.includes('MISSING_MANDATORY'))).toBe(true);
    expect(reloaded.dataset.sourceRecords).toEqual(before.dataset.sourceRecords);
  } finally {db.close();rmSync(dir,{recursive:true,force:true});}
});
